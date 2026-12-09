/**
 * final-availability-store.ts —— 「终稿可用性」这一条客户端事实的唯一持有者（唯一探测点 + 唯一快照）。
 *
 * 为什么要一个 store（BUG-772 的类修）：终稿可用性是**跨面板的同一个事实**，此前每个面各自
 * 读事件或各自读回执（`ResearchHeaderPill` 的绿点、`sidebar-partition` 的书架、状态页的交付焦点、
 * 终稿页签的失败态），谁都没验盘 → 三处一起撒谎。这里收口成：谁要用就问 store，store 只探一次。
 *
 * 纪律（与 DSH 客户端 store 同形，不新造机制）：
 *   · **纯订阅面**：`getSnapshot` 返回不可变快照（状态变更才换引用），`subscribe` 通知；
 *     组件一律 `useSyncExternalStore` 消费，不各自 setState 缓存第二份。
 *   · **探测幂等**：同一 `sessionId + deliveredPath` 同时只有一个在飞探测；TTL 内不重探。
 *   · **有界并发**：队列 + 并发上限（默认 3），书架 N 行不会同时打出 N 串 RPC。
 *   · **fail-soft 且不可逆**：探测结论三值由 `probeFinalAvailability` 给出，本层不把异常改写成
 *     `missing`；`pending`（未探测/在飞）与 `unknown`（没读到答案）严格分开。更关键的一条：
 *     **已落定的结论不会被一次 `unknown` 翻回去**——「读到过答案」之后又「没读到答案」，只能说明
 *     通道抖了，不能把刚判定的「终稿缺失」重新点亮成可读（否则一次抖动 = 一次假绿回归）。
 *   · **有界的单条探测**：单条探测带超时（默认 10s），挂死的 RPC 也只会落成 `unknown` 并归还并发槽。
 *   · **可撤回**：`dispose()` abort 全部在飞探测并清空事实（`scoped.effect` 的 HMR 契约）。
 */
import { useCallback, useSyncExternalStore } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  finalAvailabilityKeyOf,
  probeFinalAvailability,
  type FinalAvailabilityProbe,
  type RunSourceProvider,
} from '../../lib/run/final-availability.ts'

/** 不可变事实快照：键 = `sessionId\0deliveredPath`，值 = 三值探测态（不含 `pending` 之外的过渡）。 */
export type FinalAvailabilityFacts = Readonly<Record<string, FinalAvailabilityProbe | undefined>>

/** 一条待探测事实的坐标。 */
export interface FinalAvailabilityTarget {
  readonly sessionId: SessionId
  readonly deliveredPath: string
}

/** 消费面拿到的那一条事实（缺省 = 还没探测，保持现状）。 */
export function finalAvailabilityOf(
  facts: FinalAvailabilityFacts,
  sessionId: SessionId | string,
  deliveredPath: string | null | undefined,
): FinalAvailabilityProbe {
  if (typeof deliveredPath !== 'string' || deliveredPath === '') return 'pending'
  return facts[finalAvailabilityKeyOf(sessionId, deliveredPath)] ?? 'pending'
}

export interface FinalAvailabilityStore {
  /** 当前快照（不可变；状态变更才换引用）。 */
  getSnapshot(): FinalAvailabilityFacts
  subscribe(listener: () => void): () => void
  /** 保证有条事实可用（幂等：在飞去重 + TTL 内不重探）。 */
  ensure(target: FinalAvailabilityTarget): void
  /** 强制重探（状态页/终稿页的「重新检查」）：在飞时不重复排队。 */
  refresh(target: FinalAvailabilityTarget): void
  /** 单条读值（未探测 = `pending`）。 */
  peek(target: FinalAvailabilityTarget): FinalAvailabilityProbe
  /** abort 在飞探测、丢弃事实、解除订阅（dispose/HMR）。 */
  dispose(): void
}

export interface FinalAvailabilityStoreOptions {
  /** 会话 → 读面（浏览器 = `browserRunSource(remote.workspaceFiles, sessionId)`）。 */
  readonly runSource: RunSourceProvider
  /** 事实保鲜期（毫秒）；缺省 60s——盘上删改不高频，且人工「重新检查」可即时刷新。 */
  readonly ttlMs?: number
  /** 并发上限；缺省 3（书架 N 行不得同时打出 N 串 RPC）。 */
  readonly maxConcurrent?: number
  /** 单条探测超时（毫秒）；缺省 10s——挂死的读面必须落成 `unknown` 并归还并发槽。 */
  readonly timeoutMs?: number
  /** 时钟（测试注入）。 */
  readonly now?: () => number
}

interface ProbeEntry {
  readonly state: FinalAvailabilityProbe
  /** 落定时刻（`pending` 恒为 0，不参与保鲜判定）。 */
  readonly at: number
}

const FROZEN_EMPTY: FinalAvailabilityFacts = Object.freeze({})
const NO_OP_DISPOSER = (): void => {}

/** 未注入 store 时的空事实源（slot 单测/降级路径：一切保持现状，不新增假绿也不误报缺失）。 */
export const EMPTY_FINAL_AVAILABILITY: FinalAvailabilityStore = {
  getSnapshot: () => FROZEN_EMPTY,
  subscribe: () => NO_OP_DISPOSER,
  ensure: () => {},
  refresh: () => {},
  peek: () => 'pending',
  dispose: () => {},
}

