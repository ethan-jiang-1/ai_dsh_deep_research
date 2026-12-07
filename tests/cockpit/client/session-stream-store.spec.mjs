// session-stream-store.spec.mjs — 按 sessionId 共享 follow 流的引用计数合流回归。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSessionStreamStore } from '../../../packages/deep-research-pack/src/client/contract/session-stream-store.ts'

test('session-stream-store：同 sessionId 双订阅只开 1 条上游流，后加入者即时回放快照，全退订才 abort', async () => {
  let opens = 0
  let aborts = 0
  let pushEvent = null

  const rawFollow = (target, signal) => {
    opens += 1
    signal.addEventListener('abort', () => { aborts += 1 }, { once: true })
    return {
      async *[Symbol.asyncIterator]() {
        yield { kind: 'history', events: [{ type: 'turn/start', seq: 1 }] }
        while (!signal.aborted) {
          const ev = await new Promise((resolve) => {
            pushEvent = resolve
            signal.addEventListener('abort', () => resolve(null), { once: true })
          })
          if (ev === null) break
          yield ev
        }
      },
    }
  }

  const store = createSessionStreamStore(rawFollow)
  const c1 = new AbortController()
  const c2 = new AbortController()
  const it1 = store.follow('s1', c1.signal)[Symbol.asyncIterator]()
  const first = await it1.next()
  assert.equal(first.done, false)
  assert.equal(first.value.kind, 'history')
  assert.equal(opens, 1, '首次订阅开启 1 条上游流')

  const it2 = store.follow('s1', c2.signal)[Symbol.asyncIterator]()
  const replay = await it2.next()
  assert.equal(replay.value.kind, 'history')
  assert.equal(opens, 1, '同 sessionId 第二订阅不新开上游流')
  assert.equal(store.activeCount(), 1)

  const livePromise = Promise.all([it1.next(), it2.next()])
  pushEvent({ kind: 'event', event: { type: 'user/message', seq: 2 } })
  const [r1, r2] = await livePromise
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
  const store = createSessionStreamStore(() => ({
    async *[Symbol.asyncIterator]() {
      yield { kind: 'event', event: { type: 'turn/start', seq: 1 } }
      await Promise.resolve()
      throw new Error('stream drop')
    },
  }))
  const c1 = new AbortController()
  const it1 = store.follow('s-err', c1.signal)[Symbol.asyncIterator]()
  const first = await it1.next()
  assert.equal(first.done, false)

  // 后加入订阅者在仅看到 event 帧（无 history 帧）时也能回放已缓冲事件
  const c2 = new AbortController()
  const it2 = store.follow('s-err', c2.signal)[Symbol.asyncIterator]()
  const late = await it2.next()
  assert.equal(late.value?.kind, 'history')
  assert.equal(late.value?.events.length, 1)

  // 让上游再推一条新帧并立即抛错：it1 须先读到已缓冲帧，再在下一次 next 抛出 error
  await assert.rejects(() => it1.next(), /stream drop/)
  await assert.rejects(() => it2.next(), /stream drop/)
  store.dispose()
})

// 负例留证 2026-12-07：BUG-703——瞬态 WS 断连抛 RemoteStreamCarrierError 时 SessionStreamStore 未等待 connection/reset 静默重连，永久杀死主会话与 subagent 流；红配方：去掉 isRemoteStreamCarrierError 恢复循环 → BUG-703 用例红。
test('BUG-703 session-stream-store：RemoteStreamCarrierError 断连等待 connection/reset 后静默重连主会话与 subagent 流，非载体终态错仍 fail-loud', async () => {
  let opens = 0
  let failFirstCarrier = () => {}
  /** @type {Set<() => void>} */
  const resetListeners = new Set()

  const carrierErr = Object.assign(new Error('api gateway: Remote stream WebSocket closed'), {
    name: 'RemoteStreamCarrierError',
  })

  /** @type {any} */
  const rawFollow = (_target, signal) => {
    opens += 1
    const attempt = opens
    return {
      async *[Symbol.asyncIterator]() {
        if (attempt === 1) {
          yield { kind: 'history', events: [{ type: 'turn/start', seq: 1 }] }
          await new Promise((resolve) => {
            failFirstCarrier = () => resolve(undefined)
            signal.addEventListener('abort', () => resolve(undefined), { once: true })
          })
          if (signal.aborted) return
          throw carrierErr
        }
        yield { kind: 'history', events: [{ type: 'turn/start', seq: 1 }, { type: 'turn/end', seq: 2 }] }
        yield { kind: 'event', event: { type: 'user/message', seq: 3 } }
      },
    }
  }

  const store = createSessionStreamStore(rawFollow, {
    subscribeConnectionReset: (listener) => {
      resetListeners.add(listener)
      return () => { resetListeners.delete(listener) }
    },
  })
  const c1 = new AbortController()
  const it1 = store.follow(/** @type {any} */ ('s-recover'), c1.signal)[Symbol.asyncIterator]()

  const first = await it1.next()
  assert.equal(first.done, false)
  assert.equal(first.value.kind, 'history')
  assert.equal(opens, 1)

  // 触发瞬态物理载体丢失，订阅方开始等待下一帧时不得抛错
  const nextPromise = it1.next()
  failFirstCarrier()
  await Promise.resolve()
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(opens, 1, '等待 connection/reset 期间不盲目重连')

  // 网关发出 connection/reset 后无缝恢复并收到新代次 history + 后续实时事件
  for (const listener of [...resetListeners]) listener()
  const recovered = await nextPromise
  assert.equal(recovered.done, false)
  assert.equal(recovered.value.kind, 'history')
  assert.equal(recovered.value.events.length, 2)
  assert.equal(opens, 2)

  const live = await it1.next()
  assert.equal(live.done, false)
  assert.equal(live.value.kind, 'event')
  assert.equal(/** @type {any} */ (live.value.event).seq, 3)

  // subagent 目标同样受 RemoteStreamCarrierError 恢复保护
  let subOpens = 0
  /** @type {any} */
  const rawSubFollow = (target) => {
    subOpens += 1
    const attempt = subOpens
    return {
      async *[Symbol.asyncIterator]() {
        if (attempt === 1) throw carrierErr
        yield { kind: 'history', events: [{ type: 'subagent/ok', target }] }
      },
    }
  }
  const subStore = createSessionStreamStore(rawSubFollow, { retryDelayMs: 5 })
  const subCtrl = new AbortController()
  const subIt = subStore.follow(/** @type {any} */ ({ parentSessionId: 'p1', subagentId: 'sub1' }), subCtrl.signal)[Symbol.asyncIterator]()
  const subFrame = await subIt.next()
  assert.equal(subFrame.done, false)
  assert.equal(subFrame.value.kind, 'history')
  assert.equal(subOpens, 2)
  subCtrl.abort()
  subStore.dispose()

  c1.abort()
  store.dispose()
  assert.equal(resetListeners.size, 0, 'dispose 必须退订 connection/reset')
})
