// watch-method-mutations-pbt.spec.ts — live 方法库写事件 watch 的 fast-check 交错状态机 + dispose 静默屏障（Issue 5 / A1）。
//
// 不变量：① 只有「先 call 后成功 result」的方法库写工具触发一次 onMutated；
//        ② 错误结果/非方法库工具/无 call 的 result/重复 result 不触发；
//        ③ dispose() 之后晚到的事件不得再触发任何回调。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { watchMethodLibraryMutations } from '../../../packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts'
import { METHOD_LIBRARY_TOOL_KEYS } from '../../../packages/deep-research-pack/src/client/contract/keys.ts'

const SID = SessionId('watch-mutations-pbt')
const MUTATING_TOOL = METHOD_LIBRARY_TOOL_KEYS[0] ?? 'method_library_save'
const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

const callEvent = (callId: string, name: string): unknown => ({ type: 'tool/call', data: { callId, name } })
const resultEvent = (callId: string, error = false): unknown => ({
  type: 'tool/result',
  data: {
    message: {
      source: { callId },
      content: [{ type: 'text', text: error ? 'failed' : 'ok', ...(error ? { isError: true } : {}) }],
      ...(error ? { isError: true } : {}),
    },
  },
})
const mountedOf = (sessionId = SID): { getSnapshot: () => typeof SID; subscribe: (listener: () => void) => () => void } => ({
  getSnapshot: () => sessionId,
  subscribe: () => () => {},
})

test('PBT: 随机 call/result 序列只对成功且非重复的方法库写回执触发一次 onMutated', async () => {
  const steps = fc.array(fc.constantFrom('ok-mutation', 'error-mutation', 'non-mutation', 'orphan', 'duplicate-result'), { maxLength: 6 })
  await fc.assert(
    fc.asyncProperty(steps, async (sequence) => {
      const frames: unknown[] = []
      let expected = 0
      sequence.forEach((step, index) => {
        const id = `call-${index}`
        if (step === 'ok-mutation') {
          frames.push(callEvent(id, MUTATING_TOOL), resultEvent(id))
          expected += 1
        } else if (step === 'error-mutation') {
          frames.push(callEvent(id, MUTATING_TOOL), resultEvent(id, true))
        } else if (step === 'non-mutation') {
          frames.push(callEvent(id, 'write'), resultEvent(id))
        } else if (step === 'orphan') {
          frames.push(resultEvent(id))
        } else {
          frames.push(callEvent(id, MUTATING_TOOL), resultEvent(id), resultEvent(id))
          expected += 1
        }
      })
      let calls = 0
      const follow = async function* (_target: unknown, signal: AbortSignal) {
        yield { kind: 'history', events: [] }
        for (const event of frames) {
          if (signal.aborted) return
          yield { kind: 'event', event: structuredClone(event) }
          await Promise.resolve()
        }
      }
      const dispose = watchMethodLibraryMutations({
        follow: follow as never,
        mounted: mountedOf(),
        onMutated: () => { calls += 1 },
      })
      try {
        await sleep(10)
        assert.equal(calls, expected, `期望 ${expected} 次写回执通知，实得 ${calls}`)
      } finally {
        dispose()
      }
    }),
    { numRuns: 30 },
  )
})

test('dispose 静默屏障：abort 之后晚到的异步事件产生 0 次回调与 0 次状态污染', async () => {
  let releaseGate: (() => void) | undefined
  const gate = new Promise<void>((resolve) => { releaseGate = resolve })
  let calls = 0
  const follow = async function* (_target: unknown, signal: AbortSignal) {
    yield { kind: 'history', events: [] }
    if (signal.aborted) return
    await gate
    // 故意忽略 abort 继续吐晚到帧：消费者必须在 abort 屏障处停止回调。
    yield { kind: 'event', event: callEvent('late', MUTATING_TOOL) }
    yield { kind: 'event', event: resultEvent('late') }
  }
  const dispose = watchMethodLibraryMutations({
    follow: follow as never,
    mounted: mountedOf(),
    onMutated: () => { calls += 1 },
  })
  try {
    await sleep(5)
    dispose()
    releaseGate?.()
    await sleep(10)
    assert.equal(calls, 0, 'dispose 后晚到的方法库写回执必须零回调')
  } finally {
    dispose()
  }
})
