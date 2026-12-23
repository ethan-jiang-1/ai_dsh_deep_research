// session-log-fallback.ts — BUG-514 Host 冷对账在 sessionController.inspect 因历史 v4 校验失败时的只读回退解析。
// 只在标准 inspect 抛错时按只读路径解码持久化 .jsonl / 多帧 .jsonl.zstd，供 coldSnapshot 回填投影缓存。

import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'

const MAX_RAW_LOG_BYTES = 64 * 1024 * 1024

function isSafeLogFileWithin(root: string, target: string): boolean {
  try {
    const rootReal = realpathSync(root)
    const lst = lstatSync(target)
    if (lst.isSymbolicLink() || !lst.isFile() || lst.size > MAX_RAW_LOG_BYTES) return false
    const targetReal = realpathSync(target)
    const rel = relative(rootReal, targetReal)
    return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
  } catch {
    return false
  }
}
import { zstdDecompressSync } from 'node:zlib'
import { asRecord } from './lib/shared/text-fold.ts'
import {
  deriveFallbackSessionTitle,
  type DeriveFallbackTitleOptions,
  type SessionEventLike,
  type SessionHeaderLike,
} from './session-title-fallback.ts'

const ZSTD_MAGIC = 0xFD2FB528

const CANDIDATE_LOG_FILENAMES = [
  'session.v4.jsonl.zstd',
  'session.v4.jsonl',
  'session.v3.jsonl.zstd',
  'session.v3.jsonl',
  'session.jsonl.zstd',
  'session.jsonl',
] as const

export interface RawSessionFallback {
  readonly inheritedEventCount: number
  readonly events: readonly SessionEventLike[]
}

/**
 * 解码可能由多帧拼接而成的 Zstandard 会话日志（跳过尾部半残帧，与 DSH 持久化容器帧布局一致）。
 */
export function decodeMultiFrameZstd(buffer: Buffer): string {
  const chunks: string[] = []
  let totalDecodedBytes = 0
  let offset = 0

  while (offset < buffer.length) {
    const start = offset
    if (buffer.length - offset < 4) {
      break
    }
    const magic = buffer.readUInt32LE(offset)
    // Zstd skippable frames (0x184D2A50..0x184D2A5F): skip 4-byte magic + 4-byte LE size + payload.
    if (magic >= 0x184d2a50 && magic <= 0x184d2a5f) {
      if (buffer.length - offset < 8) break
      const skipSize = buffer.readUInt32LE(offset + 4)
      if (buffer.length - (offset + 8) < skipSize) break
      offset += 8 + skipSize
      continue
    }
    if (magic !== ZSTD_MAGIC) {
      break
    }
    offset += 4
    if (offset >= buffer.length) break

    const descriptor = buffer.readUInt8(offset++)
    if ((descriptor & 0x18) !== 0) break

    const fcsFlag = descriptor >>> 6
    const singleSegment = (descriptor & 0x20) !== 0
    const checksum = (descriptor & 0x04) !== 0
    const dictFlag = descriptor & 0x03
    const dictBytes = dictFlag === 3 ? 4 : dictFlag
    const fcsBytes = fcsFlag === 0 ? (singleSegment ? 1 : 0) : 1 << fcsFlag
    const remainingHeader = (singleSegment ? 0 : 1) + dictBytes + fcsBytes
    if (buffer.length - offset < remainingHeader) break
    offset += remainingHeader

    let frameComplete = true
    for (;;) {
      if (buffer.length - offset < 3) {
        frameComplete = false
        break
      }
      const blockHeader = buffer.readUIntLE(offset, 3)
      offset += 3
      const lastBlock = (blockHeader & 1) !== 0
      const blockType = (blockHeader >>> 1) & 0x03
      const blockSize = blockHeader >>> 3
      if (blockType === 0x03) {
        frameComplete = false
        break
      }
      const payloadBytes = blockType === 0x01 ? 1 : blockSize
      if (buffer.length - offset < payloadBytes) {
        frameComplete = false
        break
      }
      offset += payloadBytes
      if (lastBlock) break
    }
    if (!frameComplete) break

    if (checksum) {
      if (buffer.length - offset < 4) break
      offset += 4
    }

    try {
      // BUG-1132：单帧与累计解压字节上限（8MB / 32MB），防 Zstd 炸弹 OOM。
      const remaining = 32 * 1024 * 1024 - totalDecodedBytes
      if (remaining <= 0) break
      const decompressed = zstdDecompressSync(buffer.subarray(start, offset), {
        maxOutputLength: Math.min(8 * 1024 * 1024, remaining),
      })
      totalDecodedBytes += decompressed.length
      chunks.push(decompressed.toString('utf8'))
    } catch { /* @silent-catch: BUG-883 坏尾帧损坏或超限时保留前面已解出的有效帧，不连带丢卷 */
      break
    }
  }

  return chunks.join('')
}

