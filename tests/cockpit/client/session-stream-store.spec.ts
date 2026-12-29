// session-stream-store.spec.ts — 按 sessionId 共享 follow 流的引用计数合流回归。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { SUBAGENT_ORIGIN_KEY } from '../../../packages/deep-research-pack/src/client/contract/keys.ts'
import type { Follow } from '../../../packages/deep-research-pack/src/client/contract/session-follow.ts'
import { createSessionStreamStore } from '../../../packages/deep-research-pack/src/client/contract/session-stream-store.ts'
import type { FollowTarget, JournalFrame } from '../../../packages/deep-research-pack/src/client/contract/status-types.ts'

test('session-stream-store：同 sessionId 双订阅只开 1 条上游流，后加入者即时回放快照，全退订才 abort', async () => {
  let opens = 0
  let aborts = 0
  let pushEvent: (ev: JournalFrame | null) => void = () => {
    throw new Error('pushEvent not initialized')
  }

  const rawFollow: Follow = (_target, signal) => {
    opens += 1
    signal.addEventListener('abort', () => { aborts += 1 }, { once: true })
    return (async function* (): AsyncGenerator<JournalFrame> {
      yield { kind: 'history', events: [{ type: 'turn/start', seq: 1 }] }
      while (!signal.aborted) {
        const ev = await new Promise<JournalFrame | null>((resolve) => {
          pushEvent = resolve
          signal.addEventListener('abort', () =>{  resolve(null) }, { once: true })
        })
        if (ev === null) break
        yield ev
      }
    })()
  }

  const store = createSessionStreamStore(rawFollow)
  const c1 = new AbortController()
  const c2 = new AbortController()
  const it1 = store.follow(SessionId('s1'), c1.signal)[Symbol.asyncIterator]()
  const first = await it1.next()
  assert.equal(first.done, false)
  if (first.done) assert.fail('expected first frame')
  assert.equal(first.value.kind, 'history')
  assert.equal(opens, 1, '首次订阅开启 1 条上游流')

  const it2 = store.follow(SessionId('s1'), c2.signal)[Symbol.asyncIterator]()
  const replay = await it2.next()
  if (replay.done) assert.fail('expected replay frame')
  assert.equal(replay.value.kind, 'history')
  assert.equal(opens, 1, '同 sessionId 第二订阅不新开上游流')
  assert.equal(store.activeCount(), 1)

  const livePromise = Promise.all([it1.next(), it2.next()])
  pushEvent({ kind: 'event', event: { type: 'user/message', seq: 2 } })
  const [r1, r2] = await livePromise
  if (r1.done || r2.done) assert.fail('expected live frames')
  assert.equal(r1.value.kind, 'event')
  assert.equal(r2.value.kind, 'event')

  c1.abort()
  await Promise.resolve()
  assert.equal(aborts, 0, '还有 1 个订阅者在听，不能 abort 上游流')

  c2.abort()
  await Promise.resolve()
  assert.equal(aborts, 1, '最后一个订阅者退订后立刻 abort 上游流')
  assert.equal(store.activeCount(), 0)
  store.dispose()
})

test('EXP-036 session-stream-store：上游报错不丢已入队帧，且仅有 event 帧的后加入者也能收到快照', async () => {
  const store = createSessionStreamStore(() => (async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'event', event: { type: 'turn/start', seq: 1 } }
    await Promise.resolve()
    throw new Error('stream drop')
  })())
  const c1 = new AbortController()
  const it1 = store.follow(SessionId('s-err'), c1.signal)[Symbol.asyncIterator]()
  const first = await it1.next()
  assert.equal(first.done, false)

  // 后加入订阅者在仅看到 event 帧（无 history 帧）时也能回放已缓冲事件
  const c2 = new AbortController()
  const it2 = store.follow(SessionId('s-err'), c2.signal)[Symbol.asyncIterator]()
  const late = await it2.next()
  if (late.done) assert.fail('expected late frame')
  assert.equal(late.value.kind, 'history')
  if (late.value.kind !== 'history') assert.fail('expected history frame')
  assert.equal(late.value.events.length, 1)

  // 让上游再推一条新帧并立即抛错：it1 须先读到已缓冲帧，再在下一次 next 抛出 error
  await assert.rejects(() => it1.next(), /stream drop/)
  await assert.rejects(() => it2.next(), /stream drop/)
  store.dispose()
})

