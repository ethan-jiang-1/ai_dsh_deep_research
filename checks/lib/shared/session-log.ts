// checks/lib/shared/session-log.ts — canonical session log discovery and native decoding.
//
// The regression surface is deliberately small: callers choose policy (group, age,
// selected session), while this module chooses one physical log and decodes it
// without a shell or external subprocess.
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { projectKey } from './workspace-root.ts'
import { decodeZstdFrames, type ZstdFrameDecompressor } from '../../../packages/deep-research-pack/src/host/zstd-frames.ts'
import * as zlib from 'node:zlib'

/** 组目录名正本（vendor 同形 `projectKey(cwd)`）——再导出给 seed materialize 用，避免第三份实现。
 *  为什么从这里取：workspace-root 的消费方台账（checks/README lib 表）已把 session-log 记为
 *  workspace-root 的消费方；冒烟只从 session-log 取，不新增 lib 表的消费方行列。 */
export { projectKey }

/** BUG-1199：原始会话日志读取的字节上限（与 session-log-fallback 的 64MB 同口径）。 */
const MAX_RAW_SESSION_LOG_BYTES = 64 * 1024 * 1024

const LOG_CANDIDATES = [
  'session.v4.jsonl.zstd',
  'session.v4.jsonl',
  'session.v3.jsonl.zstd',
  'session.v3.jsonl',
]

