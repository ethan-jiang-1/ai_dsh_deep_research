// run-session-store.ts — Layer-0 共享 Lead 会话状态与扫描 Store（零 Layer-1 依赖 / 零 CJK）。
//
// 收口原 5 条平行 `followMonotonicEvents` 循环（useStatusFeed / ResearchStatusTitle / ResearchHeaderPill /
// ResearchFinalTab / useGraphFeed），并消除 ResearchHeaderPill 的重复磁盘回执扫描。
// 6 项不变量：
//   1. `getSnapshot()` 引用严格稳定（空态为冻结单例 `EMPTY_RUN_SESSION_SNAPSHOT`，防 BUG-1228 渲染死循环）；
//   2. 异步循环统一持 `const control = { disposed: false }`；
//   3. 按 `journalSubs`/`receiptSubs`/`fullSubs` 引用计数，归零即 abort 并清理定时器；
//   4. `fullSubs > 0` 时 receipt 免费复用 full 扫描结果且重扫不闪清旧回执（BUG-1164）；
//   5. fallback 模式下 `runSource` 引用变化即触发重扫（兼容单测替换注入源）；
//   6. 保留 3× 2s 断流退避重试与手动 `retryJournal`（BUG-045 / BUG-936）。
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { foldHitlPending, type HitlState } from '../../lib/events/hitl-fold.ts'
import { bindingTrust, type BindingTrust } from '../../lib/run/run-client.ts'
import type { RunSource } from '../../lib/run/run-bundle.ts'
import { errorDetailOf } from '../../lib/shared/error-detail.ts'
import { isRecord } from '../../lib/shared/text-fold.ts'
import { followMonotonicEvents } from './session-follow.ts'
import type { JournalFrame } from './status-types.ts'
import {
  createControlWriteTracker,
  scanReceiptAndQuestion,
  scanRunBundle,
  type BundleScanOutcome,
  type ReceiptScanSnapshot,
} from './run-bundle-scan.ts'
import { reportClientSoftError } from './dsh-seam.ts'

/** 扫描等级：none（仅 journal）/ receipt（轻量回执）/ full（十件完整扫描）。 */
export type RunSessionScanMode = 'none' | 'receipt' | 'full'

/** 结构兼容性 follow 函数签名（同时接受 `Follow` 与 `ResearchGraphInjected['follow']`）。 */
export type RunSessionFollow = (sessionId: SessionId, signal: AbortSignal) => AsyncIterable<JournalFrame>

/** 共享 Lead 会话快照（引用稳定，供 `useSyncExternalStore` 消费）。 */
export interface RunSessionSnapshot {
  readonly events: readonly unknown[]
  readonly journalSeen: boolean
  readonly journalError: string | null
  readonly journalRetryExhausted: boolean
  readonly hitl: HitlState
  readonly trust: BindingTrust
  readonly slug: string | null
  readonly receipt: ReceiptScanSnapshot
  readonly fullOutcome: Exclude<BundleScanOutcome, { readonly kind: 'aborted' }> | null
  readonly fullScanSettled: boolean
  readonly fullScanVersion: number
  readonly scanThrew: boolean
}

const EMPTY_HITL: HitlState = Object.freeze({ pending: false, since: undefined })
const EMPTY_TRUST: BindingTrust = Object.freeze({ kind: 'unbound' })
const EMPTY_RECEIPT: ReceiptScanSnapshot = Object.freeze({
  questionText: null,
  diskDelivered: null,
  diskDeliveredVersion: null,
})

/** 未绑定/无会话时的冻结空态单例（确保 `getSnapshot` 引用稳定）。 */
export const EMPTY_RUN_SESSION_SNAPSHOT: RunSessionSnapshot = Object.freeze({
  events: Object.freeze([]),
  journalSeen: false,
  journalError: null,
  journalRetryExhausted: false,
  hitl: EMPTY_HITL,
  trust: EMPTY_TRUST,
  slug: null,
  receipt: EMPTY_RECEIPT,
  fullOutcome: null,
  fullScanSettled: false,
  fullScanVersion: 0,
  scanThrew: false,
})

