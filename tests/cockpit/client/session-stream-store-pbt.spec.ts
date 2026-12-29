// session-stream-store-pbt.spec.ts — 按 session 合流 Store 的 fast-check 随机事件序列与 dispose 静默屏障（Issue 5 / A1）。
//
// 不变量：① 单订阅者收到完整 history + 按序 event，不丢帧不重复；② 流结束后 activeCount 归零；
//        ③ dispose() 立即终止等待中的消费者，之后上游晚到帧不得污染订阅者或复活 activeCount。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSessionStreamStore } from '../../../packages/deep-research-pack/src/client/contract/session-stream-store.ts'
import type { Follow } from '../../../packages/deep-research-pack/src/client/contract/session-follow.ts'

const SESSION = SessionId('stream-store-pbt')
const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

test('PBT: 任意事件序列经 Store 后逐帧保序，流结束 activeCount 归零', async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(fc.integer({ min: 0, max: 100 }), { maxLength: 8 }), async (events) => {
      const raw: Follow = async function* (_target, signal) {
        yield { kind: 'history', events: ['h0', 'h1'] }
        for (const event of events) {
          await Promise.resolve()
          if (signal.aborted) return
          yield { kind: 'event', event }
        }
      }
      const store = createSessionStreamStore(raw, { retryDelayMs: 1, resetFallbackMs: 5 })
      const seen: unknown[] = []
      const controller = new AbortController()
      for await (const frame of store.follow(SESSION, controller.signal)) seen.push(frame)
      assert.deepEqual(seen, [
        { kind: 'history', events: ['h0', 'h1'] },
        ...events.map(event => ({ kind: 'event', event })),
      ])
      assert.equal(store.activeCount(), 0, '流正常结束后无残留共享流')
    }),
    { numRuns: 25 },
  )
})

test('dispose 静默屏障：等待中的订阅者立刻 done，上游晚到帧零传播', async () => {
  let releaseGate: (() => void) | undefined
  const gate = new Promise<void>((resolve) => { releaseGate = resolve })
  let upstreamYieldedLate = false
  const raw: Follow = async function* (_target, _signal) {
    yield { kind: 'history', events: ['initial'] }
    await gate
    // 故意在 abort 后继续产出：Store 的 closed/abort 屏障必须丢弃，不得复活 activeCount。
    upstreamYieldedLate = true
    yield { kind: 'event', event: 'late' }
  }
  const store = createSessionStreamStore(raw, { retryDelayMs: 1, resetFallbackMs: 5 })
  const controller = new AbortController()
  const iterator = store.follow(SESSION, controller.signal)[Symbol.asyncIterator]()
  const first = await iterator.next()
  assert.equal(first.done, false)
  assert.deepEqual(first.value, { kind: 'history', events: ['initial'] })
  const waiting = iterator.next()
  store.dispose()
  const done = await waiting
  assert.equal(done.done, true, 'dispose 必须立即唤醒等待者并结束')
  releaseGate?.()
  await sleep(5)
  assert.equal(upstreamYieldedLate, true, '反证：晚到帧确实到达过 Store 边界')
  assert.equal(store.activeCount(), 0, 'dispose 后不得残留 activeCount')
  const after = await iterator.next()
  assert.equal(after.done, true, 'dispose 后订阅者保持 done，不再吐出滞留帧')
})
