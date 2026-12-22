// session-follow-pbt.spec.ts — journal 帧装配、一次性探测与 coach 订阅的 fast-check + abort 静默屏障（Issue 5 / A1）。
//
// 不变量：① createFollow 只把 snapshot→history、event→event，未知帧忽略且保序；
//        ② hasUserMessage 只看首帧 snapshot；③ watchCoach 在 abort 后（即使上游继续吐帧）零回调。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  createFollow,
  followMonotonicEvents,
  hasUserMessage,
  watchCoach,
  type Follow,
} from '../../../packages/deep-research-pack/src/client/contract/session-follow.ts'
import type { JournalFrame } from '../../../packages/deep-research-pack/src/client/contract/status-types.ts'

const SID = SessionId('session-follow-pbt')
const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

test('PBT: createFollow 任意 snapshot/event/未知帧序列保序映射，未知帧静默丢弃', async () => {
  const frameArb = fc.oneof(
    fc.record({ type: fc.constant('snapshot'), records: fc.array(fc.record({ event: fc.anything() }), { maxLength: 4 }) }),
    fc.record({ type: fc.constant('event'), event: fc.anything() }),
    fc.record({ type: fc.constant('unknown-frame') }),
  )
  await fc.assert(
    fc.asyncProperty(fc.array(frameArb, { maxLength: 6 }), async (frames) => {
      const remote = {
        session: {
          follow: async function* (_input: { readonly address: unknown }, signal: AbortSignal) {
            for (const frame of frames) {
              await Promise.resolve()
              if (signal.aborted) return
              yield frame
            }
          },
        },
      }
      const seen: unknown[] = []
      for await (const frame of createFollow(remote)(SID, new AbortController().signal)) seen.push(frame)
      const expected: unknown[] = []
      for (const frame of frames) {
        if (frame.type === 'snapshot') expected.push({ kind: 'history', events: (frame.records ?? []).map(record => record.event) })
        else if (frame.type === 'event') expected.push({ kind: 'event', event: frame.event })
      }
      assert.deepEqual(seen, expected)
    }),
    { numRuns: 25 },
  )
})

test('PBT: hasUserMessage 仅看首个 snapshot 是否含 user/message', async () => {
  await fc.assert(
    fc.asyncProperty(fc.record({ hasUser: fc.boolean(), extra: fc.boolean() }), async ({ hasUser, extra }) => {
      let pulledAfterFirst = false
      const remote = {
        session: {
          follow: async function* (_input: { readonly address: unknown }, signal: AbortSignal) {
            yield {
              type: 'snapshot',
              records: [
                ...(hasUser ? [{ event: { type: 'user/message' } }] : [{ event: { type: 'assistant/message' } }]),
              ],
            }
            if (extra) {
              pulledAfterFirst = true
              yield { type: 'event', event: { type: 'user/message' } }
            }
            void signal
          },
        },
      }
      assert.equal(await hasUserMessage(createFollow(remote), SID), hasUser)
      assert.equal(pulledAfterFirst, false, 'hasUserMessage 拿到首帧后即返回，不继续拉取后续帧')
    }),
    { numRuns: 10 },
  )
})

test('abort 静默屏障：watchCoach 在 abort 后即使上游继续吐帧也零 onEvent', async () => {
  let releaseGate: (() => void) | undefined
  const gate = new Promise<void>((resolve) => { releaseGate = resolve })
  const events: string[] = []
  let readyCalls = 0
  const follow = async function* (_target: unknown, _signal: AbortSignal) {
    yield { kind: 'history' as const, events: [] }
    await gate
    yield { kind: 'event' as const, event: { type: 'turn/start', data: { turn: 1 } } }
  }
  const controller = new AbortController()
  const finished = watchCoach(
    follow as never, SID, controller.signal,
    (event: unknown) => { events.push(String(event)) },
    () => { readyCalls += 1 },
  )
  await sleep(5)
  controller.abort()
  releaseGate?.()
  await finished
  await sleep(5)
  assert.equal(readyCalls, 1, 'history 只触发一次 ready')
  assert.deepEqual(events, [], 'abort 后晚到 coach 事件不得触发 onEvent')
})