const FULL_REFRESH_MS = 30_000
const CONTROL_RESCAN_DEBOUNCE_MS = 150
const JOURNAL_RETRY_DELAY_MS = 2_000
const JOURNAL_MAX_RETRIES = 3

/** `RunSessionStore.subscribe` 选项。 */
export interface RunSessionSubscribeOptions {
  readonly sessionId: SessionId
  readonly follow: RunSessionFollow
  readonly scan: RunSessionScanMode
  readonly runSource?: ((sessionId: SessionId) => RunSource) | undefined
  readonly onListener: () => void
}

/** 共享 Lead 会话 Store 对外接口。 */
export interface RunSessionStore {
  getSnapshot(sessionId: SessionId | undefined): RunSessionSnapshot
  subscribe(options: RunSessionSubscribeOptions): () => void
  updateRunSource(sessionId: SessionId, runSource: ((sessionId: SessionId) => RunSource) | undefined): void
  rescan(sessionId: SessionId): void
  retryJournal(sessionId: SessionId): void
  dispose(): void
}

function trustKey(trust: BindingTrust): string {
  if (trust.kind === 'bound') return `bound:${trust.slug}:${trust.boundBy}`
  if (trust.kind === 'suppressed') return `suppressed:${trust.slug}:${trust.reason}`
  return 'unbound'
}

interface DisposableFlag {
  readonly isDisposed: () => boolean
  dispose(): void
}

function createDisposableFlag(): DisposableFlag {
  let disposed = false
  return {
    isDisposed: () => disposed,
    dispose(): void { disposed = true },
  }
}

interface SessionEntry {
  readonly sessionId: SessionId
  follow: RunSessionFollow
  runSource: ((sessionId: SessionId) => RunSource) | undefined
  snapshot: RunSessionSnapshot
  readonly listeners: Set<() => void>
  journalSubs: number
  receiptSubs: number
  fullSubs: number
  followAbort: AbortController | null
  followControl: DisposableFlag | null
  scanAbort: AbortController | null
  scanControl: DisposableFlag | null
  debounceTimer: ReturnType<typeof setTimeout> | null
  retryTimer: ReturnType<typeof setTimeout> | null
  refreshTimer: ReturnType<typeof setInterval> | null
  retryAttempt: number
  prevPending: boolean
  scannedSlug: string | null
  scannedSourceRef: ((sessionId: SessionId) => RunSource) | undefined
  lastScanMode: RunSessionScanMode
}

