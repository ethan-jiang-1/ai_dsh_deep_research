// checks/lib/shared/session-log.ts — canonical session log discovery and native decoding.
//
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { projectKey } from './workspace-root.ts'
import { decodeZstdFrames, type ZstdFrameDecompressor } from '../../../packages/deep-research-pack/src/host/zstd-frames.ts'
import * as zlib from 'node:zlib'
export { projectKey }
/** BUG-1199：原始会话日志读取的字节上限（与 session-log-fallback 的 64MB 同口径）。 */
const MAX_RAW_SESSION_LOG_BYTES = 64 * 1024 * 1024
const LOG_CANDIDATES = [
  'session.v4.jsonl.zstd',
  'session.v4.jsonl',
  'session.v3.jsonl.zstd',
  'session.v3.jsonl',
]
function errorCodeOf(error: unknown): string | undefined {
  if (error === null || typeof error !== 'object' || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
export function resolveSessionLog(sessionDir: string): string | null {
  for (const name of LOG_CANDIDATES) {
    const path = join(sessionDir, name)
    try {
      lstatSync(path)
      return path
    } catch (error) {
      if (errorCodeOf(error) !== 'ENOENT') return path // Present but inaccessible: never select an older generation.
    }
  }
  return null
}
/** BUG-1199：日志文件本身是否可安全读取（拒 symlink、非普通文件、>64MB 原始体积）。 */
function isReadableSessionLogFile(logPath: string): boolean {
  try {
    const stat = lstatSync(logPath)
    return !stat.isSymbolicLink() && stat.isFile() && stat.size <= MAX_RAW_SESSION_LOG_BYTES
  } catch {
    return false
  }
}
export function findGroup(sessionsRoot: string, substring: string): string | undefined {
  if (!existsSync(sessionsRoot)) return undefined
  return readdirSync(sessionsRoot).find(d => d.includes(substring))
}
export function researchWorkspaceGroup(sessionsRoot: string, workspace: string | null = null): string | undefined {
  if (typeof workspace === 'string' && workspace !== '') {
    const key = projectKey(resolve(workspace))
    if (existsSync(join(sessionsRoot, key))) return key
  }
  return findGroup(sessionsRoot, 'research-workspace')
}
export function findSessionDir(sessionsRoot: string, sessionId: string): string | null {
  if (typeof sessionsRoot !== 'string' || typeof sessionId !== 'string' || !existsSync(sessionsRoot)) return null
  // BUG-1193：sessionId 必须是单段安全 ID，禁空/`.`/`..`/路径分隔符/`%2f`/`%5c`/`\0`。
  if (sessionId.trim() === '' || sessionId === '.' || sessionId === '..' || /[/\\\0]|%2f|%5c/i.test(sessionId)) return null
  const rootReal = realpathSync(sessionsRoot)
  for (const form of [`session-${sessionId}`, sessionId]) {
    for (const group of readdirSync(sessionsRoot)) {
      const dir = join(sessionsRoot, group, form)
      if (!existsSync(dir)) continue
      try {
        const realDir = realpathSync(dir)
        const rel = relative(rootReal, realDir)
        if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) continue
        return dir
      } catch {
        continue
      }
    }
  }
  return null
}
export function readSessionTextOf(sessionsRoot: string, sessionId: string): string {
  const dir = findSessionDir(sessionsRoot, sessionId)
  if (dir === null) return ''
  const logPath = resolveSessionLog(dir)
  return logPath === null ? '' : (readSessionText(logPath) ?? '')
}
export interface WaitForSessionLineOptions {
  readonly readLog: (sessionId: string) => string
  readonly sessionId: string
  readonly predicate: (line: string) => boolean
  readonly timeoutMs: number
  readonly pollMs: number
  readonly timeoutMessage: string
  readonly hitOf?: ((line: string) => string) | undefined
}
export async function waitForSessionLine(options: WaitForSessionLineOptions): Promise<string> {
  const { readLog, sessionId, predicate, timeoutMs, pollMs, timeoutMessage, hitOf } = options
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await new Promise<void>(done => { setTimeout(done, pollMs) })
    for (const line of readLog(sessionId).split('\n')) {
      if (predicate(line)) return hitOf === undefined ? line : hitOf(line)
    }
  }
  throw new Error(timeoutMessage)
}
export interface SessionLogWaiterOptions {
  readonly timeoutMs: number
  readonly pollMs: number
  readonly timeoutMessageOf: (label: string) => string
  readonly hitOf?: ((label: string, line: string) => string) | undefined
}
export function createSessionLogWaiter(
  sessionsRoot: string,
  options: SessionLogWaiterOptions,
): (sessionId: string, label: string, predicate: (line: string) => boolean) => Promise<string> {
  const readLog = (sessionId: string): string => readSessionTextOf(sessionsRoot, sessionId)
  const hitOf = options.hitOf
  return (sessionId, label, predicate) => waitForSessionLine({
    readLog,
    sessionId,
    predicate,
    timeoutMs: options.timeoutMs,
    pollMs: options.pollMs,
    timeoutMessage: options.timeoutMessageOf(label),
    hitOf: hitOf === undefined ? undefined : (line: string) => hitOf(label, line),
  })
}
export interface SessionLogEntry {
  sessionId: string
  dir: string
  logPath: string
  mtimeMs: number
}
export function sessionLogsInGroup(groupDir: string): SessionLogEntry[] {
  if (!existsSync(groupDir)) return []
  const out: SessionLogEntry[] = []
  for (const sessionId of readdirSync(groupDir)) {
    const dir = join(groupDir, sessionId)
    const logPath = resolveSessionLog(dir)
    if (logPath === null || !isReadableSessionLogFile(logPath)) continue
    let mtimeMs: number
    try { mtimeMs = statSync(logPath).mtimeMs } catch { continue }
    out.push({ sessionId, dir, logPath, mtimeMs })
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs)
}
/**
 * Decode concatenated native zstd frames（vendor 语义：**逐次 append 一帧**）。
 *
 * 三态而不是两态（BUG-434）：崩溃/断电留下的**尾部半帧**是 vendor 自己就有修复路径的
 * 正常形态（`repair.ts` 专为它设计）。旧实现「任意一帧坏 = 整份 null」把「尾部坏」与
 * 「整份坏」压成同一状态，恢复工具恰好在崩溃现场盲掉。
 *
 *   完好        → `{ buffer, truncatedTail: false }`
 *   尾帧坏      → `{ buffer: 已解前缀, truncatedTail: true }`
 *   中间帧坏    → `null`（失败点之后仍有完整帧头 = 真损坏，不得把前缀当完整事实）
 *   首帧就坏    → `null`
 */
