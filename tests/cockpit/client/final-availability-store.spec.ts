// final-availability-store.spec.ts — 终稿可用性事实源的行为面（BUG-772 的「唯一探测点」纪律）。
//
// 验证面：
//   · 幂等探测：同一事实在飞去重、TTL 内不重探；`refresh` 可强制重探且不打回 pending；
//   · 有界并发：书架 N 行不会同时打出 N 串 RPC（并发上限真实生效）；
//   · fail-soft：探测抛错只降级为 unknown，绝不改写为 missing；
//   · 可撤回：dispose 后 abort 在飞探测、清空快照、不再发布结果。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, type ReactNode } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Entry, Outcome, Page, RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import {
  createFinalAvailabilityStore,
  finalAvailabilityOf,
  useFinalAvailability,
  type FinalAvailabilityStore,
} from '../../../packages/deep-research-pack/src/client/contract/final-availability-store.ts'
import { loadRtl } from '../client-dom-helpers.ts'

const DELIVERED = 'drt_demo/final/v1.md'
const SID = SessionId('s1')

interface Gate {
  readonly source: RunSource
  /** 放行一个被 gate 住的 list 调用。 */
  releaseOne(): void
  readonly stats: { calls: number; inFlight: number; maxInFlight: number }
  /** 读面收到的取消信号（超时 abort 的证据）。 */
  readonly signals: AbortSignal[]
}

/** 可 gate 的读面：list 返回 bundle 目录（openRun 一次命中根桶），stat 结果由 `versionOf` 决定。 */
function makeGate(versionOf: () => Outcome<string> = () => ({ ok: true, value: 'v-1' })): Gate {
  const stats = { calls: 0, inFlight: 0, maxInFlight: 0 }
  const signals: AbortSignal[] = []
  const waiters: (() => void)[] = []
  const gate = (): Promise<void> => new Promise<void>((resolve) => { waiters.push(resolve) })
  const source: RunSource = {
    async list(_dir: string, opts?: { readonly signal?: AbortSignal }): Promise<Outcome<readonly Entry[]>> {
      if (opts?.signal !== undefined) signals.push(opts.signal)
      stats.calls += 1
      stats.inFlight += 1
      stats.maxInFlight = Math.max(stats.maxInFlight, stats.inFlight)
      try {
        await gate()
        return { ok: true, value: [{ name: 'final', type: 'directory' }] }
      } finally {
        stats.inFlight -= 1
      }
    },
    async read(): Promise<Outcome<Page>> {
      return { ok: false, reason: 'missing' }
    },
    async version(): Promise<Outcome<string>> {
      return versionOf()
    },
  }
  return {
    source,
    releaseOne: () => { const next = waiters.shift(); if (next !== undefined) next() },
    stats,
    signals,
  }
}

const targetOf = (path = DELIVERED) => ({ sessionId: SID, deliveredPath: path })

/** 等一个宏任务轮次，让 store 的异步探测落到 finally/drain。 */
const settle = async (): Promise<void> => { await new Promise<void>((resolve) => { setTimeout(resolve, 0) }) }

test('在飞去重 + TTL：同一事实只探一次，过期后重探', async () => {
  let clock = 1_000
  const gate = makeGate()
  const store = createFinalAvailabilityStore({
    runSource: () => gate.source,
    ttlMs: 60_000,
    now: () => clock,
  })
  try {
    store.ensure(targetOf())
    store.ensure(targetOf())
    gate.releaseOne()
    await settle()
    assert.equal(gate.stats.calls, 1, '两次 ensure 只允许一次探测（在飞去重）')
    assert.equal(finalAvailabilityOf(store.getSnapshot(), SID, DELIVERED), 'available')

    store.ensure(targetOf())
    assert.equal(gate.stats.calls, 1, 'TTL 内不得重探')

    clock += 60_001
    store.ensure(targetOf())
    gate.releaseOne()
    await settle()
    assert.equal(gate.stats.calls, 2, 'TTL 过期后必须重探（盘上可能已被删改）')
  } finally {
    store.dispose()
  }
})