/** 创建可销毁的 Layer-0 `RunSessionStore` 实例。 */
export function createRunSessionStore(): RunSessionStore {
  const entries = new Map<SessionId, SessionEntry>()
  const storeControl = createDisposableFlag()

  const notify = (entry: SessionEntry): void => {
    for (const listener of [...entry.listeners]) listener()
  }

  const updateSnapshot = (entry: SessionEntry, patch: Partial<RunSessionSnapshot>): void => {
    entry.snapshot = { ...entry.snapshot, ...patch }
    notify(entry)
  }

  const clearTimers = (entry: SessionEntry): void => {
    if (entry.debounceTimer !== null) {
      clearTimeout(entry.debounceTimer)
      entry.debounceTimer = null
    }
    if (entry.retryTimer !== null) {
      clearTimeout(entry.retryTimer)
      entry.retryTimer = null
    }
    if (entry.refreshTimer !== null) {
      clearInterval(entry.refreshTimer)
      entry.refreshTimer = null
    }
  }

  const stopScan = (entry: SessionEntry): void => {
    if (entry.scanControl !== null) {
      entry.scanControl.dispose()
      entry.scanControl = null
    }
    if (entry.scanAbort !== null) {
      entry.scanAbort.abort()
      entry.scanAbort = null
    }
    if (entry.debounceTimer !== null) {
      clearTimeout(entry.debounceTimer)
      entry.debounceTimer = null
    }
    if (entry.refreshTimer !== null) {
      clearInterval(entry.refreshTimer)
      entry.refreshTimer = null
    }
  }

  const stopFollow = (entry: SessionEntry): void => {
    if (entry.followControl !== null) {
      entry.followControl.dispose()
      entry.followControl = null
    }
    if (entry.followAbort !== null) {
      entry.followAbort.abort()
      entry.followAbort = null
    }
    if (entry.retryTimer !== null) {
      clearTimeout(entry.retryTimer)
      entry.retryTimer = null
    }
  }

  const desiredScanMode = (entry: SessionEntry): RunSessionScanMode => (
    entry.fullSubs > 0 ? 'full' : entry.receiptSubs > 0 ? 'receipt' : 'none'
  )

  const runScan = (entry: SessionEntry): void => {
    if (storeControl.isDisposed()) return
    const mode = desiredScanMode(entry)
    const slug = entry.snapshot.slug
    const sourceFn = entry.runSource
    if (mode === 'none' || slug === null || sourceFn === undefined) {
      stopScan(entry)
      entry.scannedSlug = null
      entry.scannedSourceRef = sourceFn
      entry.lastScanMode = mode
      if (entry.snapshot.fullOutcome !== null || entry.snapshot.fullScanSettled || entry.snapshot.scanThrew) {
        updateSnapshot(entry, {
          fullOutcome: null,
          fullScanSettled: false,
          scanThrew: false,
          ...(slug === null ? { receipt: EMPTY_RECEIPT } : {}),
        })
      }
      return
    }

    if (entry.scanControl !== null) entry.scanControl.dispose()
    if (entry.scanAbort !== null) entry.scanAbort.abort()
    const controller = new AbortController()
    const control = createDisposableFlag()
    entry.scanAbort = controller
    entry.scanControl = control
    entry.scannedSlug = slug
    entry.scannedSourceRef = sourceFn
    entry.lastScanMode = mode

    const source = sourceFn(entry.sessionId)
    if (mode === 'full') {
      void (async () => {
        try {
          const outcome = await scanRunBundle(source, slug, controller.signal)
          if (storeControl.isDisposed() || control.isDisposed() || controller.signal.aborted || outcome.kind === 'aborted') return
          if (outcome.kind === 'bundle-failed') {
            updateSnapshot(entry, {
              fullOutcome: outcome,
              fullScanSettled: true,
              fullScanVersion: entry.snapshot.fullScanVersion + 1,
              scanThrew: false,
            })
            return
          }
          // fullSubs > 0 时免费复用完整扫描结果投影 receipt，仅在确认缺失/悬空时清空旧回执（BUG-1164）。
          const nextReceipt: ReceiptScanSnapshot = {
            questionText: outcome.face.questionText,
            diskDelivered: outcome.receiptDelivery?.path ?? entry.snapshot.receipt.diskDelivered,
            diskDeliveredVersion: outcome.receiptDelivery !== null
              ? outcome.receiptDeclaredVersion
              : entry.snapshot.receipt.diskDeliveredVersion,
          }
          const finalReceipt: ReceiptScanSnapshot = outcome.receiptDangling || outcome.receiptConfirmedAbsent
            ? { questionText: outcome.face.questionText, diskDelivered: null, diskDeliveredVersion: null }
            : nextReceipt
          updateSnapshot(entry, {
            fullOutcome: outcome,
            fullScanSettled: true,
            fullScanVersion: entry.snapshot.fullScanVersion + 1,
            scanThrew: false,
            receipt: finalReceipt,
          })
        } catch (cause) {
          if (storeControl.isDisposed() || control.isDisposed() || controller.signal.aborted) return
          reportClientSoftError('run-session-store.fullScan', cause)
          updateSnapshot(entry, {
            fullScanSettled: true,
            fullScanVersion: entry.snapshot.fullScanVersion + 1,
            scanThrew: true,
          })
        }
      })()
      if (entry.refreshTimer === null) {
        entry.refreshTimer = setInterval(() => {
          if (!storeControl.isDisposed() && entry.fullSubs > 0) runScan(entry)
        }, FULL_REFRESH_MS)
      }
      return
    }

    if (entry.refreshTimer !== null) {
      clearInterval(entry.refreshTimer)
      entry.refreshTimer = null
    }
    void (async () => {
      try {
        const outcome = await scanReceiptAndQuestion(source, slug, controller.signal)
        if (storeControl.isDisposed() || control.isDisposed() || controller.signal.aborted || outcome.kind === 'aborted') return
        const prev = entry.snapshot.receipt
        if (
          prev.questionText !== outcome.receipt.questionText
          || prev.diskDelivered !== outcome.receipt.diskDelivered
          || prev.diskDeliveredVersion !== outcome.receipt.diskDeliveredVersion
        ) {
          updateSnapshot(entry, { receipt: outcome.receipt })
        }
      } catch (cause) {
        if (storeControl.isDisposed() || control.isDisposed() || controller.signal.aborted) return
        reportClientSoftError('run-session-store.receiptScan', cause)
      }
    })()
  }

  const scheduleControlRescan = (entry: SessionEntry): void => {
    if (storeControl.isDisposed() || desiredScanMode(entry) === 'none') return
    if (entry.debounceTimer !== null) clearTimeout(entry.debounceTimer)
    entry.debounceTimer = setTimeout(() => {
      entry.debounceTimer = null
      if (!storeControl.isDisposed() && desiredScanMode(entry) !== 'none') runScan(entry)
    }, CONTROL_RESCAN_DEBOUNCE_MS)
  }

  const startFollow = (entry: SessionEntry): void => {
    if (storeControl.isDisposed()) return
    stopFollow(entry)
    const controller = new AbortController()
    const control = createDisposableFlag()
    entry.followAbort = controller
    entry.followControl = control
    const tracker = createControlWriteTracker()

    void (async () => {
      try {
        for await (const { frame, events } of followMonotonicEvents(entry.follow, entry.sessionId, controller.signal)) {
          if (storeControl.isDisposed() || control.isDisposed() || controller.signal.aborted) break
          const wasPending = entry.prevPending
          const cwd = entry.runSource?.(entry.sessionId).root
          const nextHitl = foldHitlPending(events)
          entry.prevPending = nextHitl.pending
          const nextTrustRaw = bindingTrust(events, cwd)
          const nextTrust = trustKey(nextTrustRaw) === trustKey(entry.snapshot.trust) ? entry.snapshot.trust : nextTrustRaw
          const trustChanged = nextTrust !== entry.snapshot.trust
          const nextSlug = nextTrust.kind === 'bound' ? nextTrust.slug : null
          const slugChanged = nextSlug !== entry.snapshot.slug
          const shouldRescanControl = frame.kind === 'history'
            ? (tracker.observeHistory(events), false)
            : tracker.observeEvent(frame.event)

          entry.retryAttempt = 0
          updateSnapshot(entry, {
            events,
            journalSeen: true,
            journalError: null,
            journalRetryExhausted: false,
            hitl: nextHitl,
            trust: nextTrust,
            slug: nextSlug,
            ...(slugChanged && nextSlug === null ? { receipt: EMPTY_RECEIPT, fullOutcome: null, fullScanSettled: false } : {}),
          })

          if (trustChanged || slugChanged) {
            runScan(entry)
          } else if (shouldRescanControl || (frame.kind === 'event' && wasPending !== nextHitl.pending)) {
            scheduleControlRescan(entry)
          } else if (frame.kind === 'event' && entry.receiptSubs > 0 && entry.fullSubs === 0) {
            const evType: unknown = isRecord(frame.event) ? frame.event['type'] : undefined
            if (evType === 'deliverables/presented' || evType === 'turn/start' || evType === 'turn/end' || evType === 'tool/result') {
              scheduleControlRescan(entry)
            }
          }
        }
      } catch (cause) {
        if (storeControl.isDisposed() || control.isDisposed() || controller.signal.aborted) return
        const message = errorDetailOf(cause).slice(0, 160)
        reportClientSoftError('run-session-store.follow', cause)
        const exhausted = entry.retryAttempt >= JOURNAL_MAX_RETRIES
        updateSnapshot(entry, {
          journalError: message,
          journalRetryExhausted: exhausted,
        })
        if (!exhausted) {
          entry.retryAttempt += 1
          entry.retryTimer = setTimeout(() => {
            entry.retryTimer = null
            if (!storeControl.isDisposed() && !control.isDisposed() && entry.journalSubs > 0) startFollow(entry)
          }, JOURNAL_RETRY_DELAY_MS)
        }
      }
    })()
  }

  const ensureEntry = (sessionId: SessionId, follow: RunSessionFollow, runSource?: (sessionId: SessionId) => RunSource): SessionEntry => {
    const existing = entries.get(sessionId)
    if (existing !== undefined) {
      if (runSource !== undefined && existing.runSource === undefined) existing.runSource = runSource
      return existing
    }
    const created: SessionEntry = {
      sessionId,
      follow,
      runSource,
      snapshot: EMPTY_RUN_SESSION_SNAPSHOT,
      listeners: new Set(),
      journalSubs: 0,
      receiptSubs: 0,
      fullSubs: 0,
      followAbort: null,
      followControl: null,
      scanAbort: null,
      scanControl: null,
      debounceTimer: null,
      retryTimer: null,
      refreshTimer: null,
      retryAttempt: 0,
      prevPending: false,
      scannedSlug: null,
      scannedSourceRef: runSource,
      lastScanMode: 'none',
    }
    entries.set(sessionId, created)
    return created
  }

  const recomputeTrustFromSource = (entry: SessionEntry): boolean => {
    if (!entry.snapshot.journalSeen) return false
    const cwd = entry.runSource?.(entry.sessionId).root
    const nextTrustRaw = bindingTrust(entry.snapshot.events, cwd)
    const nextTrust = trustKey(nextTrustRaw) === trustKey(entry.snapshot.trust) ? entry.snapshot.trust : nextTrustRaw
    const trustChanged = nextTrust !== entry.snapshot.trust
    const nextSlug = nextTrust.kind === 'bound' ? nextTrust.slug : null
    const slugChanged = nextSlug !== entry.snapshot.slug
    if (!trustChanged && !slugChanged) return false
    updateSnapshot(entry, {
      trust: nextTrust,
      slug: nextSlug,
      ...(slugChanged && nextSlug === null ? { receipt: EMPTY_RECEIPT, fullOutcome: null, fullScanSettled: false } : {}),
    })
    return true
  }

  const syncEntryScan = (entry: SessionEntry): void => {
    recomputeTrustFromSource(entry)
    const nextMode = desiredScanMode(entry)
    if (nextMode === 'none') {
      stopScan(entry)
      entry.lastScanMode = 'none'
      return
    }
    if (
      entry.lastScanMode !== nextMode
      || entry.scannedSlug !== entry.snapshot.slug
      || entry.scannedSourceRef !== entry.runSource
    ) {
      runScan(entry)
    }
  }

  return {
    getSnapshot(sessionId: SessionId | undefined): RunSessionSnapshot {
      if (sessionId === undefined) return EMPTY_RUN_SESSION_SNAPSHOT
      return entries.get(sessionId)?.snapshot ?? EMPTY_RUN_SESSION_SNAPSHOT
    },
    subscribe(options: RunSessionSubscribeOptions): () => void {
      if (storeControl.isDisposed()) return () => {}
      const entry = ensureEntry(options.sessionId, options.follow, options.runSource)
      entry.listeners.add(options.onListener)
      entry.journalSubs += 1
      if (options.scan === 'receipt') entry.receiptSubs += 1
      else if (options.scan === 'full') entry.fullSubs += 1
      if (options.runSource !== undefined && entry.runSource !== options.runSource) {
        entry.runSource = options.runSource
      }
      if (entry.followControl === null && entry.retryTimer === null) {
        startFollow(entry)
      }
      syncEntryScan(entry)
      let unsubscribed = false
      return () => {
        if (unsubscribed) return
        unsubscribed = true
        entry.listeners.delete(options.onListener)
        entry.journalSubs = Math.max(0, entry.journalSubs - 1)
        if (options.scan === 'receipt') entry.receiptSubs = Math.max(0, entry.receiptSubs - 1)
        else if (options.scan === 'full') entry.fullSubs = Math.max(0, entry.fullSubs - 1)
        if (entry.journalSubs === 0) {
          stopFollow(entry)
          stopScan(entry)
          clearTimers(entry)
          entries.delete(options.sessionId)
        } else {
          syncEntryScan(entry)
        }
      }
    },
    updateRunSource(sessionId: SessionId, runSource: ((sessionId: SessionId) => RunSource) | undefined): void {
      const entry = entries.get(sessionId)
      if (entry === undefined) return
      if (runSource === undefined && (entry.fullSubs > 0 || entry.receiptSubs > 0)) return
      if (entry.runSource === runSource) return
      entry.runSource = runSource
      const trustChanged = recomputeTrustFromSource(entry)
      if (desiredScanMode(entry) !== 'none' && (trustChanged || entry.scannedSourceRef !== runSource)) runScan(entry)
    },
    rescan(sessionId: SessionId): void {
      const entry = entries.get(sessionId)
      if (entry === undefined || desiredScanMode(entry) === 'none') return
      runScan(entry)
    },
    retryJournal(sessionId: SessionId): void {
      const entry = entries.get(sessionId)
      if (entry === undefined || entry.journalSubs === 0) return
      entry.retryAttempt = 0
      startFollow(entry)
    },
    dispose(): void {
      storeControl.dispose()
      for (const entry of entries.values()) {
        stopFollow(entry)
        stopScan(entry)
        clearTimers(entry)
        entry.listeners.clear()
      }
      entries.clear()
    },
  }
}

