// health.ts — run 停摆的派生判据（BUG-348）：只从会话事件算，不写任何文件。
// 判据 = 超过阈值没有新事件 **且** 最后回合留下了错误；只看静默不告警（长回合合法），
// 只看错误也不告警（已恢复的 retry 正常）。观察面（驾驶舱横幅 / watch-run）共同消费。
import { asRecord } from '../shared/text-fold.ts'
export interface RunHealth {
  readonly lastActivityAt: number | null
  readonly lastTurnError: string | null
  readonly quietMs: number | null
  readonly stalled: boolean
  readonly blockedByGuard?: 'circuit_open' | 'present_prereq' | null
  readonly guardMessage?: string | null
}

export const DEFAULT_STALL_MS = 30 * 60_000

const timeOf = (event: unknown): number | null => {
  const time = asRecord(event)?.time
  return typeof time === 'number' && Number.isFinite(time) ? time : null
}

/** 最后一条可读的失败信号（provider retry / turn 终局错误）；没有 = null。 */
const failureOf = (event: unknown): string | null => {
  const record = asRecord(event)
  if (record === null) return null
  const data = asRecord(record.data)
  // BUG-507：工具结果里的失败（如 ask_user_question 被取消后返回的 `Error: …`）同样是
  // 「最后一回合留下的错误」——此前只读 llm/retry 与 data.error，悬空回合因此永远不进停摆判据。
  if (record.type === 'tool/result') {
    const message = asRecord(data?.message)
    const blocks = Array.isArray(message?.content) ? message.content : []
    const texts: string[] = []
    let blockIsError = false
    for (const block of blocks) {
      const item = asRecord(block)
      if (item === null) continue
      if (item.isError === true) blockIsError = true
      if (typeof item.text === 'string' && item.text.trim() !== '') texts.push(item.text.trim())
      if (Array.isArray(item.content)) {
        for (const inner of item.content) {
          const innerText = asRecord(inner)?.text
          if (typeof innerText === 'string' && innerText.trim() !== '') texts.push(innerText.trim())
        }
      }
    }
    const isErr = data?.isError === true || message?.isError === true || blockIsError
    // BUG-1154：仅结构化失败信号（isError/error）才提取 Error: 正文，防止成功读取文档触发 circuit_open 假熔断。
    if (isErr) {
      const prefixedErr = texts.find(text => /^\s*Error:/i.test(text))
      if (prefixedErr !== undefined) return prefixedErr.slice(0, 200)
      if (texts[0] !== undefined) return texts[0].slice(0, 200)
    }
    const toolErr = data?.error
    const errObj = asRecord(toolErr)
    const toolErrMsg = typeof toolErr === 'string' ? toolErr : errObj?.message
    if (typeof toolErrMsg === 'string' && toolErrMsg.trim() !== '') return toolErrMsg.trim().slice(0, 200)
    if (isErr || (toolErr !== undefined && toolErr !== null)) {
      if (texts[0] !== undefined) return texts[0].slice(0, 200)
      if (typeof errObj?.code === 'string' && errObj.code.trim() !== '') return errObj.code.trim().slice(0, 200)
      if (typeof errObj?.name === 'string' && errObj.name.trim() !== '') return errObj.name.trim().slice(0, 200)
      if (isErr) return 'tool error'
    }
  }
  if (record.type === 'llm/retry') {
    const failure = asRecord(data?.failure)
    if (typeof failure?.message === 'string' && failure.message.trim() !== '') return failure.message
    if (typeof failure?.code === 'string' && failure.code.trim() !== '') return failure.code
  }
  // BUG-509：终结回合的错误住 `turn/end.data.reason.error`（不是 `data.error`）——
  // 只读顶层等于把「回合以错误结束」整类信号丢掉，静默停在无人告警。
  const reason = asRecord(data?.reason)
  if (reason !== null) {
    const nested = reason.error ?? reason.failure
    const message = typeof nested === 'string' ? nested : asRecord(nested)?.message
    if (typeof message === 'string' && message.trim() !== '') return message.trim().slice(0, 200)
  }
  const error = data?.error
  if (typeof error === 'string' && error.trim() !== '') return error
  const errorRec = asRecord(error)
  if (errorRec !== null) {
    const message = errorRec.message
    if (typeof message === 'string' && message.trim() !== '') return message
  }
  return null
}

