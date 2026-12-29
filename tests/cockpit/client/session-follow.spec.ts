// session-follow.spec.ts — journal 流装配的纯函数契约（2026-11-03 P4 拆分）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  createFollow,
  followMonotonicEvents,
  followWithCleanEndRetry,
  hasUserMessage,
  historyEventsAfter,
  watchCoach,
  type Follow,
  type FollowRemoteLike,
} from '../../../packages/deep-research-pack/src/client/contract/session-follow.ts'
import type { JournalFrame } from '../../../packages/deep-research-pack/src/client/contract/status-types.ts'

interface WireFrame {
  readonly type: string
  readonly records?: readonly { readonly event: unknown }[]
  readonly event?: unknown
  readonly hasMore?: boolean
  readonly cursor?: number
}

const signal = new AbortController().signal
const fakeRemote = (frames: readonly WireFrame[]): FollowRemoteLike => ({
  session: {
    async *follow() {
      for (const frame of frames) yield frame
    },
  },
})

test('createFollow：snapshot → history、event → event，未知帧忽略', async () => {
  const follow = createFollow(fakeRemote([
    { type: 'snapshot', records: [{ event: { type: 'user/message' } }, { event: { type: 'assistant/message' } }] },
    { type: 'event', event: { type: 'turn/end' } },
    { type: 'future-frame' },
  ]))
  const out: JournalFrame[] = []
  for await (const frame of follow(SessionId('session-1'), signal)) out.push(frame)
  assert.deepEqual(out, [
    { kind: 'history', events: [{ type: 'user/message' }, { type: 'assistant/message' }] },
    { kind: 'event', event: { type: 'turn/end' } },
  ])
})

test('hasUserMessage：首帧含 user/message → true；不含/异常 → false', async () => {
  const withUser = createFollow(fakeRemote([{ type: 'snapshot', records: [{ event: { type: 'user/message' } }] }]))
  assert.equal(await hasUserMessage(withUser, SessionId('s')), true)
  const withoutUser = createFollow(fakeRemote([{ type: 'snapshot', records: [{ event: { type: 'turn/end' } }] }]))
  assert.equal(await hasUserMessage(withoutUser, SessionId('s')), false)
  const broken = async function* () { throw new Error('boom') }
  assert.equal(await hasUserMessage(broken, SessionId('s')), false)
})

test('watchCoach：history 首帧 ready 一次，未知事件不进 onEvent', async () => {
  const follow = createFollow(fakeRemote([
    { type: 'snapshot', records: [{ event: { type: 'session' } }] },
    { type: 'event', event: { type: 'assistant/message', data: { message: { content: [] } } } },
  ]))
  let ready = 0
  const events: Parameters<Parameters<typeof watchCoach>[3]>[0][] = []
  await watchCoach(follow, SessionId('s'), signal, e => events.push(e), () => { ready += 1 })
  assert.equal(ready, 1, 'ready 应恰好一次')
  assert.equal(events.length, 0, '未知形态事件应被忽略')
})


// 负例留证 2026-12-21：BUG-909——follow 流 clean end 后多路消费者静默停更。helper 必须有界退避重订，
// 耗尽后抛错（交消费者既有 error 面）；abort 是正常取消，不得重订。
test('BUG-909 followWithCleanEndRetry：clean end 有界退避重订，耗尽抛错，abort 不重订', async () => {
  let calls = 0
  const follow: Follow = async function* () { calls += 1; yield { kind: 'history', events: [] } }
  const seen: number[] = []
  await assert.rejects(async () => {
    for await (const frame of followWithCleanEndRetry(follow, SessionId('s'), new AbortController().signal, { maxRetries: 2, retryDelayMs: 1 })) {
      if (frame.kind === 'history') seen.push(calls)
    }
  }, /cleanly/)
  assert.equal(calls, 3, '1 次初始 + 2 次重订')
  assert.deepEqual(seen, [1, 2, 3])

  let calls2 = 0
  const ac = new AbortController()
  const aborting: Follow = async function* () { calls2 += 1; yield { kind: 'history', events: [] }; ac.abort() }
  for await (const _ of followWithCleanEndRetry(aborting, SessionId('s'), ac.signal, { retryDelayMs: 1 })) { /* consume */ }
  assert.equal(calls2, 1, 'abort 后不得重订')
})