test('refresh：绕过 TTL 强制重探，但在飞期间不打回 pending（旧事实可见）', async () => {
  const gate = makeGate(() => ({ ok: false, reason: 'missing' }))
  const store = createFinalAvailabilityStore({ runSource: () => gate.source, ttlMs: 60_000 })
  try {
    store.ensure(targetOf())
    gate.releaseOne()
    await settle()
    assert.equal(finalAvailabilityOf(store.getSnapshot(), SID, DELIVERED), 'missing')

    store.refresh(targetOf())
    assert.equal(finalAvailabilityOf(store.getSnapshot(), SID, DELIVERED), 'missing', '重探不得把已有结论打回 pending')
    gate.releaseOne()
    await settle()
    assert.equal(gate.stats.calls, 2, 'refresh 必须真的再探一次')
  } finally {
    store.dispose()
  }
})

test('并发上限：4 条事实最多 2 条同时在飞', async () => {
  const gate = makeGate()
  const store = createFinalAvailabilityStore({ runSource: () => gate.source, maxConcurrent: 2 })
  try {
    store.ensure(targetOf('drt_a/final/v1.md'))
    store.ensure(targetOf('drt_b/final/v1.md'))
    store.ensure(targetOf('drt_c/final/v1.md'))
    store.ensure(targetOf('drt_d/final/v1.md'))
    assert.equal(gate.stats.inFlight, 2, '并发上限 = 2')
    gate.releaseOne()
    await settle()
    assert.equal(gate.stats.inFlight, 2, '放行一条后队列补位，仍不超过上限')
    assert.ok(gate.stats.maxInFlight <= 2, `实际峰值 ${gate.stats.maxInFlight} 超过上限`)
    for (let i = 0; i < 4; i += 1) { gate.releaseOne(); await settle() }
    assert.equal(gate.stats.calls, 4, '四条事实各探一次')
  } finally {
    store.dispose()
  }
})

test('队列去重：并发已满时同一事实被反复 ensure 只在队列里占一条（不叠出第二次 RPC）', async () => {
  const gate = makeGate()
  const store = createFinalAvailabilityStore({ runSource: () => gate.source, maxConcurrent: 1 })
  try {
    store.ensure(targetOf('drt_a/final/v1.md'))
    store.ensure(targetOf('drt_b/final/v1.md'))
    store.ensure(targetOf('drt_b/final/v1.md'))
    assert.equal(gate.stats.calls, 1, '并发满时只有 A 在飞')
    gate.releaseOne()
    await settle()
    gate.releaseOne()
    await settle()
    assert.equal(gate.stats.calls, 2, 'B 只探一次（排队去重）')
  } finally {
    store.dispose()
  }
})

test('超时：挂死的读面落成 unknown 并归还并发槽（下一事实继续被探）', async () => {
  const gate = makeGate()
  const store = createFinalAvailabilityStore({ runSource: () => gate.source, maxConcurrent: 1, timeoutMs: 20 })
  try {
    store.ensure(targetOf('drt_a/final/v1.md'))
    store.ensure(targetOf('drt_b/final/v1.md'))
    await new Promise<void>((resolve) => { setTimeout(resolve, 120) })
    assert.equal(finalAvailabilityOf(store.getSnapshot(), SID, 'drt_a/final/v1.md'), 'unknown', '超时 = 没读到答案')
    assert.equal(gate.signals[0]?.aborted, true, '超时必须 abort 在飞行探测（不把放弃的 RPC 留在通道上）')
    assert.equal(gate.stats.calls, 2, '槽位归还后 B 必须继续被探')
    assert.equal(finalAvailabilityOf(store.getSnapshot(), SID, 'drt_b/final/v1.md'), 'unknown')
  } finally {
    store.dispose()
  }
})

