/**
 * zstd-frames.ts — Multi-frame Zstandard session log decoder (host-only, node:zlib only).
 *
 * Supports:
 *   - Concatenated standard zstd frames (append-one-frame-per-write persistence layout);
 *   - Zstd skippable frames (0x184D2A50..0x184D2A5F);
 *   - Frame header contentSize validation & optional trailing-newline check for JSONL logs;
 *   - Per-frame (8 MiB) and cumulative (32 MiB) decompression caps against zstd bombs;
 *   - Three-state crash-recovery classification: intact, truncated tail, or corrupt middle/head.
 */
import { zstdDecompressSync } from 'node:zlib'

const ZSTD_MAGIC = 0xfd2fb528
const ZSTD_SKIPPABLE_MIN = 0x184d2a50
const ZSTD_SKIPPABLE_MAX = 0x184d2a5f

/** Default per-frame decompressed byte ceiling (8 MiB). */
export const DEFAULT_MAX_ZSTD_FRAME_BYTES = 8 * 1024 * 1024
/** Default cumulative decompressed byte ceiling across all frames (32 MiB). */
export const DEFAULT_MAX_ZSTD_TOTAL_BYTES = 32 * 1024 * 1024

/** Injectable synchronous zstd decompressor signature (matches Node 24 `zlib.zstdDecompressSync`). */
export type ZstdFrameDecompressor = (input: Uint8Array, options?: { readonly maxOutputLength?: number }) => Buffer

/** Options controlling multi-frame zstd decoding and validation. */
export interface DecodeZstdFramesOptions {
  readonly decompress?: ZstdFrameDecompressor | null
  readonly maxFrameBytes?: number
  readonly maxTotalBytes?: number
  /** When true, each non-empty decompressed frame must end with LF (0x0a) for JSONL framing. */
  readonly requireTrailingNewline?: boolean
  /** When true, stop cleanly at the first bad/oversized frame and return decoded prefix without rejecting middle frames. */
  readonly prefixRecoveryOnly?: boolean
}

/** Three-state decoded result (`null` means unreadable / corrupt head or middle frame). */
export interface DecodedZstdFrames {
  readonly buffer: Buffer
  readonly truncatedTail: boolean
}

interface ParsedZstdFrame {
  readonly bounds: readonly [number, number]
  readonly contentSize: number | null
  readonly skippable: boolean
}

function nextFrameOf(buf: Buffer, offset: number): ParsedZstdFrame | null {
  const start = offset
  if (buf.length - offset < 4) return null
  const magic = buf.readUInt32LE(offset)
  if (magic >= ZSTD_SKIPPABLE_MIN && magic <= ZSTD_SKIPPABLE_MAX) {
    if (buf.length - offset < 8) return null
    const skipSize = buf.readUInt32LE(offset + 4)
    if (buf.length - (offset + 8) < skipSize) return null
    return { bounds: [start, offset + 8 + skipSize], contentSize: 0, skippable: true }
  }
  if (buf.length - offset < 5 || magic !== ZSTD_MAGIC) return null
  offset += 4
  const descriptor = buf[offset]
  if (descriptor === undefined) return null
  offset += 1
  if ((descriptor & 0x18) !== 0) return null
  const contentSizeFlag = descriptor >>> 6
  const singleSegment = (descriptor & 0x20) !== 0
  const checksum = (descriptor & 0x04) !== 0
  const dictionaryFlag = descriptor & 0x03
  const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag
  const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag
  const headerBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes
  if (buf.length - offset < headerBytes) return null
  const contentSizeStart = offset + (singleSegment ? 0 : 1) + dictionaryBytes
  offset += headerBytes
  let last = false
  while (!last) {
    if (buf.length - offset < 3) return null
    const blockHeader = buf.readUIntLE(offset, 3)
    offset += 3
    last = (blockHeader & 1) !== 0
    const blockType = (blockHeader >>> 1) & 0x03
    if (blockType === 3) return null
    const blockBytes = blockType === 1 ? 1 : blockHeader >>> 3
    if (buf.length - offset < blockBytes) return null
    offset += blockBytes
  }
  if (checksum) {
    if (buf.length - offset < 4) return null
    offset += 4
  }
  let contentSize: number | null = null
  if (contentSizeBytes > 0) {
    contentSize = contentSizeBytes === 1
      ? buf.readUInt8(contentSizeStart)
      : contentSizeBytes === 2
        ? buf.readUInt16LE(contentSizeStart) + 256
        : contentSizeBytes === 4
          ? buf.readUInt32LE(contentSizeStart)
          : Number(buf.readBigUInt64LE(contentSizeStart))
  }
  return { bounds: [start, offset], contentSize, skippable: false }
}