export interface SessionFallbackOptions {
  readonly dshHome?: string
  readonly sessionsRoot?: string
  readonly onWarn?: (message: string, detail?: unknown) => void
}

/** 同 vendor `session-persistence-jsonl/format.ts` 的路径段编码：`../`/NUL/分隔符拼成单层安全目录。 */
function encodeSegment(raw: string): string {
  if (raw.length === 0) throw new Error('cannot encode an empty path segment')
  if (raw === '.') return '~002E'
  if (raw === '..') return '~002E~002E'
  let out = ''
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i)
    const ch = String.fromCharCode(code)
    out += ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch) ? ch : `~${code.toString(16).toUpperCase().padStart(4, '0')}`
  }
  return out
}

function findSessionLogFile(
  sessionsRoot: string,
  sessionId: string,
  onWarn?: (message: string, detail?: unknown) => void,
): { path: string; zstd: boolean } | undefined {
  if (!existsSync(sessionsRoot)) return undefined
  let workspaceDirs: string[]
  try {
    workspaceDirs = readdirSync(sessionsRoot)
  } catch (error) {
    onWarn?.('BUG-514 session fallback failed to read sessions directory', { sessionsRoot, error: String(error) })
    return undefined
  }

  for (const dirName of workspaceDirs) {
    // BUG-883 / BUG-1175：逐级拒 symlink 且校验 realpath 严格在 sessionsRoot 内、文件体积 <= 64MB。
    const wsDir = join(sessionsRoot, dirName)
    try {
      const wsStat = lstatSync(wsDir)
      if (wsStat.isSymbolicLink() || !wsStat.isDirectory()) continue
    } catch { /* @silent-catch: 候选工作区目录失效或无权限时跳过继续探测 */ continue }
    const candidateDir = join(wsDir, encodeSegment(sessionId))
    if (!existsSync(candidateDir)) continue
    try {
      const cStat = lstatSync(candidateDir)
      if (cStat.isSymbolicLink() || !cStat.isDirectory()) continue
    } catch { /* @silent-catch: 候选会话目录失效或无权限时跳过继续探测 */ continue }
    for (const filename of CANDIDATE_LOG_FILENAMES) {
      const fullPath = join(candidateDir, filename)
      if (!existsSync(fullPath)) continue
      if (!isSafeLogFileWithin(sessionsRoot, fullPath)) {
        onWarn?.('BUG-1175 session fallback refused symlink/oversized log file', { path: fullPath })
        continue
      }
      return { path: fullPath, zstd: filename.endsWith('.zstd') }
    }
  }
  return undefined
}

function resolveSessionsRoot(options?: string | SessionFallbackOptions): string | undefined {
  if (typeof options === 'string') {
    const trimmed = options.trim()
    return trimmed === '' ? undefined : join(trimmed, 'sessions')
  }
  if (options?.sessionsRoot !== undefined && options.sessionsRoot.trim() !== '') {
    return options.sessionsRoot.trim()
  }
  if (options?.dshHome !== undefined && options.dshHome.trim() !== '') {
    return join(options.dshHome.trim(), 'sessions')
  }
  const envHome = process.env.DSH_HOME?.trim()
  return envHome === undefined || envHome === '' ? undefined : join(envHome, 'sessions')
}

/**
 * 在显式 `sessionsRoot` 或 `$DSH_HOME/sessions/` 下按只读方式读取未通过严格 v4 校验的冷日志事件。
 * 禁止在未解析到运行期 home 时回落 `~/.dsh`，防止跨 home 泄漏。
 */