test('PBT: followMonotonicEvents 任意 history(hasMore)/event/clean-end/abort 交错满足单调保序、去重与耗尽契约', async () => {
  const stepArb = fc.oneof(
    fc.record({ kind: fc.constant('history' as const), hasMore: fc.boolean(), seqs: fc.array(fc.integer({ min: 0, max: 12 }), { maxLength: 4 }) }),
    fc.record({ kind: fc.constant('event' as const), seq: fc.integer({ min: 0, max: 12 }) }),
    fc.record({ kind: fc.constant('clean-end' as const) }),
    fc.record({ kind: fc.constant('abort' as const) }),
  )
  await fc.assert(
    fc.asyncProperty(
      fc.array(stepArb, { minLength: 1, maxLength: 10 }),
      fc.integer({ min: 0, max: 2 }),
      fc.constantFrom('throw' as const, 'stop' as const),
      async (steps, maxRetries, onExhausted) => {
        // 将 steps 切分为多轮 stream 尝试（clean-end 开启下一轮）
        const segments: Array<Array<{ frame?: JournalFrame; abort?: boolean }>> = [[]]
        for (const step of steps) {
          const cur = segments[segments.length - 1]
          if (cur === undefined) break
          if (step.kind === 'clean-end') {
            segments.push([])
          } else if (step.kind === 'abort') {
            cur.push({ abort: true })
          } else if (step.kind === 'history') {
            cur.push({
              frame: {
                kind: 'history',
                events: step.seqs.map(seq => ({ seq })),
                hasMore: step.hasMore,
              },
            })
          } else {
            cur.push({ frame: { kind: 'event', event: { seq: step.seq } } })
          }
        }
        const controller = new AbortController()
        let attempts = 0
        let expectedEvents: number[] = []
        let expectedCleanEnds = 0
        let expectedThrew = false
        let modelAborted = false
        const follow: Follow = async function* (_target, _signal) {
          const seg = segments[attempts] ?? []
          attempts += 1
          for (const item of seg) {
            if (item.abort) {
              controller.abort()
              yield { kind: 'event', event: { seq: 999 } }
              return
            }
            if (item.frame !== undefined) yield item.frame
          }
        }
        const actualObserved: number[][] = []
        const expectedObserved: number[][] = []
        const seenEventSeqs = new Set<number>()
        let totalCleanEnds = 0
        for (let segIdx = 0; ; segIdx += 1) {
          const seg = segments[segIdx] ?? []
          let segAborted = false
          let madeProgress = false
          for (const item of seg) {
            if (item.abort) {
              segAborted = true
              modelAborted = true
              break
            }
            const frame = item.frame
            if (frame === undefined) continue
            if (frame.kind === 'history') {
              const incoming = frame.events.map(ev => (ev as { seq: number }).seq)
              if (frame.hasMore !== true || expectedEvents.length === 0) {
                expectedEvents = [...incoming]
              } else {
                const seen = new Set(expectedEvents)
                const next = [...expectedEvents]
                for (const seq of incoming) {
                  if (!seen.has(seq)) { seen.add(seq); next.push(seq) }
                }
                // BUG-1048：hasMore 合并后按数值 seq 稳定升序排序。
                expectedEvents = next.sort((a, b) => a - b)
              }
            } else {
              const seq = (frame.event as { seq: number }).seq
              if (!seenEventSeqs.has(seq)) {
                seenEventSeqs.add(seq)
                madeProgress = true
              }
              expectedEvents = [...expectedEvents, seq]
            }
            expectedObserved.push([...expectedEvents])
          }
          if (segAborted) break
          // BUG-1049：本轮收到新 live event 时归零连续无进展断流计数。
          if (madeProgress) expectedCleanEnds = 0
          expectedCleanEnds += 1
          totalCleanEnds += 1
          if (expectedCleanEnds > maxRetries) {
            expectedThrew = onExhausted === 'throw'
            break
          }
        }
        let threw = false
        try {
          for await (const update of followMonotonicEvents(follow, SID, controller.signal, {
            maxRetries,
            retryDelayMs: 0,
            onExhausted,
          })) {
            actualObserved.push(update.events.map(ev => (ev as { seq: number }).seq))
          }
        } catch {
          threw = true
        }
        assert.equal(threw, expectedThrew, `exhaustion throw mismatch: onExhausted=${onExhausted} maxRetries=${maxRetries}`)
        assert.deepEqual(actualObserved, expectedObserved)
        assert.ok(attempts <= totalCleanEnds + 1)
        if (modelAborted) {
          assert.equal(threw, false, 'abort 后不得抛耗尽错')
          assert.ok(actualObserved.every(seqList => !seqList.includes(999)), 'abort 后晚到帧不得进入结果')
        }
      },
    ),
    { numRuns: 60 },
  )
})