function hasFrameAfter(buf: Buffer, offset: number): boolean {
  for (let at = offset + 1; at + 4 <= buf.length; at += 1) {
    const magic = buf.readUInt32LE(at)
    if (magic === ZSTD_MAGIC || (magic >= ZSTD_SKIPPABLE_MIN && magic <= ZSTD_SKIPPABLE_MAX)) return true
  }
  return false
}

/**
 * Decode concatenated Zstandard frames with skippable-frame support, bomb limits, and 3-state corruption reporting.
 */
export function decodeZstdFrames(buf: Buffer, options: DecodeZstdFramesOptions = {}): DecodedZstdFrames | null {
  const decompress: ZstdFrameDecompressor | null = options.decompress !== undefined
    ? options.decompress
    : (typeof zstdDecompressSync === 'function' ? zstdDecompressSync : null)
  if (decompress === null || buf.length < 4) return null

  const maxFrameBytes = options.maxFrameBytes ?? DEFAULT_MAX_ZSTD_FRAME_BYTES
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_ZSTD_TOTAL_BYTES
  const requireTrailingNewline = options.requireTrailingNewline === true
  const prefixRecoveryOnly = options.prefixRecoveryOnly === true

  const frames: ParsedZstdFrame[] = []
  let offset = 0
  while (offset < buf.length) {
    const frame = nextFrameOf(buf, offset)
    if (frame === null) break
    frames.push(frame)
    offset = frame.bounds[1]
  }
  if (frames.length === 0) return prefixRecoveryOnly ? { buffer: Buffer.alloc(0), truncatedTail: buf.length > 0 } : null

  const scanTruncated = offset < buf.length && (prefixRecoveryOnly || !hasFrameAfter(buf, offset))
  if (offset < buf.length && !scanTruncated) return null

  const parts: Buffer[] = []
  let totalDecodedBytes = 0
  let truncatedTail = scanTruncated

  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index]
    if (frame === undefined || frame.skippable) continue
    const remaining = maxTotalBytes - totalDecodedBytes
    if (remaining <= 0) {
      if (prefixRecoveryOnly) {
        truncatedTail = true
        break
      }
      return null
    }
    const frameLimit = Math.min(maxFrameBytes, remaining)
    let part: Buffer | null = null
    try {
      part = decompress(buf.subarray(frame.bounds[0], frame.bounds[1]), { maxOutputLength: frameLimit })
    } catch {
      part = null
    }
    if (part !== null && part.length > frameLimit) part = null
    if (part !== null && frame.contentSize !== null && part.length !== frame.contentSize) part = null
    if (requireTrailingNewline && part !== null && part.length > 0 && part.at(-1) !== 0x0a) part = null
    if (part === null) {
      if (prefixRecoveryOnly) {
        truncatedTail = true
        break
      }
      const tailOnly = index === frames.length - 1 && frame.bounds[1] >= buf.length
      if (tailOnly) {
        truncatedTail = true
        break
      }
      return null
    }
    totalDecodedBytes += part.length
    parts.push(part)
  }

  return { buffer: Buffer.concat(parts), truncatedTail }
}