// 负例留证 2026-12-21：BUG-925——createFollow 丢 hasMore/cursor；重订尾部快照整组替换会丢旧 ask。
// 红配方：去掉 historyEventsAfter 的 hasMore 合并，或让 createFollow 不透传 hasMore → 本例红。
test('BUG-925 historyEventsAfter：hasMore 尾部快照合并保留旧事件，完整快照仍整体替换', async () => {
  const oldAsk = { type: 'tool/call', seq: 1, data: { name: 'ask_user_question', callId: 'a' } }
  const tail = [{ type: 'assistant/message', seq: 2 }, { type: 'assistant/message', seq: 3 }]
  const merged = historyEventsAfter([oldAsk], { kind: 'history', events: tail, hasMore: true, cursor: 3 })
  assert.deepEqual(merged, [oldAsk, ...tail], '有界快照不得丢掉已累积事件')
  const replaced = historyEventsAfter([oldAsk], { kind: 'history', events: tail, hasMore: false })
  assert.deepEqual(replaced, tail, '完整历史（hasMore:false）仍整体替换')
  const seen = historyEventsAfter([...tail], { kind: 'history', events: [...tail, { type: 'assistant/message', seq: 4 }], hasMore: true })
  assert.deepEqual(seen.map(e => (e as { seq?: number }).seq), [2, 3, 4], '按 seq 去重并追加新事件')
})

test('BUG-925 createFollow：snapshot 的 hasMore/cursor 随 history 帧保留', async () => {
  const follow = createFollow(fakeRemote([
    { type: 'snapshot', records: [{ event: { seq: 1 } }], hasMore: true, cursor: 51 },
  ]))
  const out: JournalFrame[] = []
  for await (const frame of follow(SessionId('session-h'), signal)) out.push(frame)
  assert.deepEqual(out, [{ kind: 'history', events: [{ seq: 1 }], hasMore: true, cursor: 51 }])
})

test('followWithCleanEndRetry：onExhausted=stop 耗尽后静默结束而非抛错', async () => {
  let calls = 0
  const follow: Follow = async function* () { calls += 1; yield { kind: 'history', events: [] } }
  const seen: number[] = []
  for await (const frame of followWithCleanEndRetry(follow, SessionId('s'), new AbortController().signal, {
    maxRetries: 2,
    retryDelayMs: 1,
    onExhausted: 'stop',
  })) {
    if (frame.kind === 'history') seen.push(calls)
  }
  assert.equal(calls, 3, '1 次初始 + 2 次重订')
  assert.deepEqual(seen, [1, 2, 3])
})

test('followMonotonicEvents：重订遇到 hasMore 尾部快照保留旧事件，完整快照仍替换，clean end 自动衔接', async () => {
  let attempt = 0
  const follow: Follow = async function* () {
    attempt += 1
    if (attempt === 1) {
      yield { kind: 'history', events: [{ seq: 1, type: 'tool/call' }] }
      yield { kind: 'event', event: { seq: 2, type: 'assistant/message' } }
      return
    }
    if (attempt === 2) {
      yield { kind: 'history', events: [{ seq: 2, type: 'assistant/message' }, { seq: 3, type: 'turn/end' }], hasMore: true }
      return
    }
    yield { kind: 'history', events: [{ seq: 10, type: 'session' }], hasMore: false }
  }
  const snapshots: Array<{ kind: string; seqs: number[] }> = []
  for await (const update of followMonotonicEvents(follow, SessionId('s'), new AbortController().signal, {
    maxRetries: 2,
    retryDelayMs: 1,
    onExhausted: 'stop',
  })) {
    snapshots.push({
      kind: update.frame.kind,
      seqs: update.events.map(e => (e as { seq: number }).seq),
    })
  }
  assert.deepEqual(snapshots, [
    { kind: 'history', seqs: [1] },
    { kind: 'event', seqs: [1, 2] },
    { kind: 'history', seqs: [1, 2, 3] },
    { kind: 'history', seqs: [10] },
  ])
})