// 负例留证 2026-12-07：BUG-703——瞬态 WS 断连抛 RemoteStreamCarrierError 时 SessionStreamStore
// 未等待 connection/reset 静默重连，永久杀死主会话与 subagent 流；红配方：去掉 isRemoteStreamCarrierError 恢复循环 → BUG-703 用例红。
test('BUG-703 session-stream-store：RemoteStreamCarrierError 断连等待 connection/reset 后静默重连主会话与 subagent 流，非载体终态错仍 fail-loud', async () => {
  let opens = 0
  let failFirstCarrier = () => {}
  const resetListeners = new Set<() => void>()

  const carrierErr = Object.assign(new Error('api gateway: Remote stream WebSocket closed'), {
    name: 'RemoteStreamCarrierError',
  })

  const rawFollow: Follow = (_target, signal) => {
    opens += 1
    const attempt = opens
    return (async function* (): AsyncGenerator<JournalFrame> {
      if (attempt === 1) {
        yield { kind: 'history', events: [{ type: 'turn/start', seq: 1 }] }
        await new Promise<void>((resolve) => {
          failFirstCarrier = () =>{  resolve() }
          signal.addEventListener('abort', () =>{  resolve() }, { once: true })
        })
        if (signal.aborted) return
        throw carrierErr
      }
      yield { kind: 'history', events: [{ type: 'turn/start', seq: 1 }, { type: 'turn/end', seq: 2 }] }
      yield { kind: 'event', event: { type: 'user/message', seq: 3 } }
    })()
  }

  const store = createSessionStreamStore(rawFollow, {
    subscribeConnectionReset: (listener) => {
      resetListeners.add(listener)
      return () => { resetListeners.delete(listener) }
    },
  })
  const c1 = new AbortController()
  const it1 = store.follow(SessionId('s-recover'), c1.signal)[Symbol.asyncIterator]()

  const first = await it1.next()
  assert.equal(first.done, false)
  if (first.done) assert.fail('expected first frame')
  assert.equal(first.value.kind, 'history')
  assert.equal(opens, 1)

  // 触发瞬态物理载体丢失，订阅方开始等待下一帧时不得抛错
  const nextPromise = it1.next()
  failFirstCarrier()
  await Promise.resolve()
  await new Promise(r => setTimeout(r, 20))
  assert.equal(opens, 1, '等待 connection/reset 期间不盲目重连')

  // 网关发出 connection/reset 后无缝恢复并收到新代次 history + 后续实时事件
  for (const listener of [...resetListeners]) listener()
  const recovered = await nextPromise
  assert.equal(recovered.done, false)
  if (recovered.done) assert.fail('expected recovered frame')
  assert.equal(recovered.value.kind, 'history')
  if (recovered.value.kind !== 'history') assert.fail('expected history frame')
  assert.equal(recovered.value.events.length, 2)
  assert.equal(opens, 2)

  const live = await it1.next()
  assert.equal(live.done, false)
  if (live.done) assert.fail('expected live frame')
  assert.equal(live.value.kind, 'event')
  if (live.value.kind !== 'event') assert.fail('expected event frame')
  const liveEvent = live.value.event
  assert.ok(typeof liveEvent === 'object' && liveEvent !== null && 'seq' in liveEvent)
  assert.equal(liveEvent.seq, 3)

  // subagent 目标同样受 RemoteStreamCarrierError 恢复保护
  let subOpens = 0
  const rawSubFollow: Follow = (target) => {
    subOpens += 1
    const attempt = subOpens
    return (async function* (): AsyncGenerator<JournalFrame> {
      if (attempt === 1) throw carrierErr
      yield { kind: 'history', events: [{ type: 'subagent/ok', target }] }
    })()
  }
  const subStore = createSessionStreamStore(rawSubFollow, { retryDelayMs: 5 })
  const subCtrl = new AbortController()
  const subTarget: FollowTarget = {
    kind: SUBAGENT_ORIGIN_KEY,
    parentSessionId: SessionId('p1'),
    childSessionId: SessionId('sub1'),
    mode: 'unknown',
  }
  const subIt = subStore.follow(subTarget, subCtrl.signal)[Symbol.asyncIterator]()
  const subFrame = await subIt.next()
  assert.equal(subFrame.done, false)
  if (subFrame.done) assert.fail('expected subagent frame')
  assert.equal(subFrame.value.kind, 'history')
  assert.equal(subOpens, 2)
  subCtrl.abort()
  subStore.dispose()

  c1.abort()
  store.dispose()
  assert.equal(resetListeners.size, 0, 'dispose 必须退订 connection/reset')
})

