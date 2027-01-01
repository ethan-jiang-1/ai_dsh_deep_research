// checks/lib/shared/run-state.ts — run 操作面状态谓词模块（RFC run-ops-self-diagnosis 的核心件）。
//
// 为什么存在（2026-09-27 第 12 场实录两类真故障，全部有红绿证据）：
//   ① grep 假阳性——'ask_user_question' 字符串在 request/header 的工具 schema 里必有
//     （每个会话的请求头都带工具目录），grep 判"卡挂起"在 prompt 送出 10s 内必然误报；
//     真谓词 = 事件形状，语义正本 = pack hitl-fold（本模块 import 它，不写第二份——
//     role-list-sync 同款"事实源唯一"教训）；
//   ② 判定过急——final.md 存在 ≠ run 完成（第 12 场实录：final 落盘后回合仍在跑、present
//     未声明、HITL2 未发）。本模块拆两粒度：finalWritten（文件在场）与 runSettled
//     （回合已终 + final 在场；present 缺席由 presentCalls 单独暴露，不并入 settled——
//     偏差要显性，不能静默放行）。
//
// 消费方：probes/analyze/watch-run.ts（盯场）、tools/channel/hitl-answer.ts（前置自拒）、
// tests/run/shared/run-state.spec.ts（三态夹具与 native log reader，测试路径零子进程，layering 合规）。
// 运行需 `node --import tsx/esm`（直引 pack .ts 源）。
import { argsObjectOf, ownSessionEventsOf } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { existsSync, lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { foldHitlPending } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { sessionBindingOf } from '../../../packages/deep-research-pack/src/lib/run/client-run.ts'
import { runHealthOf } from '../../../packages/deep-research-pack/src/lib/run/health.ts'
import { bundleCandidates } from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { readSessionEvents } from './session-log.ts'
import { turnOpenOf } from './turn-shape.ts'
import { durableAgentPresetOf } from './agent-preset.ts'
import { objectOf } from './unknown-readers.ts'

export { readSessionEvents }
// 回合形状谓词住在零依赖的 turn-shape.ts：run-driver（无 tsx）也要用它，
// 放在本模块会把 pack .ts 拖进它的 import 闭包。这里原样再导出，消费者不变。
export { turnOpenOf }

const asRecord = objectOf

/** 形状化工具调用计数——grep 假阳性的反义：只认 `tool/call` 事件的 `data.name`，
 * request/header 里的 schema 字符串天然不计入。 */
export function toolCallCount(events: readonly unknown[], name: string): number {
  return events.filter((event) => {
    const record = asRecord(event)
    return record?.type === 'tool/call' && asRecord(record.data)?.name === name
  }).length
}

/** HITL 挂起态（谓词正本 = pack hitl-fold：尾部回合事件形状，session/* 元数据跳过）。 */
export function hitlPendingOf(events: readonly unknown[]): ReturnType<typeof foldHitlPending> {
  return foldHitlPending(events)
}

/** 在飞子代理条目（`subagent/catalog` 的 id + 可读 label）。 */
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

/** Latest non-empty title assigned to a session; missing title remains unknown. */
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

/**
 * 会话绑定的 bundle 目录（D28 三操作桶；根优先，其次 archive/、_abandoned/）。
 * 位置只用于发现，不参与状态判定；同名多处并存时根优先，不猜“哪个才对”。
 * @param wsRoot 研究工作区根。@param bundleName `drt_<slug>` 目录名。
 * @returns 绝对/相对路径 | null。
 */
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

/**
 * 会话 + 工作区组合快照（watcher 与前置自拒的判定输入；全字段可 JSON 序列化打日志）。
 * activeBundle / finalWritten / runSettled 只跟**本会话绑定**的 bundle 走；无绑定 = null
 * （不猜、不拿别的 bundle 的 final 冒充落定）。
 */
export interface RunStateInput {
  /** canonical 会话日志路径。 */
  logPath: string
  /** 研究工作区根。 */
  wsRoot: string
  /** 仅需按 UI 会话身份选路时设 true；默认日志快照不暴露标题与 id。 */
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
  // HITL 已等待时长（G-24）：ask 事件自带 time；pending=true 且时间可读才给数，否则 null（不猜）。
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
  // null = 无绑定/不可读，不能判；false = 绑定的 bundle 无 final；true = 有。
  // D28：final 判定跨三操作桶，不因归档/停放把已落 final 误报成未落。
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
    // teammate 身份信号（加性字段）：teammate 会话的 agentPreset 继承父会话组合（实盘 =
    // 'lead'），preset 字段对它们不表身份；真信号 = 首事件 origin==='subagent'。无 origin
    // 的顶层会话（kickoff/GUI 建）→ false；不可读 → null（不猜）。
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
    // runSettled = 回合已终 + **本会话绑定 bundle** 的 final 在场。无绑定 → false（未知不是落定）；
    // present 缺席不阻塞 settled（由 presentCalls 暴露偏差）。
    // BUG-344：在飞子代理存在时不得报 settled（父回合结束但子代理仍在工作）。
    runSettled: readable && turnOpen === false && finalWritten === true && liveSubagents.length === 0,
  }
}

/**
 * 盘侧谓词选卡面（审计 P3 件⑨）：HITL 卡只由 lead 发起——挂起候选必须 preset === 'lead'。
 * 队友会话（preset 为非 lead 的角色，清单正本 = 盘上 presets/）与非 lead 会话的 pending
 * 不可选，防误答陈旧卡；未知 preset（日志残缺/格式漂移）同样不可选（缺失偏"不答"方向，
 * 不偏"误答"）。
 */
export type RunState = ReturnType<typeof runStateOf>

export function leadHitlCandidate(state: RunState | null | undefined): boolean {
  // BUG-903：seeded fork 继承的 pending 不是本会话的卡，不得作候选。
  return state?.preset === 'lead' && state.hitlPending === true && state.isSeeded !== true
}

/** 观察窗到点后的状态（watch-run 的唯一纯判据；顺序与既有 HITL/落定/不可读优先级一致）。 */
export type WatchWindowOutcome = 'HITL-PENDING' | 'RUN-SETTLED' | 'UNREADABLE' | 'RUNNING' | 'TIMEOUT'

/** `watchWindowOutcomeOf` 的输入（由 runStateOf 的字段显式挑出，避免把展示字段带进判据）。 */
export interface WatchWindowInput {
  readonly hitlCandidate: boolean
  readonly runSettled: boolean
  readonly readable: boolean
  readonly turnOpen: boolean | null
  readonly liveSubagents: readonly LiveSubagent[]
  readonly health?: { readonly stalled?: boolean | null } | null
}

/**
 * 观察窗到点后该报什么。0.4 原生 subagent 路径下，Lead 派 worker 后可能先结束自己的回合，
 * 此时 `turnOpen=false` 但 `liveSubagents` 仍活跃——那是正常在跑，不是 TIMEOUT。
 * 已有 `liveSubagents` / `health.stalled` 是事实源；本函数只决定状态，不读盘。
 */
export function watchWindowOutcomeOf(input: WatchWindowInput): WatchWindowOutcome {
  if (input.hitlCandidate) return 'HITL-PENDING'
  if (input.runSettled) return 'RUN-SETTLED'
  if (!input.readable) return 'UNREADABLE'
  if ((input.turnOpen === true || input.liveSubagents.length > 0) && input.health?.stalled !== true) return 'RUNNING'
  return 'TIMEOUT'
}