// 负例留证 2026-12-22：BUG-1048 — hasMore 快照补回的更早 seq 事件被 push 到末尾未排序。
test('BUG-1048 historyEventsAfter：有界快照补回旧事件后按 seq 稳定升序排列', () => {
  const prev = [{ seq: 95, type: 'a' }, { seq: 96, type: 'b' }, { seq: 97, type: 'c' }]
  const merged = historyEventsAfter(prev, {
    kind: 'history',
    hasMore: true,
    events: [{ seq: 90, type: 'old1' }, { seq: 92, type: 'old2' }, ...prev],
  })
  assert.deepEqual(merged.map(e => (e as { seq: number }).seq), [90, 92, 95, 96, 97])
})

// 负例留证 2026-12-22：BUG-1049 — followWithCleanEndRetry 收到健康帧后 cleanEnds 永不归零。
test('BUG-1049 followWithCleanEndRetry：有进展帧的连续 10 次正常重连不抛错；连续 4 次空 EOF 仍熔断', async () => {
  let healthyCalls = 0
  const healthyFollow: Follow = async function* () {
    healthyCalls += 1
    if (healthyCalls <= 10) {
      yield { kind: 'event', event: { seq: healthyCalls } }
      return
    }
  }
  const seen: number[] = []
  for await (const frame of followWithCleanEndRetry(healthyFollow, SessionId('s-healthy'), new AbortController().signal, {
    maxRetries: 3,
    retryDelayMs: 1,
    onExhausted: 'stop',
  })) {
    if (frame.kind === 'event') seen.push((frame.event as { seq: number }).seq)
  }
  assert.equal(seen.length, 10, '10 次有进展重连必须全部收到且不提前熔断')

  let emptyCalls = 0
  const emptyFollow: Follow = async function* () { emptyCalls += 1 }
  await assert.rejects(async () => {
    for await (const _frame of followWithCleanEndRetry(emptyFollow, SessionId('s-empty'), new AbortController().signal, {
      maxRetries: 3,
      retryDelayMs: 1,
    })) { /* drain */ }
  }, /gave up after 3 retries/)
  assert.equal(emptyCalls, 4)
})

// 负例留证 2026-12-22：BUG-1051 — createFollow 丢弃 frame.header 且 followMonotonicEvents 未接入 ownSessionEventsOf。
test('BUG-1051 createFollow + followMonotonicEvents：seeded fork 裁剪继承前缀，只暴露本会话事件', async () => {
  const remote = {
    session: {
      async *follow() {
        yield {
          type: 'snapshot',
          header: { isSeeded: true, origin: 'fork' },
          records: [
            { event: { seq: 0, type: 'tool/call', data: { name: 'ask_user_question', callId: 'parent-ask' } } },
            { event: { seq: 1, type: 'session/end-seed', data: { inherited: true } } },
            { event: { seq: 2, type: 'assistant/message', data: { text: 'child-own' } } },
          ],
          hasMore: false,
          cursor: 3,
        }
      },
    },
  }
  const follow = createFollow(remote)
  const updates: number[] = []
  for await (const u of followMonotonicEvents(follow, SessionId('child'), new AbortController().signal, { maxRetries: 0, onExhausted: 'stop' })) {
    updates.push(...u.events.map(e => (e as { seq: number }).seq))
  }
  assert.deepEqual(updates, [2], 'BUG-1051：seeded fork 客户端消费面只得见 session/end-seed 之后的自有事件')
})

// 负例留证 2026-12-23：BUG-1161 — historyEventsAfter 在 seq 与无 seq 混排下满足严格弱序。
test('BUG-1161: historyEventsAfter comparator satisfies strict weak ordering with mixed seq/no-seq', () => {
  const out = historyEventsAfter(
    [{ seq: 10, type: 'a' }, { type: 'no-seq' }],
    { kind: 'history', hasMore: true, events: [{ seq: 5, type: 'b' }] },
  )
  const seqs = out.map(e => (e as { seq?: number }).seq).filter((s): s is number => typeof s === 'number')
  assert.deepEqual(seqs, [5, 10])
})
