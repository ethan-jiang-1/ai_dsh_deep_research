// session-stream-store-terminal-matrix.spec.ts — 2026-12-20 classics 复盘 C4 的异步终态矩阵。
//
// 同一条 abort/return/dispose/throw 终态都要把订阅、abort 监听与 activeCount 回到基线；
// 负控 = 正常 frame 仍可读、正常结束仍可 drain 队列。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSessionStreamStore } from '../../../packages/deep-research-pack/src/client/contract/session-stream-store.ts'
import type { Follow } from '../../../packages/deep-research-pack/src/client/contract/session-follow.ts'
import type { JournalFrame } from '../../../packages/deep-research-pack/src/client/contract/status-types.ts'

interface SessionStreamStore {
  readonly follow: Follow
  readonly activeCount: () => number
  readonly dispose: () => void
}

function hangingFollow(): Follow {
  return () => (async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'history', events: [] }
    await new Promise(() => {})
  })()
}

function assertClean(store: SessionStreamStore, signal: AbortSignal): void {
  assert.equal(store.activeCount(), 0, '终态后 activeCount 必须归零')
  assert.equal(getEventListeners(signal, 'abort').length, 0, '终态后 abort listener 必须移除')
}

test('prevention terminal matrix：abort / return / dispose 三条退路都移除监听与订阅', async () => {
  // abort while next() is pending
  {
    const store = createSessionStreamStore(hangingFollow())
    const ac = new AbortController()
    const iter = store.follow(SessionId('matrix-abort'), ac.signal)[Symbol.asyncIterator]()
    assert.equal((await iter.next()).done, false)
    const pending = iter.next()
    ac.abort()
    assert.equal((await pending).done, true)
    assertClean(store, ac.signal)
  }
  // iterator.return() while next() is pending
  {
    const store = createSessionStreamStore(hangingFollow())
    const ac = new AbortController()
    const iter = store.follow(SessionId('matrix-return'), ac.signal)[Symbol.asyncIterator]()
    assert.equal((await iter.next()).done, false)
    const pending = iter.next()
    await iter.return?.(undefined)
    assert.equal((await pending).done, true)
    assertClean(store, ac.signal)
  }
  // dispose with a live subscriber
  {
    const store = createSessionStreamStore(hangingFollow())
    const ac = new AbortController()
    const iter = store.follow(SessionId('matrix-dispose'), ac.signal)[Symbol.asyncIterator]()
    assert.equal((await iter.next()).done, false)
    store.dispose()
    assert.equal(store.activeCount(), 0)
    assert.equal(getEventListeners(ac.signal, 'abort').length, 0)
  }
})

test('prevention terminal matrix：upstream throw while waiting(下一帧) 不靠 for-await 自动 return 也归零', async () => {
  let release: (() => void) | undefined
  const gate = new Promise<void>((resolve) => { release = resolve })
  const raw: Follow = () => (async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'history', events: [] }
    await gate
    throw new Error('matrix stream down')
  })()
  const store = createSessionStreamStore(raw)
  const ac = new AbortController()
  const iter = store.follow(SessionId('matrix-throw'), ac.signal)[Symbol.asyncIterator]()
  assert.equal((await iter.next()).done, false)
  const pending = iter.next()
  await Promise.resolve()
  release?.()
  await assert.rejects(pending, /matrix stream down/)
  assertClean(store, ac.signal)
  store.dispose()
})

test('prevention terminal matrix：正常 frame 与正常结束仍是负控（不因清理过狠丢帧）', async () => {
  const store = createSessionStreamStore(() => (async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'event', event: { type: 'turn/start', seq: 1 } }
  })())
  const ac = new AbortController()
  const iter = store.follow(SessionId('matrix-normal'), ac.signal)[Symbol.asyncIterator]()
  const first = await iter.next()
  assert.equal(first.done, false)
  if (!first.done) assert.equal(first.value.kind, 'event')
  assert.equal((await iter.next()).done, true)
  assertClean(store, ac.signal)
  store.dispose()
})
