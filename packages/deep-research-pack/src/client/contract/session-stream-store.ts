/**
 * session-stream-store.ts —— 按 `sessionId` 引用计数复用单条 `remote.session.follow` 流，
 * 并对齐 DSH 0.2.2 Gateway 载体恢复契约（BUG-703：`RemoteStreamCarrierError` 等待 `connection/reset` 后静默重连）。
 *
 * 让 `ResearchStatusTab`、`ResearchStatusTitle`、`ResearchHeaderPill`、`watchDelivery` 等同一会话的多个观察面
 * 共享一条 WebSocket journal 流，避免打开一次会话起多条重复订阅；
 * subagent 子会话流不做跨调用持久化缓存，但同样受载体断连透明恢复保护；全员退订或 `dispose()` 时立刻 abort 上游。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { historyEventsAfter, type Follow } from './session-follow.ts'
import type { FollowTarget, JournalFrame } from './status-types.ts'

const DEFAULT_CARRIER_RETRY_DELAY_MS = 300
const DEFAULT_RESET_FALLBACK_MS = 8_000
const DEFAULT_MAX_CARRIER_RETRIES = 8

interface SubscriberQueue {
  readonly signal: AbortSignal
  readonly queue: JournalFrame[]
  waiting: ((result: IteratorResult<JournalFrame>) => void) | null
  rejectWaiting: ((error: unknown) => void) | null
  closed: boolean
  /** 上游正常结束：允许先 drain 已入队尾帧，再 done（与 closed/abort 区分）。 */
  ended: boolean
  error: unknown
  cleanup?: () => void
}

interface SharedStream {
  readonly controller: AbortController
  readonly subscribers: Set<SubscriberQueue>
  hasHistory: boolean
  header?: { readonly isSeeded?: unknown; readonly origin?: unknown } | undefined
  events: unknown[]
  ended: boolean
  error: unknown
}

export interface SessionStreamStoreOptions {
  /** 订阅 DSH 0.2.2 网关 `connection/reset`（WS 重连握手成功）事件；返回退订函数。 */
  readonly subscribeConnectionReset?: (listener: () => void) => () => void
  /** 未注入 `connection/reset` 订阅器时的载体重连退避毫秒数。 */
  readonly retryDelayMs?: number
  /** 注入了 `connection/reset` 时的兜底超时毫秒数（避免漏信号永久挂起）。 */
  readonly resetFallbackMs?: number
  /** 未收到任何新帧前的最大连续物理载体重试次数（超限升级为终态错误）。 */
  readonly maxConsecutiveCarrierRetries?: number
}

export interface SessionStreamStore {
  readonly follow: Follow
  readonly activeCount: () => number
  readonly notifyConnectionReset: () => void
  readonly dispose: () => void
}

/** 跨 bundle 判别 DSH 0.2.2 可重试物理载体断流错误（`RemoteStreamCarrierError`）。 */
export function isRemoteStreamCarrierError(cause: unknown, depth = 0): boolean {
  if (depth > 4 || cause === null || typeof cause !== 'object') return false
  if (Reflect.get(cause, 'name') === 'RemoteStreamCarrierError') return true
  const inner: unknown = Reflect.get(cause, 'cause')
  return inner !== undefined && isRemoteStreamCarrierError(inner, depth + 1)
}

function toThrownError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(typeof cause === 'string' ? cause : String(cause))
}

function pushFrame(sub: SubscriberQueue, frame: JournalFrame): void {
  if (sub.closed) return
  if (sub.waiting !== null) {
    const resolve = sub.waiting
    sub.waiting = null
    sub.rejectWaiting = null
    resolve({ value: frame, done: false })
  } else {
    sub.queue.push(frame)
  }
}

function failSub(sub: SubscriberQueue, error: unknown): void {
  if (sub.closed) return
  sub.error = error
  if (sub.rejectWaiting !== null) {
    const reject = sub.rejectWaiting
    sub.waiting = null
    sub.rejectWaiting = null
    reject(error)
    // BUG-888：rejected `next()` 不会让 for-await 自动调 iterator.return；在此释放订阅与 abort 监听。
    // 只清当次等待者——有排队帧的订阅保持未关闭，next() 会先 drain 再读 sub.error 并清理。
    sub.cleanup?.()
  }
}

function terminateSub(sub: SubscriberQueue): void {
  if (sub.closed) return
  sub.closed = true
  sub.queue.length = 0
  sub.cleanup?.()
  if (sub.waiting !== null) {
    const resolve = sub.waiting
    sub.waiting = null
    sub.rejectWaiting = null
    resolve({ value: undefined, done: true })
  }
}