/**
 * 活动谓词（BUG-351）：只有 agent 回合工作事件推进「最后活动时间」。
 * 打开历史会话时服务端会向 follow 快照注入 `session/end-seed`、`permission/preset`、`sandbox/mode`、
 * `approval/policy`（时间戳 = 打开时刻），它们不进 durable log，也不能把静默窗口清零。
 */
const ACTIVITY_TYPES = new Set([
  'turn/start', 'turn/end', 'step/start', 'step/end',
  'llm/retry', 'llm/retry-started',
  'tool/call', 'tool/result',
  'assistant/message', 'assistant/attempt', 'user/message',
  'agent/inbox/spliced', 'team/task',
  'subagent/catalog', 'subagent/start', 'subagent/end',
  'deliverables/presented',
])
const isAgentActivity = (event: unknown): boolean => {
  const type = asRecord(event)?.type
  return typeof type === 'string' && ACTIVITY_TYPES.has(type)
}

const INTERRUPTED_TURN_REASONS = new Set(['interrupted', 'aborted', 'cancelled', 'canceled'])

function guardBlockOf(event: unknown, extractedFailure: string | null): {
  readonly kind: 'circuit_open' | 'present_prereq'
  readonly message: string
} | null {
  const record = asRecord(event)
  if (record === null) return null
  const data = asRecord(record.data)
  const errObj = asRecord(data?.error)
  const reasonErr = asRecord(asRecord(data?.reason)?.error)
  const code = typeof errObj?.code === 'string'
    ? errObj.code
    : typeof reasonErr?.code === 'string'
      ? reasonErr.code
      : ''
  const raw = extractedFailure ?? ''
  if (code === 'TOOL_FAILURE_CIRCUIT_OPEN' || /TOOL_FAILURE_CIRCUIT_OPEN|\[guard:failure-streak\]/.test(raw)) {
    return { kind: 'circuit_open', message: raw !== '' ? raw : 'TOOL_FAILURE_CIRCUIT_OPEN' }
  }
  if (code === 'PRESENT_PREREQ_UNMET' || /PRESENT_PREREQ_UNMET|\[guard:present-prereq\]/.test(raw)) {
    return { kind: 'present_prereq', message: raw !== '' ? raw : 'PRESENT_PREREQ_UNMET' }
  }
  return null
}

/** `turn/end` 是否以中断/取消收口（无嵌字 error 也算未成功；BUG-803）。 */
function isInterruptedTurnEnd(event: unknown): boolean {
  const data = asRecord(asRecord(event)?.data)
  const reason = asRecord(data?.reason)
  const kind = typeof reason?.type === 'string' ? reason.type : typeof reason?.kind === 'string' ? reason.kind : ''
  return kind.trim() !== '' && INTERRUPTED_TURN_REASONS.has(kind.trim().toLowerCase())
}

/**
 * 增量健康折叠状态（BUG-967）：`runHealthOf` 的一次性折叠与 tracker 的逐事件推进共用
 * 同一份转移逻辑，`health()` 只做 O(1) finalize，不再重扫全部历史事件（旧实现 O(n²)）。
 */
export interface RunHealthState {
  readonly lastActivityAt: number | null
  readonly lastTurnError: string | null
  readonly turnOpen: boolean
  readonly lastEventType: string | null
  readonly blockedByGuard: 'circuit_open' | 'present_prereq' | null
  readonly guardMessage: string | null
}

export interface RunHealthOptions {
  readonly now?: number
  readonly stallMs?: number
}

export function initialRunHealthState(): RunHealthState {
  return {
    lastActivityAt: null,
    lastTurnError: null,
    turnOpen: false,
    lastEventType: null,
    blockedByGuard: null,
    guardMessage: null,
  }
}