export function readRawSessionFallback(
  sessionId: string,
  options?: string | SessionFallbackOptions,
): RawSessionFallback | undefined {
  const onWarn = typeof options === 'object' ? options.onWarn : undefined
  const sessionsRoot = resolveSessionsRoot(options)
  if (sessionsRoot === undefined) {
    onWarn?.('BUG-514 session fallback skipped: active DSH sessions root unavailable', { sessionId })
    return undefined
  }
  const found = findSessionLogFile(sessionsRoot, sessionId, onWarn)
  if (found === undefined) return undefined

  let rawText: string
  try {
    const rawBuffer = readFileSync(found.path)
    rawText = found.zstd ? decodeMultiFrameZstd(rawBuffer) : rawBuffer.toString('utf8')
  } catch (error) {
    onWarn?.('BUG-514 session fallback failed to read/decode raw log', { path: found.path, error: String(error) })
    return undefined
  }

  let inheritedEventCount = 0
  let malformedLines = 0
  const events: SessionEventLike[] = []
  for (const line of rawText.replace(/^\uFEFF/, '').split('\n')) {
    const trimmed = line.trim()
    if (trimmed.length === 0) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      /* @silent-catch: skip truncated trailing JSONL line and surface aggregate count below */
      malformedLines += 1
      continue
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) continue
    const rec = parsed as Record<string, unknown>
    if (rec.type === 'session') {
      if (typeof rec.inheritedEventCount === 'number' && Number.isSafeInteger(rec.inheritedEventCount) && rec.inheritedEventCount >= 0) {
        inheritedEventCount = rec.inheritedEventCount
      }
      continue
    }
    if (typeof rec.type === 'string') {
      events.push(rec as unknown as SessionEventLike)
    }
  }
  if (malformedLines > 0) {
    onWarn?.('BUG-514 session fallback skipped malformed JSONL lines', { path: found.path, malformedLines })
  }

  return { inheritedEventCount, events }
}

/**
 * 构造供 `coldSnapshot` 安全重放的连续 `seq` 最小事件前缀，并按需附加兜底 `session/title`。
 * 仅在完整原始事件因缺序或损坏无标题导致常规路径不可写回时使用。
 */
const RESEARCH_PROJECTION_SAFE_EVENTS = new Set([
  'tool/call',
  'tool/result',
  'step/start',
  'step/end',
  'assistant/attempt',
  'deliverables/presented',
  'agent-preset/selected',
  'goal/change',
  'session/end-seed',
])