/** 上游正常结束：只置 ended，不清队列；队列已空且有等待者时 resolve done 并立即 cleanup（BUG-798 / BUG-1050）。 */
function endSub(sub: SubscriberQueue): void {
  if (sub.closed) return
  sub.ended = true
  if (sub.waiting !== null && sub.queue.length === 0) {
    const resolve = sub.waiting
    sub.waiting = null
    sub.rejectWaiting = null
    resolve({ value: undefined, done: true })
    sub.cleanup?.()
  }
}

/**
 * 创建按 `sessionId` 合流且支持 DSH 0.2.2 物理载体恢复的 `SessionStreamStore`。
 */
export function createSessionStreamStore(
  rawFollow: Follow,
  options?: SessionStreamStoreOptions,
): SessionStreamStore {
  const streams = new Map<SessionId, SharedStream>()
  const retryDelayMs = options?.retryDelayMs ?? DEFAULT_CARRIER_RETRY_DELAY_MS
  const resetFallbackMs = options?.resetFallbackMs ?? DEFAULT_RESET_FALLBACK_MS
  const maxCarrierRetries = options?.maxConsecutiveCarrierRetries ?? DEFAULT_MAX_CARRIER_RETRIES
  const hasResetChannel = options?.subscribeConnectionReset !== undefined
  const resetWaiters = new Set<() => void>()
  let connectionGeneration = 0
  let disposed = false

  const isDisposed = (): boolean => disposed

  const notifyConnectionReset = (): void => {
    if (disposed) return
    connectionGeneration += 1
    for (const wake of [...resetWaiters]) wake()
  }

  const unsubscribeReset = options?.subscribeConnectionReset?.(notifyConnectionReset)

  const waitForCarrierReconnect = (
    genAtAttempt: number,
    signal: AbortSignal,
    attempt: number,
  ): Promise<boolean> => {
    if (signal.aborted || isDisposed()) return Promise.resolve(false)
    if (connectionGeneration > genAtAttempt) return Promise.resolve(true)
    return new Promise<boolean>((resolve) => {
      let settled = false
      const finish = (ok: boolean): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resetWaiters.delete(onReset)
        signal.removeEventListener('abort', onAbort)
        resolve(ok)
      }
      const onReset = (): void => { finish(!signal.aborted && !isDisposed()) }
      const onAbort = (): void => { finish(false) }
      resetWaiters.add(onReset)
      signal.addEventListener('abort', onAbort, { once: true })
      const waitMs = hasResetChannel
        ? resetFallbackMs
        : Math.min(retryDelayMs * Math.max(1, attempt), resetFallbackMs)
      const timer = setTimeout(() => { finish(!signal.aborted && !isDisposed()) }, waitMs)
    })
  }

  const startUpstream = (sessionId: SessionId, entry: SharedStream): void => {
    const isUpstreamStopped = (): boolean => entry.controller.signal.aborted || isDisposed()
    void (async () => {
      let consecutiveCarrierRetries = 0
      try {
        while (!isUpstreamStopped()) {
          const genAtAttempt = connectionGeneration
          try {
            for await (const frame of rawFollow(sessionId, entry.controller.signal)) {
              if (isUpstreamStopped()) break
              consecutiveCarrierRetries = 0
              if (frame.kind === 'history') {
                entry.hasHistory = true
                if (frame.header !== undefined) entry.header = frame.header
                entry.events = historyEventsAfter(entry.events, frame)
              } else {
                entry.events.push(frame.event)
              }
              for (const sub of [...entry.subscribers]) {
                pushFrame(sub, frame)
              }
            }
            entry.ended = true
            for (const sub of [...entry.subscribers]) endSub(sub)
            return
          } catch (cause) {
            if (isUpstreamStopped()) return
            if (isRemoteStreamCarrierError(cause) && consecutiveCarrierRetries < maxCarrierRetries) {
              consecutiveCarrierRetries += 1
              const shouldRetry = await waitForCarrierReconnect(genAtAttempt, entry.controller.signal, consecutiveCarrierRetries)
              if (shouldRetry) continue
              return
            }
            entry.error = cause
            for (const sub of [...entry.subscribers]) failSub(sub, cause)
            return
          }
        }
      } finally {
        if (streams.get(sessionId) === entry) streams.delete(sessionId)
      }
    })()
  }

  const followSubagentWithRecovery = (
    target: Exclude<FollowTarget, SessionId>,
    signal: AbortSignal,
  ): AsyncGenerator<JournalFrame> => (async function* () {
    const isSubStopped = (): boolean => signal.aborted || isDisposed()
    let consecutiveCarrierRetries = 0
    while (!isSubStopped()) {
      const genAtAttempt = connectionGeneration
      try {
        for await (const frame of rawFollow(target, signal)) {
          if (isSubStopped()) return
          consecutiveCarrierRetries = 0
          yield frame
        }
        return
      } catch (cause) {
        if (isSubStopped()) return
        if (isRemoteStreamCarrierError(cause) && consecutiveCarrierRetries < maxCarrierRetries) {
          consecutiveCarrierRetries += 1
          const shouldRetry = await waitForCarrierReconnect(genAtAttempt, signal, consecutiveCarrierRetries)
          if (shouldRetry) continue
          return
        }
        throw cause
      }
    }
  })()

  const follow: Follow = (target: FollowTarget, signal: AbortSignal) => {
    if (typeof target !== 'string') {
      return followSubagentWithRecovery(target, signal)
    }
    const sessionId = target
    if (signal.aborted || disposed) {
      const doneGen: AsyncGenerator<JournalFrame, void, unknown> = {
        [Symbol.asyncIterator]() { return doneGen },
        next: () => Promise.resolve({ value: undefined, done: true }),
        return: () => Promise.resolve({ value: undefined, done: true }),
        throw: err => Promise.reject(toThrownError(err)),
        [Symbol.asyncDispose]: async () => {},
      }
      return doneGen
    }
    let entry = streams.get(sessionId)
    if (entry === undefined) {
      entry = {
        controller: new AbortController(),
        subscribers: new Set(),
        hasHistory: false,
        events: [],
        ended: false,
        error: null,
      }
      streams.set(sessionId, entry)
      startUpstream(sessionId, entry)
    }
    const activeEntry = entry
    const sub: SubscriberQueue = {
      signal,
      queue: [],
      waiting: null,
      rejectWaiting: null,
      closed: false,
      ended: false,
      error: null,
    }
    activeEntry.subscribers.add(sub)
    if ((activeEntry.hasHistory || activeEntry.events.length > 0) && !sub.closed) {
      sub.queue.push({
        kind: 'history',
        events: [...activeEntry.events],
        ...(activeEntry.header === undefined ? {} : { header: activeEntry.header }),
      })
    }
    const cleanup = (): void => {
      sub.closed = true
      sub.queue.length = 0
      signal.removeEventListener('abort', cleanup)
      activeEntry.subscribers.delete(sub)
      if (activeEntry.subscribers.size === 0) {
        activeEntry.controller.abort()
        if (streams.get(sessionId) === activeEntry) streams.delete(sessionId)
      }
      if (sub.waiting !== null) {
        const resolve = sub.waiting
        sub.waiting = null
        sub.rejectWaiting = null
        resolve({ value: undefined, done: true })
      }
    }
    sub.cleanup = cleanup
    if (sub.closed) {
      // 信号在 follow() 时已 abort：监听器不会补发，必须立即释放（否则 subscriber 永久残留）。
      cleanup()
    } else {
      signal.addEventListener('abort', cleanup, { once: true })
    }
    const gen: AsyncGenerator<JournalFrame, void, unknown> = {
      [Symbol.asyncIterator]() { return gen },
      async next(): Promise<IteratorResult<JournalFrame, void>> {
        // 取消/销毁必须先于缓冲：abort/dispose 后不得再吐出滞留帧（BUG-798）。
        if (sub.closed || signal.aborted || disposed) {
          cleanup()
          return { value: undefined, done: true }
        }
        if (sub.queue.length > 0) {
          const nextFrame = sub.queue.shift()
          if (nextFrame !== undefined) return { value: nextFrame, done: false }
        }
        if (sub.error !== null) {
          const err = sub.error
          sub.error = null
          cleanup()
          throw toThrownError(err)
        }
        // 上游正常结束且未 abort/dispose：允许先读完已入队尾帧，再 done。
        if (sub.ended || activeEntry.ended) {
          cleanup()
          return { value: undefined, done: true }
        }
        if (activeEntry.error !== null) {
          const err = activeEntry.error
          // BUG-888：直接抛 activeEntry 错误也要先 cleanup，否则死 SubscriberQueue/abort listener 滞留。
          cleanup()
          throw toThrownError(err)
        }
        return await new Promise<IteratorResult<JournalFrame, void>>((resolve, reject) => {
          sub.waiting = resolve
          sub.rejectWaiting = reject
        })
      },
      return(): Promise<IteratorResult<JournalFrame, void>> {
        cleanup()
        return Promise.resolve({ value: undefined, done: true })
      },
      throw(err: unknown): Promise<IteratorResult<JournalFrame, void>> {
        cleanup()
        return Promise.reject(toThrownError(err))
      },
      [Symbol.asyncDispose]: () => {
        cleanup()
        return Promise.resolve()
      },
    }
    return gen
  }

  return {
    follow,
    activeCount: () => streams.size,
    notifyConnectionReset,
    dispose: () => {
      disposed = true
      unsubscribeReset?.()
      for (const wake of [...resetWaiters]) wake()
      resetWaiters.clear()
      for (const entry of streams.values()) {
        entry.controller.abort()
        for (const sub of [...entry.subscribers]) terminateSub(sub)
      }
      streams.clear()
    },
  }
}