/** 纯转移：读入一条事件，返回下一条折叠状态（不重读此前事件）。 */
export function advanceRunHealthState(state: RunHealthState, event: unknown): RunHealthState {
  let { lastActivityAt, lastTurnError, turnOpen, lastEventType, blockedByGuard, guardMessage } = state
  const record = asRecord(event)
  const type = typeof record?.type === 'string' ? record.type : null
  const time = timeOf(event)
  if (time !== null && isAgentActivity(event) && (lastActivityAt === null || time > lastActivityAt)) lastActivityAt = time
  if (type !== null && isAgentActivity(event)) lastEventType = type
  if (type === 'turn/start') {
    turnOpen = true
    lastTurnError = null
    // BUG-1046：自动续轮 turn/start 不得清空守卫阻断（blockedByGuard/guardMessage 须维持到真人消息或 deliverables/presented）。
    return { lastActivityAt, lastTurnError, turnOpen, lastEventType, blockedByGuard, guardMessage }
  }
  if (type === 'user/message') {
    const source = asRecord(asRecord(record?.data)?.source)
    if (source?.kind === 'user') {
      lastTurnError = null
      blockedByGuard = null
      guardMessage = null
    }
  }
  if (type === 'deliverables/presented' && blockedByGuard === 'present_prereq') {
    blockedByGuard = null
    guardMessage = null
  }
  // 只认**最后一回合**的错误：新回合/人类新输入清空；本回合正常收口（turn/end 且无 error）清空普通 retry，
  // 但守卫触发的连败熔断 / 交付前置阻塞跨越正常收口的说明回合保留，直到人类发消息复位（M9）。
  const failure = failureOf(event)
  const guardBlock = guardBlockOf(event, failure)
  if (guardBlock !== null) {
    blockedByGuard = guardBlock.kind
    guardMessage = guardBlock.message
  }
  if (type === 'turn/end') {
    turnOpen = false
    if (failure === null) {
      // 中断/取消不是成功收口：保留本回合已记录的 retry/工具失败，至少标出中断（BUG-803）。
      lastTurnError = isInterruptedTurnEnd(event)
        ? (lastTurnError ?? 'turn interrupted')
        : blockedByGuard !== null
          ? (guardMessage ?? lastTurnError)
          : null
    } else {
      lastTurnError = failure
    }
    return { lastActivityAt, lastTurnError, turnOpen, lastEventType, blockedByGuard, guardMessage }
  }
  if (failure !== null) lastTurnError = failure
  return { lastActivityAt, lastTurnError, turnOpen, lastEventType, blockedByGuard, guardMessage }
}

/** 用当前时刻与阈值收口状态（quietMs / stalled 的派生部分）。 */
export function finalizeRunHealthState(state: RunHealthState, options: RunHealthOptions = {}): RunHealth {
  const now = options.now === undefined ? Date.now() : options.now
  const stallMs = options.stallMs === undefined ? DEFAULT_STALL_MS : options.stallMs
  const { lastActivityAt, lastTurnError, turnOpen, lastEventType, blockedByGuard, guardMessage } = state
  const quietMs = lastActivityAt === null || !Number.isFinite(now) ? null : Math.max(0, now - lastActivityAt)
  // BUG-507：回合悬空 = turn 未收口 **且** 最后一条事件是已完成工具结果——此后既没有下一次
  // 模型调用、也没有 step/end，agent loop 已经不会再推进。它和"长工具在飞"（最后事件是
  // tool/call）必须区分：后者是合法长回合，前者是静默死亡。悬空且静默超阈值 = stalled。
  const dangling = turnOpen && lastEventType === 'tool/result'
  return {
    lastActivityAt,
    lastTurnError,
    quietMs,
    stalled: quietMs !== null && quietMs >= stallMs && (lastTurnError !== null || dangling),
    blockedByGuard,
    guardMessage,
  }
}

export function runHealthOf(events: readonly unknown[], options: RunHealthOptions = {}): RunHealth {
  let state = initialRunHealthState()
  for (const event of events) state = advanceRunHealthState(state, event)
  return finalizeRunHealthState(state, options)
}

/**
 * 停摆横幅的可行动门（BUG-348/353/354）：只有**已绑定、未交付、未挂起**的 run 才给恢复指引。
 * 已交付后再失败的回合（353）与未绑定会话的失败回合（354）都不该让用户去"恢复"一个
 * 已完成的 run 或不存在的 run；文案键与参数由调用方注入的 t 解析。
 */
export interface StalledBannerState {
  readonly health: RunHealth | null | undefined
  readonly bound: boolean
  readonly delivered: boolean
  readonly hitlPending?: boolean
}
export function stalledBannerOf(state: StalledBannerState, t: (key: 'runStalledBanner' | 'runStalledNoError', params?: Record<string, string>) => string): string | null {
  const { health, bound, delivered, hitlPending = false } = state
  if (health?.stalled !== true) return null
  if (!bound || delivered || hitlPending) return null
  const minutes = String(Math.round((health.quietMs ?? 0) / 60000))
  const error = health.lastTurnError ?? ''
  // 悬空回合不一定留下错误文本（工具结果没报错、只是再没有下一步）——别渲染空引号。
  return error.trim() === ''
    ? t('runStalledNoError', { minutes })
    : t('runStalledBanner', { minutes, error })
}