const fallbackStoresByFollow = new WeakMap<object, RunSessionStore>()

function fallbackStoreFor(follow: RunSessionFollow): RunSessionStore {
  const existing = fallbackStoresByFollow.get(follow)
  if (existing !== undefined) return existing
  const created = createRunSessionStore()
  fallbackStoresByFollow.set(follow, created)
  return created
}

/** 获取注入或按 `follow` 去重的 `RunSessionStore`（供无注入单测的 `retry`/`rescan` 动作同源调用）。 */
export function resolveRunSessionStore(
  injectedStore: RunSessionStore | undefined,
  follow: RunSessionFollow,
): RunSessionStore {
  return injectedStore ?? fallbackStoreFor(follow)
}

/** 订阅共享 Lead 会话状态的 React Hook（未注入 `store` 时按 `follow` 引用自动去重）。 */
export function useRunSession(options: {
  readonly store?: RunSessionStore | undefined
  readonly sessionId: SessionId | undefined
  readonly follow: RunSessionFollow
  readonly scan: RunSessionScanMode
  readonly runSource?: ((sessionId: SessionId) => RunSource) | undefined
}): RunSessionSnapshot {
  const { store: injectedStore, sessionId, follow, scan, runSource } = options
  const store = useMemo(() => resolveRunSessionStore(injectedStore, follow), [injectedStore, follow])
  const runSourceRef = useRef(runSource)
  runSourceRef.current = runSource

  const subscribe = useMemo(
    () => (onStoreChange: () => void): (() => void) => {
      if (sessionId === undefined) return () => {}
      return store.subscribe({
        sessionId,
        follow,
        scan,
        runSource: runSourceRef.current,
        onListener: onStoreChange,
      })
    },
    [store, sessionId, follow, scan],
  )
  const getSnapshot = useMemo(
    () => (): RunSessionSnapshot => store.getSnapshot(sessionId),
    [store, sessionId],
  )

  useEffect(() => {
    if (sessionId === undefined || scan === 'none') return
    store.updateRunSource(sessionId, runSource)
  }, [store, sessionId, scan, runSource])

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