// 负例留证 2026-12-13：BUG-798——next() 先吐 sub.queue 再查 abort/dispose，销毁后仍返回滞留帧；
// cleanup 不 removeEventListener，长寿命 AbortSignal 累积监听器。红配方：把队列判断放回终止检查之前
// 并删掉 removeEventListener → 下方 done/removed 断言红。
test('BUG-798：abort/dispose 后不再吐滞留帧；return 退订时移除 abort 监听', async () => {
  let release: (() => void) | undefined
  const store = createSessionStreamStore(async function* () {
    yield { kind: 'history', events: [{ type: 'turn/start', seq: 0 }] }
    yield { kind: 'event', event: { type: 'assistant/message', seq: 1 } }
    await new Promise<void>((resolve) => { release = resolve })
  })
  const ac = new AbortController()
  let added = 0
  let removed = 0
  const add = ac.signal.addEventListener.bind(ac.signal)
  const remove = ac.signal.removeEventListener.bind(ac.signal)
  Object.defineProperty(ac.signal, 'addEventListener', { value: (...args: Parameters<typeof add>) => { added += 1; add(...args) } })
  Object.defineProperty(ac.signal, 'removeEventListener', { value: (...args: Parameters<typeof remove>) => { removed += 1; remove(...args) } })
  const iter = store.follow(SessionId('s1'), ac.signal)[Symbol.asyncIterator]()
  await iter.next()
  await new Promise(resolve => setTimeout(resolve, 15))
  ac.abort()
  const afterAbort = await iter.next()
  assert.equal(afterAbort.done, true, 'abort 后即使队列有滞留帧也必须立即 done')
  await iter.return?.(undefined)
  assert.ok(removed >= added, 'return 退订必须移除 abort 监听')
  assert.ok(added >= 1)

  const ac2 = new AbortController()
  const iter2 = store.follow(SessionId('s2'), ac2.signal)[Symbol.asyncIterator]()
  await iter2.return?.(undefined)
  store.dispose()
  release?.()
})


// 负例留证 2026-12-14：2026-12-14 复盘——正常结束走 finishSub 清队列，已入队尾帧被丢弃；
// 红配方：恢复 finishSub 的 queue.length=0 / 不区分 normal end 与 abort。
test('正常结束：已入队未消费的尾帧必须读完再 done（与 abort/dispose 的丢帧语义区分）', async () => {
  const store = createSessionStreamStore(() => (async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'event', event: { type: 'turn/start', seq: 1 } }
    yield { kind: 'event', event: { type: 'deliverables/presented', seq: 2 } }
  })())
  const c = new AbortController()
  const it = store.follow(SessionId('s-end'), c.signal)[Symbol.asyncIterator]()
  await new Promise(resolve => setTimeout(resolve, 20)) // 让上游把两帧推入 queue 后正常结束
  const a = await it.next()
  const b = await it.next()
  const c2 = await it.next()
  assert.equal(a.done, false)
  assert.equal(b.done, false)
  assert.equal(c2.done, true)
  if (!a.done) assert.equal(a.value.kind, 'event')
  if (!b.done) assert.equal(b.value.kind, 'event')
  store.dispose()
})