test('fail-soft 不可逆：已落定的 missing/available 不会被一次 unknown 抖动翻回可读', async () => {
  let clock = 1_000
  let mode: 'missing' | 'unreadable' | 'available' = 'missing'
  const gate = makeGate(() => (mode === 'available'
    ? { ok: true, value: 'v-1' }
    : mode === 'missing'
      ? { ok: false, reason: 'missing' }
      : { ok: false, reason: 'unreadable', detail: 'channel blip' }))
  const store = createFinalAvailabilityStore({ runSource: () => gate.source, ttlMs: 60_000, now: () => clock })
  try {
    store.ensure(targetOf())
    gate.releaseOne()
    await settle()
    assert.equal(finalAvailabilityOf(store.getSnapshot(), SID, DELIVERED), 'missing')

    clock += 60_001
    mode = 'unreadable'
    store.ensure(targetOf())
    gate.releaseOne()
    await settle()
    assert.equal(finalAvailabilityOf(store.getSnapshot(), SID, DELIVERED), 'missing',
      '通道抖动不得把「终稿缺失」翻回可读（否则一次抖动 = 一次假绿）')

    clock += 60_001
    mode = 'available'
    store.ensure(targetOf())
    gate.releaseOne()
    await settle()
    assert.equal(finalAvailabilityOf(store.getSnapshot(), SID, DELIVERED), 'available', '文件真的回来了要能恢复')
  } finally {
    store.dispose()
  }
})

test('fail-soft：stat 权限失败只降级 unknown，绝不冒名 missing', async () => {
  const gate = makeGate(() => ({ ok: false, reason: 'unreadable', detail: 'permission denied' }))
  const store = createFinalAvailabilityStore({ runSource: () => gate.source })
  try {
    store.ensure(targetOf())
    gate.releaseOne()
    await settle()
    assert.equal(finalAvailabilityOf(store.getSnapshot(), SID, DELIVERED), 'unknown')
  } finally {
    store.dispose()
  }
})

test('读面构造抛错：降级 unknown，不 crash 不冒名 missing', async () => {
  const store = createFinalAvailabilityStore({
    runSource: () => { throw new Error('source unavailable') },
  })
  try {
    store.ensure(targetOf())
    await settle()
    assert.equal(finalAvailabilityOf(store.getSnapshot(), SID, DELIVERED), 'unknown')
  } finally {
    store.dispose()
  }
})

test('useFinalAvailability：store 落定即通知订阅组件（多面同源消费同一条事实）', async () => {
  const rtl = await loadRtl()
  const gate = makeGate()
  const store = createFinalAvailabilityStore({ runSource: () => gate.source })
  function FactView(): ReactNode {
    const facts = useFinalAvailability(store)
    return createElement('span', { 'data-testid': 'fact' }, finalAvailabilityOf(facts, SID, DELIVERED))
  }
  const view = rtl.render(createElement(FactView))
  try {
    assert.equal(view.container.textContent, 'pending', '未探测 = pending（保持现状，不预判）')
    store.ensure(targetOf())
    gate.releaseOne()
    await rtl.waitFor(() => {
      if (view.container.textContent !== 'available') throw new Error(`wait available, got ${view.container.textContent ?? ''}`)
    })
  } finally {
    view.unmount()
    store.dispose()
    rtl.cleanup()
  }
})

test('dispose：abort 在飞探测、清空快照、退订后不再通知', async () => {
  const gate = makeGate()
  const store: FinalAvailabilityStore = createFinalAvailabilityStore({ runSource: () => gate.source })
  let notifications = 0
  const off = store.subscribe(() => { notifications += 1 })
  store.ensure(targetOf())
  const beforeDispose = notifications
  store.dispose()
  assert.deepEqual(store.getSnapshot(), {}, 'dispose 后不得留下任何事实')
  off()
  gate.releaseOne()
  await settle()
  assert.equal(notifications, beforeDispose, 'dispose 后不得再发布结果')
  assert.equal(store.peek(targetOf()), 'pending')
})