/** React 订阅：store 换快照即重渲染；未注入时返回空快照。 */
export function useFinalAvailability(facts: FinalAvailabilityStore | undefined): FinalAvailabilityFacts {
  const store = facts ?? EMPTY_FINAL_AVAILABILITY
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store])
  const getSnapshot = useCallback(() => store.getSnapshot(), [store])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/**
 * 建一个终稿可用性事实源。
 * @param options - 读面来源、保鲜期、并发上限与时钟。
 * @returns 事实源（`dispose` 后不再发布任何结果）。
 */
export function createFinalAvailabilityStore(options: FinalAvailabilityStoreOptions): FinalAvailabilityStore {
  const { runSource } = options
  const ttlMs = options.ttlMs ?? 60_000
  const maxConcurrent = Math.max(1, options.maxConcurrent ?? 3)
  const timeoutMs = Math.max(1, options.timeoutMs ?? 10_000)
  const now = options.now ?? (() => Date.now())

  const entries = new Map<string, ProbeEntry>()
  const probes = new Map<string, AbortController>()
  /** 已排队但尚未开跑的键：并发满时同一事实被反复 `ensure` 不得在队列里叠出多条探测。 */
  const queued = new Set<string>()
  const queue: FinalAvailabilityTarget[] = []
  const listeners = new Set<() => void>()
  let snapshot: FinalAvailabilityFacts = FROZEN_EMPTY
  // 对象持有生命周期旗标：闭包里读 `let` 会被流分析收敛成常量面（oxlint no-unnecessary-condition），
  // 而真正的处置时刻发生在 dispose() 的另一个调用栈——用属性读保持「随时可能被处置」的语义。
  const control = { disposed: false }

  const publish = (): void => {
    const next: Record<string, FinalAvailabilityProbe> = {}
    for (const [key, entry] of entries) next[key] = entry.state
    const previous = snapshot
    const keys = Object.keys(next)
    if (keys.length === Object.keys(previous).length) {
      let unchanged = true
      for (const key of keys) {
        if (previous[key] !== next[key]) { unchanged = false; break }
      }
      if (unchanged) return
    }
    snapshot = Object.freeze(next)
    for (const listener of [...listeners]) listener()
  }

  /**
   * 落定一条事实。**已落定的结论不被 `unknown` 覆盖**（只刷新保鲜时刻）：
   * 「读到过答案」之后又「没读到答案」是通道抖动，不是文件回来了——把 missing 翻回可读就是新的假绿。
   */
  const settle = (key: string, state: FinalAvailabilityProbe): void => {
    const previous = entries.get(key)?.state
    const next = state === 'unknown' && (previous === 'missing' || previous === 'available') ? previous : state
    entries.set(key, next === 'pending' ? { state: next, at: 0 } : { state: next, at: now() })
    publish()
  }

  const drain = (): void => {
    while (!control.disposed && probes.size < maxConcurrent && queue.length > 0) {
      const target = queue.shift()
      if (target === undefined) return
      queued.delete(finalAvailabilityKeyOf(target.sessionId, target.deliveredPath))
      start(target)
    }
  }

  const start = (target: FinalAvailabilityTarget): void => {
    const key = finalAvailabilityKeyOf(target.sessionId, target.deliveredPath)
    if (control.disposed || probes.has(key)) return
    const controller = new AbortController()
    probes.set(key, controller)
    queued.delete(key)
    if (!entries.has(key)) settle(key, 'pending')
    // 挂死的读面不许永久占住并发槽：超时 = 没读到答案（`unknown`），并立刻归还槽位。
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => { resolve('timeout') }, timeoutMs)
    })
    void (async () => {
      try {
        const source = runSource(target.sessionId)
        const raced = await Promise.race([
          probeFinalAvailability(source, target.deliveredPath, { signal: controller.signal }),
          timeout,
        ])
        if (raced === 'timeout') {
          // 超时 = 放弃这次读：显式 abort，别把一条已放弃的 RPC 留在通道上继续跑。
          controller.abort()
          if (!control.disposed) settle(key, 'unknown')
          return
        }
        if (controller.signal.aborted || control.disposed) return
        settle(key, raced.state)
      } catch {
        // 读面构造/探测本身抛错 = 没读到答案（fail-soft）：降级为 unknown，绝不改写 missing。
        if (!controller.signal.aborted && !control.disposed) settle(key, 'unknown')
      } finally {
        if (timer !== undefined) clearTimeout(timer)
        probes.delete(key)
        if (!control.disposed) drain()
      }
    })()
  }

  const fresh = (entry: ProbeEntry | undefined): boolean =>
    entry !== undefined && entry.state !== 'pending' && now() - entry.at < ttlMs

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (control.disposed) return NO_OP_DISPOSER
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    ensure(target) {
      if (control.disposed) return
      const key = finalAvailabilityKeyOf(target.sessionId, target.deliveredPath)
      if (probes.has(key) || queued.has(key) || fresh(entries.get(key))) return
      queued.add(key)
      queue.push(target)
      drain()
    },
    refresh(target) {
      if (control.disposed) return
      const key = finalAvailabilityKeyOf(target.sessionId, target.deliveredPath)
      if (probes.has(key) || queued.has(key)) return
      queued.add(key)
      queue.push(target)
      drain()
    },
    peek(target) {
      return entries.get(finalAvailabilityKeyOf(target.sessionId, target.deliveredPath))?.state ?? 'pending'
    },
    dispose() {
      control.disposed = true
      for (const controller of probes.values()) controller.abort()
      probes.clear()
      queued.clear()
      queue.length = 0
      entries.clear()
      snapshot = FROZEN_EMPTY
      listeners.clear()
    },
  }
}