test('pre-aborted 信号：follow() 即释放订阅，不留下永久 subscriber', async () => {
  let aborts = 0
  const store = createSessionStreamStore((_target, signal) => (async function* (): AsyncGenerator<JournalFrame> {
    signal.addEventListener('abort', () => { aborts += 1 }, { once: true })
    await new Promise(() => {})
  })())
  const ac = new AbortController()
  ac.abort()
  store.follow(SessionId('s-pre'), ac.signal)
  await Promise.resolve()
  assert.equal(store.activeCount(), 0, 'pre-aborted 订阅不得留在 store')
  assert.equal(aborts, 0, '订阅在启动上游前已释放——上游根本不应启动')
  store.dispose()
})

// 负例留证 2026-12-20：BUG-888——上游在等待中的 next() 上抛错时 failSub 只 reject 不 cleanup；
// for-await 遇 rejected next 不会自动 iterator.return，AbortSignal listener 与 SubscriberQueue 滞留。
test('BUG-888 错误路径：pending next 被 rejects 时也释放订阅与 abort 监听器', async () => {
  let release: (() => void) | undefined
  const gate = new Promise<void>((resolve) => { release = resolve })
  const rawFollow: Follow = () => (async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'history', events: [] }
    await gate
    throw new Error('stream down')
  })()
  const store = createSessionStreamStore(rawFollow)
  const ac = new AbortController()
  let added = 0
  let removed = 0
  const add = ac.signal.addEventListener.bind(ac.signal)
  const remove = ac.signal.removeEventListener.bind(ac.signal)
  Object.defineProperty(ac.signal, 'addEventListener', {
    value: (...args: Parameters<typeof add>) => { added += 1; add(...args) },
  })
  Object.defineProperty(ac.signal, 'removeEventListener', {
    value: (...args: Parameters<typeof remove>) => { removed += 1; remove(...args) },
  })
  const iter = store.follow(SessionId('s-888'), ac.signal)[Symbol.asyncIterator]()
  const history = await iter.next()
  assert.equal(history.done, false)
  const pending = iter.next()
  await Promise.resolve()
  release?.()
  await assert.rejects(pending, /stream down/)
  assert.ok(removed >= added, 'rejected next 后 abort 监听必须移除（不能靠 for-await 自动 return）')
  assert.equal(store.activeCount(), 0)
  store.dispose()
})

// 负例留证 2026-12-22：BUG-1050 — endSub 正常完结未调 cleanup()，for-await 在 done:true 时不会调 return()，
// 导致 abort 监听滞留在调用方 signal 上。
test('BUG-1050 正常完结路径：endSub 排空后释放订阅与 abort 监听器', async () => {
  let release: (() => void) | undefined
  const gate = new Promise<void>((resolve) => { release = resolve })
  const rawFollow: Follow = () => (async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'history', events: [{ seq: 1 }] }
    await gate
  })()
  const store = createSessionStreamStore(rawFollow)
  const ac = new AbortController()
  let added = 0
  let removed = 0
  const add = ac.signal.addEventListener.bind(ac.signal)
  const remove = ac.signal.removeEventListener.bind(ac.signal)
  Object.defineProperty(ac.signal, 'addEventListener', {
    value: (...args: Parameters<typeof add>) => { added += 1; add(...args) },
  })
  Object.defineProperty(ac.signal, 'removeEventListener', {
    value: (...args: Parameters<typeof remove>) => { removed += 1; remove(...args) },
  })
  const iter = store.follow(SessionId('s-1050'), ac.signal)[Symbol.asyncIterator]()
  const first = await iter.next()
  assert.equal(first.done, false)
  const pending = iter.next()
  await Promise.resolve()
  release?.()
  const end = await pending
  assert.equal(end.done, true)
  assert.ok(removed >= added, 'BUG-1050：正常完结 done:true 后 abort 监听必须移除')
  assert.equal(store.activeCount(), 0)
  store.dispose()
})
