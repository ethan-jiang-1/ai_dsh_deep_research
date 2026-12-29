// checks/lib/shared/run-state.ts — run 操作面状态谓词模块（RFC run-ops-self-diagnosis 的核心件）。
//
import { argsObjectOf, ownSessionEventsOf } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { existsSync, lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { foldHitlPending } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { sessionBindingOf } from '../../../packages/deep-research-pack/src/lib/run/run-client.ts'
import { runHealthOf } from '../../../packages/deep-research-pack/src/lib/run/health.ts'
import { bundleCandidates } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { readSessionEvents } from './session-log.ts'
import { turnOpenOf } from './turn-shape.ts'
import { durableAgentPresetOf } from './agent-preset.ts'
export { readSessionEvents }
export { turnOpenOf }
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
export function toolCallCount(events: readonly unknown[], name: string): number {
  return events.filter((event) => {
    const record = asRecord(event)
    return record?.type === 'tool/call' && asRecord(record.data)?.name === name
  }).length
}
export function hitlPendingOf(events: readonly unknown[]): ReturnType<typeof foldHitlPending> {
  return foldHitlPending(events)
}
export interface LiveSubagent {
  id: string
  label: string
}
/**
 * 在飞子代理（BUG-344）：`subagent/catalog` 声明了 childId；childId 的会话日志可读时按 turnOpen 判，
 * 读不到 = 未知（保守视为在飞）。没有 catalog = 无子代理。
 * @param events 父会话事件。
 * @param readChildEvents (childId) => events[]|null；null = 无读取能力。
 */
export function liveSubagentsOf(
  events: readonly unknown[],
  readChildEvents: ((childId: string) => readonly unknown[] | null) | null = null,
): LiveSubagent[] {
  const children: LiveSubagent[] = []
  for (const event of events) {
    const record = asRecord(event)
    if (record?.type !== 'subagent/catalog') continue
    const data = asRecord(record.data)
    if (typeof data?.childId !== 'string') continue
    children.push({ id: data.childId, label: typeof data.label === 'string' ? data.label : '' })
  }
  if (children.length === 0) return []
  if (typeof readChildEvents !== 'function') return children
  return children.filter((child) => {
    const childEvents = readChildEvents(child.id)
    if (childEvents === null) return true
    return turnOpenOf(childEvents)
  })
}
/**
 * 同会话事件数回退检测（BUG-007 自救面：通道死亡丢日志尾部后，hitl-fold 等盘侧谓词
 * 会把 settled run 折叠成"挂起未答"假态——日志单调是所有盘侧判据的地基，回退即损坏）。
 * @param prevCount 上一轮读到的事件数（null = 无前值）。
 * @param curCount 本轮事件数（null = 本轮不可读——由 readable 单独暴露，不在此误报）。
 * @returns true 仅当两个确凿数字存在且 cur < prev。
 */
export function eventsRegressed(prevCount: unknown, curCount: unknown): boolean {
  if (typeof prevCount !== 'number' || typeof curCount !== 'number') return false
  return curCount < prevCount
}
/**
 * ask 调用的等待形态（活等待判据唯一正本；BUG-005，2026-12-01 BUG-505 补当前参数名）。
 *
 * 为什么两个键都要读：现行 timed 工具的模型参数是 `timeout`（`user-questions` 的
 * `TIMED_WAIT_PARAMETER`，`timeout: -1` = 无限期等待）；历史会话/旧夹具记录的是 `wait: -1`
 * （当时工具请求字段名）。只认其中一个 = 对另一形态的活等待判 "timed"，而两者兜底语义
 * 完全不同：活等待下文本消息只会 splice 进 next-turn、永不被消费（run-ops §3）。
 * @param argumentsText tool/call 的 data.arguments（JSON 串/对象；坏串按未知处理）。
 * @returns true = 无限期；false = timed/默认；null = 参数读不出（形态未知不猜测）。
 */
export function askIndefiniteOfArgs(argumentsText: unknown): boolean | null {
  const args = argsObjectOf(argumentsText)
  if (!Array.isArray(args?.questions)) return null
  return args.timeout === -1 || args.wait === -1
}
/**
 * 最后一条 ask_user_question 的等待形态（BUG-005：活等待的兜底语义不同——无限期下
 * timed 600s 放行与文本消息兜底均不可用，只有真浏览器作答一条路）。
 * @returns true = 无限期；false = timed/默认；null = 无 ask 或参数读不出（形态未知不猜测）。
 */
export function askIndefiniteOf(events: readonly unknown[]): boolean | null {
  const last = [...events].reverse().find((event) => {
    const record = asRecord(event)
    return record?.type === 'tool/call' && asRecord(record.data)?.name === 'ask_user_question'
  })
  if (last === undefined) return null
  return askIndefiniteOfArgs(asRecord(asRecord(last)?.data)?.arguments)
}
export function sessionTitleOf(events: readonly unknown[]): string | null {
  let title: string | null = null
  for (const event of Array.isArray(events) ? events : []) {
    const record = asRecord(event)
    const value = record?.type === 'session/title' ? asRecord(record.data)?.title : null
    if (typeof value === 'string' && value.trim() !== '') title = value.trim()
  }
  return title
}
/**
 * 工作区根的 run bundle 清单（**发现用**；D28 位置=操作桶，不代表在飞/已交付）。
 * **只列清单，不猜 active**：会话 → bundle 的归属必须走 `sessionBindingOf`（bundle-bind，
 * 写强读弱）。旧版按字典序取最后一个当 activeBundle，在多 run 并存时把会话绑到别的 bundle
 * （2026-10-20 审计 P0-5 实测：r1 会话被报成 semver）；同款启发式 2026-10-11 已在
 * HITL provenance 上误归过（BUG-020，见 hitl-provenance.ts 注释）。
 * @param wsRoot 研究工作区根。
 */
export function bundleStateOf(wsRoot: string): { bundles: string[] } {
  return {
    bundles: existsSync(wsRoot) ? readdirSync(wsRoot).filter(d => d.startsWith('drt_')) : [],
  }
}
export function bundleDirOf(wsRoot: string, bundleName: string): string | null {
  if (!wsRoot || !bundleName) return null
  for (const rel of bundleCandidates(bundleName)) {
    const p = join(wsRoot, rel)
    if (existsSync(p)) return p
  }
  return null
}
/** 普通文件在场（同名目录/symlink 不算交付，BUG-100）。 */
function isRegularFile(path: string): boolean {
  try { return lstatSync(path).isFile() } catch { return false }
}
export interface RunStateInput {
  logPath: string
  wsRoot: string
  includeSessionIdentity?: boolean
  now?: number
  readChildEvents?: ((childId: string) => readonly unknown[] | null) | null
}
export function runStateOf({
  logPath,
  wsRoot,
  includeSessionIdentity = false,
  now = Date.now(),
  readChildEvents = null,
}: RunStateInput) {
  const { readable, events, truncatedTail } = readSessionEvents(logPath)
  const ownEvents = readable ? ownSessionEventsOf(events) : events
  const bundle = bundleStateOf(wsRoot)
  const turnOpen = readable ? turnOpenOf(events) : null
  const pending = readable ? hitlPendingOf(ownEvents) : null
  const liveSubagents = readable ? liveSubagentsOf(events, readChildEvents) : []
  const health = readable ? runHealthOf(events, { now }) : null
  const lastAsk = readable
    ? [...ownEvents].reverse().find((event) => {
      const record = asRecord(event)
      return record?.type === 'tool/call' && asRecord(record.data)?.name === 'ask_user_question'
    })
    : undefined
  const lastAskTime = lastAsk === undefined ? undefined : asRecord(lastAsk)?.time
  const hitlAskedAt = typeof lastAskTime === 'number' && Number.isFinite(lastAskTime) ? lastAskTime : null
  const hitlAgeMs = readable && pending?.pending === true && hitlAskedAt !== null && Number.isFinite(now)
    ? Math.max(0, now - hitlAskedAt)
    : null
  const firstEvent = asRecord(events[0])
  const identity = includeSessionIdentity
    ? {
      sessionId: readable && firstEvent?.type === 'session' && typeof firstEvent.id === 'string' ? firstEvent.id : null,
      title: readable ? sessionTitleOf(events) : null,
    }
    : {}
  const binding = readable ? sessionBindingOf(events, wsRoot) : { slug: undefined, boundBy: undefined, kickoffSeen: false }
  const activeBundle = typeof binding.slug === 'string' ? `drt_${binding.slug}` : null
  const bundleDir = activeBundle === null ? null : bundleDirOf(wsRoot, activeBundle)
  const finalWritten = bundleDir === null ? null : isRegularFile(join(bundleDir, 'final.md'))
  const bundleLocation = activeBundle === null || bundleDir === null ? null
    : bundleDir === join(wsRoot, 'archive', activeBundle) ? 'archive'
      : bundleDir === join(wsRoot, '_abandoned', activeBundle) ? 'abandoned' : 'root'
  return {
    readable,
    // 日志尾部截断（崩溃形态，BUG-434）：前缀事件可用，但调用方必须如实标注「未读全」。
    truncatedTail,
    events: events.length,
    ...identity,
    // BUG-890：preset 走 vendor 同形的 durable 投影（header init + selected apply）。
    preset: readable ? durableAgentPresetOf(events) : null,
    teammate: readable && firstEvent?.type === 'session' ? firstEvent.origin === 'subagent' : null,
    // BUG-903：fork 继承前缀的会话不是本会话的 HITL 候选。
    isSeeded: readable && firstEvent?.type === 'session' ? firstEvent.isSeeded === true : null,
    hitlPending: pending === null ? null : pending.pending,
    hitlAskedAt,
    hitlAgeMs,
    askCalls: readable ? toolCallCount(events, 'ask_user_question') : null,
    askIndefinite: readable ? askIndefiniteOf(events) : null,
    presentCalls: readable ? toolCallCount(events, 'present') : null,
    liveSubagents,
    health,
    turnOpen,
    ...bundle,
    activeBundle,
    bundleLocation,
    bundleBinding: binding.boundBy ?? null,
    finalWritten,
    // BUG-344：在飞子代理存在时不得报 settled（父回合结束但子代理仍在工作）。
    runSettled: readable && turnOpen === false && finalWritten === true && liveSubagents.length === 0,
  }
}
export type RunState = ReturnType<typeof runStateOf>
export function leadHitlCandidate(state: RunState | null | undefined): boolean {
  // BUG-903：seeded fork 继承的 pending 不是本会话的卡，不得作候选。
  return state?.preset === 'lead' && state.hitlPending === true && state.isSeeded !== true
}