/** catch 到的 errno code（非对象 / code 非字符串 → undefined）。 */
function errorCodeOf(error: unknown): string | undefined {
  if (error === null || typeof error !== 'object' || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

/** 事件最小可读视图：JSONL 解析结果按 unknown 收口，消费者各自一次形状收窄。
 *  非 shared recordOf：数组也按记录收（只判 `typeof object`），shared 版排除数组。 */
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null

/** Select the highest canonical generation present in one physical session directory. */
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

/** 组名含子串的首个会话组目录名；根缺席或无命中 → undefined。
 *  组过滤盲区的逃生口（2026-10-21 卫生轮 维度6 件①）：researchWorkspaceGroup 只认
 *  research-workspace 组（run 通道约定），dev home 的冒烟/自测组（dev-smoke-workspace /
 *  runtime-smoke-workspace / lib-selftest 等）对观察工具不可见——症状发生在冒烟会话时
 *  「刚才发生了什么」入口失效。需要跨组观察的消费者（session-events / watch-run 的
 *  --group）用本函数自带子串；无命中返回 undefined，由调用方 fail-loud（列在场组），
 *  不静默换组。 */
export function findGroup(sessionsRoot: string, substring: string): string | undefined {
  if (!existsSync(sessionsRoot)) return undefined
  return readdirSync(sessionsRoot).find(d => d.includes(substring))
}

/** research-workspace 组的目录名（run 通道组名约定 = 组名含该子串；组随会话 cwd 走）。
 *  组不在场（未 source env.sh / 无 run 历史）→ undefined。三消费方（client-load.entry /
 *  hitl-answer / watch-run）原各写一份同款一行——收敛为唯一正本（2026-10-13 结构重构）；
 *  判据本体复用 findGroup（子串可参数化的那一份），缺省子串 = research-workspace。 */
export function researchWorkspaceGroup(sessionsRoot: string, workspace: string | null = null): string | undefined {
  if (typeof workspace === 'string' && workspace !== '') {
    const key = projectKey(resolve(workspace))
    if (existsSync(join(sessionsRoot, key))) return key
  }
  return findGroup(sessionsRoot, 'research-workspace')
}

/** Find one session's physical directory under a sessions root.
 *  `session-<id>` wins over the bare `<id>` form; the first matching group in readdir order wins.
 *  Missing root or id -> null（不猜、不抛）。2026-11-04 从六个真模型档消费方收进 canonical：
 *  旧决定“sessionDirOf 保留本地”已重开，双形态/首匹配语义逐字保留（见 session-dir-canonical Note）。 */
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

/** Read one session's canonical log text by id; missing/unreadable -> ''（六个冒烟/探针消费方的既有契约）。 */
export function readSessionTextOf(sessionsRoot: string, sessionId: string): string {
  const dir = findSessionDir(sessionsRoot, sessionId)
  if (dir === null) return ''
  const logPath = resolveSessionLog(dir)
  return logPath === null ? '' : (readSessionText(logPath) ?? '')
}

/** `waitForSessionLine` 的入参：谓词 + 轮询节奏 + 各壳诊断（超时消息逐字保形，不在此发明口径）。 */
export interface WaitForSessionLineOptions {
  /** 按会话 id 读日志（`readSessionTextOf` 绑定 sessionsRoot 后的函数；每次轮询重读）。 */
  readonly readLog: (sessionId: string) => string
  readonly sessionId: string
  readonly predicate: (line: string) => boolean
  /** 轮询总预算（毫秒）。 */
  readonly timeoutMs: number
  /** 轮询间隔（毫秒）。 */
  readonly pollMs: number
  /** 超时抛出的错误消息（逐壳保形：l4-lite 与 discipline-probe 的留档提示不同）。 */
  readonly timeoutMessage: string
  /** 命中行 → 返回给调用方的值；缺省原行（l4-lite 用 label+seq 播报，discipline-probe 原文留档）。 */
  readonly hitOf?: ((line: string) => string) | undefined
}

/**
 * 轮询一场会话的日志直到谓词命中一行（会话日志即真相：append-only，重读即自动等待新事件）。
 * 收敛自 l4-lite 与 discipline-probe 逐行相同的轮询循环；超时抛错由调用方收口成断言红。
 * 为什么放这里：目录发现/代际选择/解码/会话读取的正本都在本模块，轮询只是同一条读链的节奏包装。
 * @param options reader / 会话 id / 谓词 / 轮询节奏 / 超时消息 / 命中格式。
 * @returns 命中行，或 `hitOf` 加工后的值。
 */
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

/** `createSessionLogWaiter` 的入参：等待节奏 + 各壳诊断（文案/播报格式逐壳注入，不在此发明口径）。 */
export interface SessionLogWaiterOptions {
  /** 轮询总预算（毫秒）。 */
  readonly timeoutMs: number
  /** 轮询间隔（毫秒）。 */
  readonly pollMs: number
  /** label → 超时消息（l4-lite 与 discipline-probe 的文案不同，逐字保形）。 */
  readonly timeoutMessageOf: (label: string) => string
  /** `(label, 命中行)` → 返回给调用方的值；缺省原行。 */
  readonly hitOf?: ((label: string, line: string) => string) | undefined
}

/**
 * 绑定一场会话日志的 waiter：`<sessionsRoot>/<sessionId>` 的 canonical 日志 + 轮询节奏一次绑好，
 * 调用方只剩 `(sessionId, label, predicate)`。收敛 l4-lite 与 discipline-probe 的同一段外层
 * （会话日志读取 + 等待节奏），超时文案与命中播报格式仍按壳注入。
 * @param sessionsRoot `$DSH_HOME/sessions`。
 * @param options 轮询节奏 + 消息/格式工厂。
 * @returns `waitFor(sessionId, label, predicate)`。
 */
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

/** 一场会话的物理日志落点（`logPath` 已解析到 canonical 代际）。 */
export interface SessionLogEntry {
  sessionId: string
  dir: string
  logPath: string
  mtimeMs: number
}

/** List canonical logs in one session group, newest mtime first; inaccessible logs are omitted. */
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
/** 解码器（Node 提供 zstd 解压；缺席 = 整份不可读）。 */
type ZstdDecompressor = ZstdFrameDecompressor

/**
 * 解码多帧日志（单源委托 `packages/deep-research-pack/src/lib/shared/zstd-frames.ts`，统一 skippable 帧、防炸弹上限与三态尾截断）。
 * 返回 null = 整份不可用（首帧/中间帧坏）；truncatedTail = 只保住前缀（尾帧坏）。
 */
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

/** 兼容壳：只要解码字节（尾帧截断时返回可用前缀；整份不可读 → null）。 */
export function decompressSessionLog(buf: Buffer, decompress: ZstdDecompressor | null = typeof zlib.zstdDecompressSync === 'function' ? zlib.zstdDecompressSync : null): Buffer | null {
  return decodeSessionLog(buf, decompress)?.buffer ?? null
}

/**
 * 列出会话根下**近窗口内**的会话日志（按 cwd 分组；组名不含 `group` 子串即跳过）。
 * 扫描逻辑只此一份：plan-card-stats / provider-error-stats 等投影工具共用，免得各写一份
 * 遍历+过滤（"同一判据两版实现"是本仓反复吃过的漂移）。
 *
 * @param sessionsRoot 会话根（一般是 `$DSH_HOME/sessions`）
 * @param opts.days 窗口天数（缺省 30）。
 * @param opts.group 组名子串过滤（缺省不过滤）。
 * @returns 按 mtime 降序；`logPath` 由 [resolveSessionLog] 选 canonical 代际，缺日志的会话不计入。
 */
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

/** Read JSONL or concatenated zstd JSONL as text（不解 JSON——给按行/按文本判据的消费者用）。
 *  返回 null = 不可读（坏帧/读失败）；此即"日志不可读"的唯一判定点，消费者须显式区分，不得当空语料。 */
/** 读取日志文本（zstd 三态：尾帧坏 → 可用前缀；整份坏 → null）。 */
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

/** Read JSONL or concatenated zstd JSONL without spawning a decoder process.
 *  `truncatedTail` = 只读到前缀（崩溃留下的尾部半帧）；调用方必须如实标注，不得当完整事实。 */
export function readSessionEvents(logPath: string): { readable: boolean, events: unknown[], truncatedTail: boolean } {
  try {
    const decoded = readSessionLog(logPath)
    if (decoded === null) return { readable: false, events: [], truncatedTail: false }
    // 尾帧截断时末行可能不完整：丢掉没有换行收尾的残行，保证每条事件都是完整 JSON 行。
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

/** 客户端 follow 开窗快照的盘侧复刻（对账同一窗口）：语义 = api/session-controller
 *  `paginate` + `DEFAULT_MAX_MESSAGES = 50`——从日志末尾倒序数 50 条 surface append 消息事件
 *  （user/message | assistant/message），第 50 条处（其 sourceEventSeqs 组起点更早则取组起点；
 *  seq = 稠密零基下标）定为切点，页 = 切点到末尾的全部事件（非消息事件一并含入）。
 *  唯一正本：client-load.entry 与交付目标选取（client-load-reference.support）共用——两处各写一份
 *  就是"同一判据两版实现"。 */
const CLIENT_HISTORY_MESSAGE_WINDOW = 50

/**
 * 客户端开场快照可见的事件窗（`events` = 会话日志事件，seq 序）。
 */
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
