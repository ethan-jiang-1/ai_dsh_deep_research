// session-follow-pbt.spec.ts — journal 帧装配、一次性探测与 coach 订阅的 fast-check + abort 静默屏障（Issue 5 / A1）。
//
// 不变量：① createFollow 只把 snapshot→history、event→event，未知帧忽略且保序；
//        ② hasUserMessage 只看首帧 snapshot；③ watchCoach 在 abort 后（即使上游继续吐帧）零回调。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { createFollow, hasUserMessage, watchCoach } from '../../../packages/deep-research-pack/src/client/contract/session-follow.ts'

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
