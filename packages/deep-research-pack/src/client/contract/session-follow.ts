// session-follow.ts — journal follow 的装配层（wire 帧 → 观察面领域帧）。
//
// 从 client/index.ts 拆出（2026-11-03 审计 P4：apply 612 行 → 目标 ≤250）。纯装配、
// 无 DOM/React；`remote` 以结构类型注入，测试用假 remote 直接驱动。
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { FollowTarget, JournalFrame } from './status-types.ts'
import { methodLibraryCoachEventOf, type MethodLibraryCoachEvent } from '../../lib/method-library/method-library-events.ts'

/** 一条 follow 流（组件注入面 + 内部消费共用同一形状）。 */
export type Follow = (target: FollowTarget, signal: AbortSignal) => AsyncGenerator<JournalFrame>

/** `remote.session.follow` 的最小结构面（vendor wire 帧）。 */
export interface FollowRemoteLike {
  readonly session: {
    follow(input: { readonly address: unknown }, signal: AbortSignal): AsyncIterable<{
      readonly type: string
      readonly records?: readonly { readonly event: unknown }[]
      readonly event?: unknown
      readonly hasMore?: boolean
      readonly cursor?: number
    }>
  }
}

/** 建 follow：snapshot → history、event → event；其余帧类型忽略（vendor 未来帧不炸）。
 *  BUG-925：snapshot 的 hasMore/cursor 必须随 history 帧保留（有界尾部快照 ≠ 完整历史）。 */
export function createFollow(remote: FollowRemoteLike): Follow {
  return async function* follow(target, signal) {
    const address = typeof target === 'string' ? { kind: 'session' as const, sessionId: target } : target
    for await (const frame of remote.session.follow({ address }, signal)) {
      if (frame.type === 'snapshot') {
        yield {
          kind: 'history',
          events: (frame.records ?? []).map(record => record.event),
          ...(typeof frame.hasMore === 'boolean' ? { hasMore: frame.hasMore } : {}),
          ...(typeof frame.cursor === 'number' ? { cursor: frame.cursor } : {}),
        }
      } else if (frame.type === 'event') {
        yield { kind: 'event', event: frame.event }
      }
    }
  }
}

function eventIdentityOf(event: unknown): string | null {
  if (typeof event === 'object' && event !== null && 'seq' in event) {
    const seq: unknown = event.seq
    if (typeof seq === 'number' && Number.isFinite(seq)) return `seq:${seq}`
  }
  try {
    return `json:${JSON.stringify(event)}`
  } catch {
    return null
  }
}

/**
 * BUG-925：history 帧的合并规则（所有 follow 消费者共用的唯一正本）。
 * - 非有界快照（hasMore !== true）是完整历史 → 整体替换（首次加载 / 无界快照语义不变）。
 * - 有界尾部快照（hasMore === true）不是完整历史：保留已累积事件，只追加未见过的事件（按 seq / 内容去重）。
 * 这样 BUG-909 的 clean-end 重订不会用最近 50 条快照把更早的 HITL ask / 交付事实清掉。
 */
export function historyEventsAfter(
  previous: readonly unknown[],
  frame: Extract<JournalFrame, { kind: 'history' }>,
): unknown[] {
  if (frame.hasMore !== true) return [...frame.events]
  if (previous.length === 0) return [...frame.events]
  const seen = new Set<string>()
  const seenIdentity = new Set<unknown>()
  for (const event of previous) {
    const id = eventIdentityOf(event)
    if (id !== null) seen.add(id)
    else seenIdentity.add(event)
  }
  const out = [...previous]
  for (const event of frame.events) {
    const id = eventIdentityOf(event)
    if (id !== null) {
      if (seen.has(id)) continue
      seen.add(id)
    } else {
      if (seenIdentity.has(event)) continue
      seenIdentity.add(event)
    }
    out.push(event)
  }
  return out
}

/**
 * 首屏起步卡的一次性探测：follow 的首帧 snapshot 里有没有用户消息；拿到就 abort，
 * 不订阅后续事件。失败按"没有消息"处理（卡片仍显示，不红错）。
 */
export async function hasUserMessage(follow: Follow, sessionId: SessionId): Promise<boolean> {
  const controller = new AbortController()
  try {
    for await (const frame of follow(sessionId, controller.signal)) {
      if (frame.kind === 'history') return frame.events.some(event => (event as { type?: string } | null)?.type === 'user/message')
      return false
    }
  } catch {
    return false
  } finally {
    controller.abort()
  }
  return false
}

/**
 * 方法编辑会话的事件流：首帧 history 视为 ready（会话可访谈），后续 event 解码成 coach 事件。
 * 解码不到的事件忽略（live event 是追加流，形态归 lib/method-library-events.ts）。
 */
