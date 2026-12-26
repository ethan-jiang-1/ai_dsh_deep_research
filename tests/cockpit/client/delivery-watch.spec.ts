// delivery-watch.spec.ts — 交付监听：live present → 打开终稿（R4 升级为 structured AbortController + structuredClone 流控）。
import { test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { watchDelivery } from '../../../packages/deep-research-pack/src/client/contract/delivery-watch.ts'
import type { Follow } from '../../../packages/deep-research-pack/src/client/contract/session-follow.ts'
import type { JournalFrame } from '../../../packages/deep-research-pack/src/client/contract/status-types.ts'

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

const event = (path: string) => structuredClone({ type: 'deliverables/presented', data: { turn: 1, callId: 'c1', files: [{ path }] } })

function harness({ sessionId = SessionId('s1'), frames = [], focus = null }: { sessionId?: SessionId; frames?: readonly JournalFrame[]; focus?: Element | null } = {}) {
  const opened: Array<readonly [SessionId, string]> = []
  const listeners = new Set<() => void>()
  const ac = new AbortController()
  let current: SessionId | undefined = sessionId
  const mounted = {
    getSnapshot: (): SessionId | undefined => current,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
  }
  const follow: Follow = async function* () {
    for (const frame of frames) {
      if (ac.signal.aborted) return
      yield structuredClone(frame)
    }
  }
  const dispose = watchDelivery({
    follow,
    openFinal: (id, path) => { opened.push([id, path]) },
    mounted,
    activeElement: () => focus,
    onError: () => {},
  })
  return {
    opened,
    dispose: () => { ac.abort(); dispose() },
    setSession: (id: SessionId | undefined) => { current = id; for (const fn of listeners) fn() },
  }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 10))

test('present 指向终稿 → 打开一次；同 callId 不重复；切换会话重订且不串台', async () => {
  const h = harness({ frames: [{ kind: 'event', event: event('drt_x/final/v1.md') }] })
  await flush()
  assert.deepEqual(h.opened, [[SessionId('s1'), 'drt_x/final/v1.md']])
  h.setSession(SessionId('s2'))
  await flush()
  assert.deepEqual(h.opened, [[SessionId('s1'), 'drt_x/final/v1.md'], [SessionId('s2'), 'drt_x/final/v1.md']])
  h.dispose()
})

test('非 present 帧 / 历史帧不触发；焦点在真草稿里不打断', async () => {
  const h = harness({ frames: [
    { kind: 'history', events: [event('drt_x/final/v1.md')] },
    { kind: 'event', event: { type: 'turn/end', data: {} } },
  ] })
  await flush()
  assert.deepEqual(h.opened, [])
  h.dispose()

  const draft = stubAs<HTMLTextAreaElement>({ tagName: 'TEXTAREA', value: '正在写', isContentEditable: false })
  const blocked = harness({ frames: [{ kind: 'event', event: event('drt_x/final/v1.md') }], focus: draft })
  await flush()
  assert.deepEqual(blocked.opened, [], '有草稿时不自动打开')
  blocked.dispose()
})

// 负例留证 2026-12-14：2026-12-14 复盘——流结束后 followed 永不复位，同会话再 sync 不重订。
// 红配方：删掉 watchDelivery 消费协程的 finally 复位 → followCount 保持 1、第二次交付不打开。
// 负例留证 2026-12-21：BUG-909——follow clean end 后不重订 → 本用例 followCount 停在 1 / 无 v2 打开。
test('BUG-909 clean end 后自动退避重订（不靠 mounted 通知）；报错后 sync 仍可重订', async () => {
  const opened: Array<readonly [string, string]> = []
  const listeners = new Set<() => void>()
  const current: string | undefined = 's1'
  let followCount = 0
  let failNext = false
  const follow: Follow = async function* () {
    followCount += 1
    const n = followCount
    if (failNext) {
      failNext = false
      throw new Error('stream drop')
    }
    yield {
      kind: 'event',
      event: { type: 'deliverables/presented', data: { turn: 1, callId: `p${String(n)}`, files: [{ path: `drt_x/final/v${String(n)}.md` }] } },
    }
    // 正常结束
  }
  const mounted = {
    getSnapshot: () => current as never,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
  }
  const dispose = watchDelivery({
    follow,
    openFinal: (sid, path) => { opened.push([sid, path]) },
    mounted,
    activeElement: () => null,
    onError: () => {},
  })
  vi.useFakeTimers()
  try {
    await vi.advanceTimersByTimeAsync(10)
    assert.equal(followCount, 1)
    // BUG-909：clean end 不再静默停更 —— 1s 后自动重订，无需 mounted 通知。
    await vi.advanceTimersByTimeAsync(1_100)
    assert.equal(followCount, 2, 'clean end 后必须自动重订')
    assert.deepEqual(opened.map(([, p]) => p), ['drt_x/final/v1.md', 'drt_x/final/v2.md'])
    // 下一次自动重订（2s 后）抛错 → finally 复位 followed → mounted 通知可立即重订。
    failNext = true
    await vi.advanceTimersByTimeAsync(2_100)
    for (const fn of listeners) fn()
    await vi.advanceTimersByTimeAsync(10)
    assert.equal(followCount, 4, '流报错后同会话 sync 也必须重订')
  } finally {
    vi.useRealTimers()
    dispose()
  }
})