export function buildProjectionSafeEvents(
  header: SessionHeaderLike,
  events: readonly SessionEventLike[],
  appendFallbackTitle: boolean,
  titleOptions?: DeriveFallbackTitleOptions,
): readonly SessionEventLike[] {
  const safe: Array<{
    readonly type: string
    readonly seq: number
    readonly time: number
    readonly data?: unknown
    readonly surfaceOp?: unknown
  }> = []
  const push = (type: string, time: number, data?: unknown, surfaceOp?: unknown): void => {
    safe.push({
      type,
      seq: safe.length,
      time,
      ...(data === undefined ? {} : { data }),
      ...(surfaceOp === undefined ? {} : { surfaceOp }),
    })
  }
  const surfaceOpOf = (event: SessionEventLike): unknown => asRecord(event)?.surfaceOp
  const isRecordData = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)

  let hasTitle = false
  let hasTurn = false
  let lastPromptTime = header.createdAt
  let lastUserSeq: number | null = null
  let observedTurn = 0

  for (const event of events) {
    const rawTime = (event as { readonly time?: unknown }).time
    const time = typeof rawTime === 'number' && Number.isSafeInteger(rawTime) ? rawTime : header.createdAt

    if (event.type === 'user/message' || event.type === 'agent/inbox/spliced' || event.type === 'assistant/message') {
      lastPromptTime = time
      if (event.type === 'user/message') {
        const rawData = isRecordData(event.data) ? event.data : {}
        const sourceRecord = asRecord(rawData.source)
        const source: Record<string, unknown> = sourceRecord !== null && typeof sourceRecord.kind === 'string'
          ? sourceRecord
          : { kind: 'user' }
        const content = Array.isArray(rawData.content) ? rawData.content.filter(block => isRecordData(block)) : []
        const seq = safe.length
        push(event.type, time, { ...rawData, source, content }, surfaceOpOf(event) ?? 'append')
        if (source.kind === 'user') lastUserSeq = seq
      } else if (event.type === 'assistant/message') {
        // 损坏的 assistant 消息（缺 message/content）原样透传会让冷折层整条崩；安全前缀只收可投影形状。
        const data = isRecordData(event.data) ? event.data : {}
        const message = asRecord(data.message)
        if (message === null || !Array.isArray(message.content)) continue
        push(event.type, time, data, surfaceOpOf(event) ?? 'append')
      } else {
        push(event.type, time, event.data, surfaceOpOf(event) ?? 'append')
      }
    } else if (event.type === 'turn/start' || event.type === 'turn/end') {
      hasTurn = true
      lastPromptTime = time
      const data = asRecord(event.data) ?? {}
      const rawTurn = data.turn
      const turn = typeof rawTurn === 'number' && Number.isSafeInteger(rawTurn) && rawTurn > 0
        ? rawTurn
        : (event.type === 'turn/start' ? observedTurn + 1 : Math.max(1, observedTurn))
      observedTurn = Math.max(observedTurn, turn)
      if (event.type === 'turn/start') {
        push('turn/start', time, { ...data, turn })
      } else {
        const rawReason = asRecord(data.reason)
        const kind = rawReason !== null
          ? (typeof rawReason.kind === 'string' ? rawReason.kind : (typeof rawReason.type === 'string' ? rawReason.type : ''))
          : (typeof data.reason === 'string' ? data.reason : '')
        // BUG-1132：中断/错误语义不得被静默改写成 completed；缺省显式记 unknown 并保留原始错误字段。
        const reason = kind.trim() !== ''
          ? { ...rawReason, kind: kind.trim() }
          : { kind: 'unknown' }
        push('turn/end', time, { ...data, turn, reason })
      }
    } else if (RESEARCH_PROJECTION_SAFE_EVENTS.has(event.type)) {
      // 损坏的 tool/result（缺 message）原样透传会让 session-stats 冷折层崩；补最小可投影 message，
      // 但不丢弃事件（BUG-589：关键投影事件必须保留）。
      if (event.type === 'tool/result') {
        const data = isRecordData(event.data) ? event.data : {}
        const message = asRecord(data.message)
        const safeMessage = message ?? {
          role: 'tool',
          source: { kind: 'tool', ...(typeof data.callId === 'string' ? { callId: data.callId } : {}) },
          content: [],
          isError: data.isError === true,
        }
        push(event.type, time, { ...data, message: safeMessage }, surfaceOpOf(event) ?? 'append')
        continue
      }
      push(event.type, time, event.data, surfaceOpOf(event) ?? 'append')
    } else if (event.type === 'session/title') {
      const data = asRecord(event.data) ?? {}
      const title = typeof data.title === 'string' ? data.title : ''
      if (title.trim().length === 0) continue
      const source = asRecord(data.source)
      const kind = source !== null && typeof source.kind === 'string' && source.kind.trim() !== '' ? source.kind : 'user'
      // V4：user 标题必须空 messageSeqs；非 user 标题必须引用真实 earlier user/message。
      // 旧日志里 BUG-790 写坏的 fallback 标题在这里修复；无可引用消息则丢弃（不可合法恢复）。
      const messageSeqs = kind === 'user' ? [] : (lastUserSeq === null ? [] : [lastUserSeq])
      if (kind !== 'user' && messageSeqs.length === 0) continue
      // BUG-883：只有真正要 push 的合法标题才置 hasTitle——在断言/continue 前早置会让兜底标题被吞。
      hasTitle = true
      push('session/title', time, {
        ...data,
        title,
        messageSeqs,
        source: source ?? { kind },
      })
    }
  }

  if (!hasTurn && appendFallbackTitle) {
    push('turn/start', lastPromptTime, { turn: 1 })
    push('turn/end', lastPromptTime, { turn: 1, reason: { kind: 'completed' } })
  }
  if (appendFallbackTitle && !hasTitle && lastUserSeq !== null) {
    push('session/title', lastPromptTime, {
      title: deriveFallbackSessionTitle(header, events, titleOptions),
      messageSeqs: [lastUserSeq],
      source: { kind: 'fallback' },
    })
  }

  return safe
}