export async function watchCoach(
  follow: Follow,
  sessionId: SessionId,
  signal: AbortSignal,
  onEvent: (event: MethodLibraryCoachEvent) => void,
  onReady: () => void,
): Promise<void> {
  let ready = false
  for await (const frame of follow(sessionId, signal)) {
    // 上游 follow 可能忽略 signal 继续吐帧：消费者侧再守一次，abort 后绝不触发回调。
    if (signal.aborted) return
    if (frame.kind === 'history') {
      if (!ready) {
        ready = true
        onReady()
      }
      continue
    }
    const event = methodLibraryCoachEventOf(frame.event)
    if (event !== null) onEvent(event)
  }
}


/**
 * BUG-909：follow 流 clean end（vendor 关闭流但没报错）不得让观察面静默停更。
 * 有界退避重订（1s/2s/4s，最多 3 次）；仍反复 clean end → throw，交消费者既有 error 面显示。
 * abort 是正常取消：不重订、不报错。
 */
export const FOLLOW_CLEAN_END_MAX_RETRIES = 3
export const FOLLOW_CLEAN_END_RETRY_DELAY_MS = 1_000

export interface FollowRetryOptions {
  readonly maxRetries?: number
  readonly retryDelayMs?: number
  /** 重试耗尽时的行为：'throw' 抛错（默认，交由页面 error 面呈现）；'stop' 静默停流（后台 watcher 用）。 */
  readonly onExhausted?: 'throw' | 'stop'
  /** 可选退避唤醒器：显式 re-sync 触发时提前结束退避等待，返回取消监听函数。 */
  readonly wakeRetry?: (onWake: () => void) => () => void
}

export async function* followWithCleanEndRetry<Frame, Target>(
  follow: (target: Target, signal: AbortSignal) => AsyncIterable<Frame>,
  target: Target,
  signal: AbortSignal,
  options: FollowRetryOptions = {},
): AsyncGenerator<Frame> {
  const maxRetries = options.maxRetries ?? FOLLOW_CLEAN_END_MAX_RETRIES
  const retryDelayMs = options.retryDelayMs ?? FOLLOW_CLEAN_END_RETRY_DELAY_MS
  const onExhausted = options.onExhausted ?? 'throw'
  let cleanEnds = 0
  for (;;) {
    let ended = false
    try {
      for await (const frame of follow(target, signal)) yield frame
      ended = !signal.aborted
    } catch (error) {
      if (signal.aborted) return
      throw error
    }
    if (!ended) return
    cleanEnds += 1
    if (cleanEnds > maxRetries) {
      if (onExhausted === 'stop') return
      throw new Error(`follow stream ended cleanly ${cleanEnds} times without error — gave up after ${maxRetries} retries`)
    }
    await new Promise<void>((resolve) => {
      if (signal.aborted) { resolve(); return }
      let settled = false
      const cancelHolder: { unwake?: (() => void) | undefined } = {}
      const done = (): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        signal.removeEventListener('abort', done)
        cancelHolder.unwake?.()
        resolve()
      }
      const timer = setTimeout(done, retryDelayMs * 2 ** (cleanEnds - 1))
      signal.addEventListener('abort', done, { once: true })
      cancelHolder.unwake = options.wakeRetry?.(done)
    })
    if (signal.aborted) return
  }
}

/** 单调累积后的 journal 流更新：同时暴露当次原始帧与经有界快照合并后的完整事件序列。 */
export interface MonotonicJournalUpdate<Frame extends JournalFrame = JournalFrame> {
  readonly frame: Frame
  readonly events: readonly unknown[]
}

/**
 * 唯一推荐的历史累积型 follow 消费原语：把 clean-end 退避重订与 hasMore 有界快照单调合并收进同一缝层，
 * 调用方不再手写 `events` 替换/追加循环（消除 BUG-888 / BUG-909 / BUG-913 / BUG-925 同族分叉）。
 */
export async function* followMonotonicEvents<
  Frame extends JournalFrame = JournalFrame,
  Target = FollowTarget,
>(
  follow: (target: Target, signal: AbortSignal) => AsyncIterable<Frame>,
  target: Target,
  signal: AbortSignal,
  options: FollowRetryOptions = {},
): AsyncGenerator<MonotonicJournalUpdate<Frame>> {
  let events: unknown[] = []
  for await (const frame of followWithCleanEndRetry(follow, target, signal, options)) {
    if (signal.aborted) return
    const current: JournalFrame = frame
    events = current.kind === 'history' ? historyEventsAfter(events, current) : [...events, current.event]
    yield { frame, events }
  }
}