type ZstdDecompressor = ZstdFrameDecompressor
export function decodeSessionLog(
  buf: Buffer,
  decompress: ZstdDecompressor | null = typeof zlib.zstdDecompressSync === 'function' ? zlib.zstdDecompressSync : null,
): { buffer: Buffer, truncatedTail: boolean } | null {
  return decodeZstdFrames(buf, {
    decompress,
    requireTrailingNewline: true,
    maxFrameBytes: MAX_RAW_SESSION_LOG_BYTES,
    maxTotalBytes: MAX_RAW_SESSION_LOG_BYTES,
  })
}
export function decompressSessionLog(buf: Buffer, decompress: ZstdDecompressor | null = typeof zlib.zstdDecompressSync === 'function' ? zlib.zstdDecompressSync : null): Buffer | null {
  return decodeSessionLog(buf, decompress)?.buffer ?? null
}
export function sessionLogsSince(
  sessionsRoot: string,
  opts: { days?: number; group?: string } = {},
): Array<{ sessionId: string; group: string; dir: string; logPath: string; mtimeMs: number }> {
  const days = typeof opts.days === 'number' ? opts.days : 30
  const groupFilter = typeof opts.group === 'string' ? opts.group : ''
  const cutoff = Date.now() - days * 86400 * 1000
  const out: Array<{ sessionId: string, group: string, dir: string, logPath: string, mtimeMs: number }> = []
  if (!existsSync(sessionsRoot)) return out
  for (const group of readdirSync(sessionsRoot)) {
    if (!group.includes(groupFilter)) continue
    for (const sessionId of readdirSync(join(sessionsRoot, group))) {
      const dir = join(sessionsRoot, group, sessionId)
      const logPath = resolveSessionLog(dir)
      if (logPath === null || !isReadableSessionLogFile(logPath)) continue
      let mtimeMs: number
      try { mtimeMs = statSync(logPath).mtimeMs } catch { continue }
      if (mtimeMs < cutoff) continue
      out.push({ sessionId, group, dir, logPath, mtimeMs })
    }
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs)
}
export function readSessionText(logPath: string): string | null {
  const decoded = readSessionLog(logPath)
  return decoded === null ? null : decoded.text
}
/** 读日志并区分「完整」与「尾部截断」——恢复工具据此如实标注（BUG-434）。 */
export function readSessionLog(logPath: string): { text: string, truncatedTail: boolean } | null {
  try {
    const stat = lstatSync(logPath)
    if (stat.isSymbolicLink() || !stat.isFile() || stat.size > MAX_RAW_SESSION_LOG_BYTES) return null
    const raw = readFileSync(logPath)
    if (logPath.endsWith('.jsonl')) return { text: raw.toString('utf8'), truncatedTail: false }
    const decoded = decodeSessionLog(raw)
    if (decoded === null) return null
    return { text: decoded.buffer.toString('utf8'), truncatedTail: decoded.truncatedTail }
  } catch {
    return null
  }
}
export function readSessionEvents(logPath: string): { readable: boolean, events: unknown[], truncatedTail: boolean } {
  try {
    const decoded = readSessionLog(logPath)
    if (decoded === null) return { readable: false, events: [], truncatedTail: false }
    const lines = decoded.text.split('\n')
    if (decoded.truncatedTail && lines.length > 0 && !decoded.text.endsWith('\n')) lines.pop()
    const events: unknown[] = []
    for (const line of lines) {
      if (!line.trim()) continue
      const event: unknown = JSON.parse(line)
      events.push(event)
    }
    if (events.some(event => !event || typeof event !== 'object' || Array.isArray(event))) {
      return { readable: false, events: [], truncatedTail: false }
    }
    return { readable: true, events, truncatedTail: decoded.truncatedTail }
  } catch {
    return { readable: false, events: [], truncatedTail: false }
  }
}
const CLIENT_HISTORY_MESSAGE_WINDOW = 50
export function clientHistoryWindow(events: readonly unknown[]): unknown[] {
  let counted = 0
  let cut = 0
  for (let i = events.length - 1; i >= 0; i--) {
    const record = asRecord(events[i])
    if ((record?.type === 'user/message' || record?.type === 'assistant/message') && record.surfaceOp === 'append') {
      counted++
      if (counted >= CLIENT_HISTORY_MESSAGE_WINDOW) {
        cut = i
        const group = record.sourceEventSeqs
        if (Array.isArray(group)) {
          for (const s of group) if (typeof s === 'number' && s < cut) cut = s
        }
        break
      }
    }
  }
  return events.slice(cut)
}
