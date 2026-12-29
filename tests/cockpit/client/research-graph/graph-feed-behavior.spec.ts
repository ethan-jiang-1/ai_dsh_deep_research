// graph-feed-behavior.spec.ts — useGraphFeed 的 JSDOM/React 行为测试。
//
// 归属：住 client/research-graph/，只直接 import src/client/research-graph/* 与根 locales.ts。
// 覆盖边界：会话切换复位与慢 IO 隔离、5s plan 定时重读、retry() 恢复、follow 断连有界重试
// （<=3 次并保留 followError）、plan/vN.md 快照四态（ready/missing/empty/invalid/unreadable）。
//
// 红证：去掉 follow 有界重试上限或 followError / 去掉 stopped 守卫 → 本文件红。
import { afterEach, onTestFinished, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { useGraphFeed, type GraphFeed } from '../../../../packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts'
import { INITIAL_GRAPH_FEED_STATE, reduceGraphFeed } from '../../../../packages/deep-research-pack/src/client/research-graph/graph-state.ts'
import type { GraphJournalFrame, ResearchGraphTabProps } from '../../../../packages/deep-research-pack/src/client/research-graph/types.ts'
import type { RunSource } from '../../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { toolCall } from '../../../fixtures/events.ts'
import { createDeferred, flushMicrotasks, loadRtl, makeMaliciousRunSource } from '../../client-dom-helpers.ts'

const { render, act, cleanup } = await loadRtl()

afterEach(() => {
  cleanup()
})

const VALID_PLAN = [
  'version: v2',
  '| id | parent | lifecycle | kind | question | ownerRole | deps | output |',
  '|---|---|---|---|---|---|---|---|',
  '| W1 | — | active | broad-scan | q | Scout-1 | — | leads |',
].join('\n')

import { makeInputActions, makeInputState, makeResearchGraphTabProps, makeSelectorHook } from '../../client-fixture-helpers.ts'

function followPlanPath(planPath: string): ResearchGraphTabProps['follow'] {
  return (_sid, signal) => ({
    async *[Symbol.asyncIterator]() {
      yield { kind: 'history', events: [toolCall({ name: 'write_file', arguments: { path: planPath } })] }
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
  })
}

function makeProps(
  sessionId: SessionId,
  follow: ResearchGraphTabProps['follow'],
  runSource: ResearchGraphTabProps['runSource'],
): ResearchGraphTabProps {
  return makeResearchGraphTabProps({
    sessionId,
    t: (k: string) => k,
    follow,
    runSource,
  })
}

function Harness({
  props,
  leadSessionId,
  onFeed,
}: {
  readonly props: ResearchGraphTabProps
  readonly leadSessionId: SessionId
  readonly onFeed: (feed: GraphFeed) => void
}) {
  const feed = useGraphFeed(props, leadSessionId)
  onFeed(feed)
  return createElement('div', { 'data-plan-state': feed.planState }, feed.boundSlug ?? 'unbound')
}

test('useGraphFeed：会话切换复位 + 5s 定时重读 + retry() 恢复', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], now: 1_700_000_000_000 })
  onTestFinished(() => { vi.useRealTimers() })

  const slowPlan = createDeferred()
  const run = makeMaliciousRunSource({
    tree: {
      drt_one: { 'plan.md': VALID_PLAN },
      drt_two: { 'plan.md': VALID_PLAN.replace('Scout-1', 'Scout-2') },
    },
    deferredPaths: { 'drt_one/plan.md': slowPlan },
  })

  const LEAD_1 = SessionId('lead-1')
  const LEAD_2 = SessionId('lead-2')

  const follow = (sid: SessionId, signal: AbortSignal): AsyncIterable<GraphJournalFrame> => {
    const slug = sid === LEAD_1 ? 'one' : 'two'
    return {
      async *[Symbol.asyncIterator]() {
        yield { kind: 'history', events: [toolCall({ name: 'write_file', arguments: { path: `drt_${slug}/question.md` } })] }
        await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
      },
    }
  }

  let latestFeedState: GraphFeed | undefined
  const getLatestFeed = (): GraphFeed => {
    assert.ok(latestFeedState !== undefined)
    return latestFeedState
  }
  const props = makeProps(LEAD_1, follow, () => run.source)

  const view = render(createElement(Harness, { props, leadSessionId: LEAD_1, onFeed: (f) => { latestFeedState = f } }))
  await act(async () => { await flushMicrotasks(15) })
  assert.equal(getLatestFeed().boundSlug, 'one')
  assert.equal(getLatestFeed().planState, 'loading')

  // 在 drt_one/plan.md 阻塞期间切到 lead-2
  await act(async () => {
    view.rerender(createElement(Harness, {
      props: { ...props, sessionId: LEAD_2 },
      leadSessionId: LEAD_2,
      onFeed: (f) => { latestFeedState = f },
    }))
    await flushMicrotasks(15)
  })
  assert.equal(getLatestFeed().boundSlug, 'two')
  assert.equal(getLatestFeed().planState, 'ready')
  assert.equal(getLatestFeed().plan?.nodes[0]?.ownerRole, 'Scout-2')

  // 放行旧会话 promise：不得把 Scout-1 回写覆盖 lead-2
  await act(async () => {
    slowPlan.resolve()
    await flushMicrotasks(15)
  })
  assert.equal(getLatestFeed().plan?.nodes[0]?.ownerRole, 'Scout-2')

  // 5s 定时器应再次读取 plan.md，并将 truncated 恢复经 retry() 验证
  const callsBeforePoll = run.calls.length
  await act(async () => {
    vi.advanceTimersByTime(5_000)
    await flushMicrotasks(15)
  })
  assert.ok(run.calls.length > callsBeforePoll, '5s 定时器必须触发 plan.md 重读')

  run.update({ fileFaults: { 'drt_two/plan.md': 'truncated' } })
  await act(async () => {
    getLatestFeed().retry()
    await flushMicrotasks(15)
  })
  assert.equal(getLatestFeed().planState, 'truncated')

  run.update({ fileFaults: {} })
  await act(async () => {
    getLatestFeed().retry()
    await flushMicrotasks(15)
  })
  assert.equal(getLatestFeed().planState, 'ready')
})

test('useGraphFeed：follow 失败有界重试（最多 3 次）且保留 followError', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: 1_700_000_000_000 })
  onTestFinished(() => { vi.useRealTimers() })

  let followCalls = 0
  const follow: ResearchGraphTabProps['follow'] = () => ({
    [Symbol.asyncIterator]() {
      return {
        next() {
          followCalls += 1
          return Promise.reject(new Error('Remote stream WebSocket closed'))
        },
      }
    },
  })

  const LEAD_ERR = SessionId('lead-err')
  let latestFeedState: GraphFeed | undefined
  const getLatestFeed = (): GraphFeed => {
    assert.ok(latestFeedState !== undefined)
    return latestFeedState
  }
  const props = makeProps(LEAD_ERR, follow, () => makeMaliciousRunSource().source)
  render(createElement(Harness, { props, leadSessionId: LEAD_ERR, onFeed: (f) => { latestFeedState = f } }))
  await act(async () => { await flushMicrotasks(10) })
  assert.equal(followCalls, 1)
  assert.match(getLatestFeed().followError ?? '', /WebSocket closed/)

  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      vi.advanceTimersByTime(2_000)
      await flushMicrotasks(10)
    })
  }
  assert.equal(followCalls, 4, '首轮 1 次 + 最多 3 次 2s 重试 = 4 次，不可无限重试')
  assert.match(getLatestFeed().followError ?? '', /WebSocket closed/, '重试耗尽后仍须保留 followError')
})

test('useGraphFeed：plan/vN.md 快照五态（ready / missing / empty / invalid / unreadable）', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_snap: {
        'plan.md': VALID_PLAN,
        plan: { 'v1.md': VALID_PLAN },
      },
    },
  })
  const follow = followPlanPath('drt_snap/plan.md')

  const LEAD_S = SessionId('lead-s')
  let latestFeedState: GraphFeed | undefined
  const getLatestFeed = (): GraphFeed => {
    assert.ok(latestFeedState !== undefined)
    return latestFeedState
  }
  const props = makeProps(LEAD_S, follow, () => run.source)
  render(createElement(Harness, { props, leadSessionId: LEAD_S, onFeed: (f) => { latestFeedState = f } }))
  await act(async () => { await flushMicrotasks(15) })
  assert.equal(getLatestFeed().latestSnapshot, 1)
  assert.equal(getLatestFeed().snapshotState, 'idle')

  // 切 diff → ready
  await act(async () => {
    getLatestFeed().setGraphView('diff')
    await flushMicrotasks(15)
  })
  assert.equal(getLatestFeed().snapshotState, 'ready')

  // 注入 empty → close diff 再重开触发按需读
  run.update({ fileFaults: { 'drt_snap/plan/v1.md': 'empty' } })
  await act(async () => { getLatestFeed().setGraphView('current'); await flushMicrotasks() })
  await act(async () => { getLatestFeed().setGraphView('diff'); await flushMicrotasks(15) })
  assert.equal(getLatestFeed().snapshotState, 'empty')

  // unreadable
  run.update({ fileFaults: { 'drt_snap/plan/v1.md': 'unreadable' } })
  await act(async () => { getLatestFeed().setGraphView('current'); await flushMicrotasks() })
  await act(async () => { getLatestFeed().setGraphView('diff'); await flushMicrotasks(15) })
  assert.equal(getLatestFeed().snapshotState, 'unreadable')

  // invalid（有正文但无节点表）
  run.update({
    fileFaults: {},
    tree: { drt_snap: { 'plan.md': VALID_PLAN, plan: { 'v1.md': '# Not a plan table\njust prose\n' } } },
  })
  await act(async () => { getLatestFeed().setGraphView('current'); await flushMicrotasks() })
  await act(async () => { getLatestFeed().setGraphView('diff'); await flushMicrotasks(15) })
  assert.equal(getLatestFeed().snapshotState, 'invalid')

  // missing
  run.update({ fileFaults: { 'drt_snap/plan/v1.md': 'missing' } })
  await act(async () => { getLatestFeed().setGraphView('current'); await flushMicrotasks() })
  await act(async () => { getLatestFeed().setGraphView('diff'); await flushMicrotasks(15) })
  assert.equal(getLatestFeed().snapshotState, 'missing')
})

// 负例留证 2026-11-28：BUG-478——readArtifact 在快照读取通道抛错时无 try/catch 永久卡死 loading，
// 且切会话未复位 followAttempt 导致新会话零重试。红配方：去掉快照 try/catch 或 reset-session → 本例红。
test('BUG-478：快照读通道抛异常转 unreadable 不锁死 loading；切会话重置 follow 重试额度', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: 1_700_000_000_000 })
  onTestFinished(() => { vi.useRealTimers() })

  const run = makeMaliciousRunSource({
    tree: {
      drt_snap: {
        'plan.md': VALID_PLAN,
        plan: { 'v1.md': VALID_PLAN },
      },
    },
  })
  const throwingSource: RunSource = {
    ...run.source,
    async read(relPath, options) {
      if (relPath.endsWith('plan/v1.md')) throw new Error('channel disconnected')
      return run.source.read(relPath, options)
    },
  }
  const followSnap = followPlanPath('drt_snap/plan.md')

  const LEAD_THROW = SessionId('lead-throw')
  const LEAD_A = SessionId('lead-a')
  const LEAD_B = SessionId('lead-b')
  let latestFeedState: GraphFeed | undefined
  const getLatestFeed = (): GraphFeed => {
    assert.ok(latestFeedState !== undefined)
    return latestFeedState
  }
  const snapProps = makeProps(LEAD_THROW, followSnap, () => throwingSource)
  const snapView = render(createElement(Harness, { props: snapProps, leadSessionId: LEAD_THROW, onFeed: (f) => { latestFeedState = f } }))
  await act(async () => { await flushMicrotasks(15) })
  await act(async () => {
    getLatestFeed().setGraphView('diff')
    await flushMicrotasks(15)
  })
  assert.equal(getLatestFeed().snapshotState, 'unreadable', '快照读取抛异常必须收敛到 unreadable 而非卡死 loading')
  snapView.unmount()

  // 切会话重置 followAttempt：会话 A 耗尽 3 次重试后，切到会话 B 仍享有 3 次重试
  const callsBySession = new Map<SessionId, number>()
  const followFail: ResearchGraphTabProps['follow'] = sid => ({
    [Symbol.asyncIterator]() {
      return {
        next() {
          callsBySession.set(sid, (callsBySession.get(sid) ?? 0) + 1)
          return Promise.reject(new Error('Remote stream WebSocket closed'))
        },
      }
    },
  })
  const failProps = makeProps(LEAD_A, followFail, () => run.source)
  const failView = render(createElement(Harness, { props: failProps, leadSessionId: LEAD_A, onFeed: (f) => { latestFeedState = f } }))
  await act(async () => { await flushMicrotasks(10) })
  for (let i = 0; i < 4; i += 1) {
    await act(async () => { vi.advanceTimersByTime(2_000); await flushMicrotasks(10) })
  }
  assert.equal(callsBySession.get(LEAD_A), 4)

  await act(async () => {
    failView.rerender(createElement(Harness, {
      props: { ...failProps, sessionId: LEAD_B },
      leadSessionId: LEAD_B,
      onFeed: (f) => { latestFeedState = f },
    }))
    await flushMicrotasks(10)
  })
  for (let i = 0; i < 4; i += 1) {
    await act(async () => { vi.advanceTimersByTime(2_000); await flushMicrotasks(10) })
  }
  assert.equal(callsBySession.get(LEAD_B), 4, '切到新会话后 followAttempt 必须清零，仍享有 1+3 次重试')
})

test('EXP-030 useGraphFeed：切到新 leadSessionId 首帧不得拿新 sid 扫旧会话 slug', async () => {
  const opened: Array<{ readonly sid: SessionId; readonly path: string }> = []
  const run = makeMaliciousRunSource({ tree: { drt_alpha: { 'plan.md': VALID_PLAN } } })
  const LEAD_1 = SessionId('lead-1')
  const LEAD_2 = SessionId('lead-2')
  const ctrlFollow = (sid: SessionId, signal: AbortSignal): AsyncIterable<GraphJournalFrame> => ({
    async *[Symbol.asyncIterator]() {
      if (sid === LEAD_1) yield { kind: 'history', events: [toolCall({ name: 'write_file', arguments: { path: 'drt_alpha/plan.md' } })] }
      else yield { kind: 'history', events: [] }
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
  })
  const baseProps = makeProps(
    LEAD_1,
    ctrlFollow,
    sid => ({
      ...run.source,
      list: async (path, opts) => { opened.push({ sid, path }); return run.source.list(path, opts) },
    }),
  )
  const view = render(createElement(Harness, { props: baseProps, leadSessionId: LEAD_1, onFeed: () => {} }))
  await act(async () => { await flushMicrotasks(15) })
  opened.length = 0

  await act(async () => {
    view.rerender(createElement(Harness, { props: { ...baseProps, sessionId: LEAD_2 }, leadSessionId: LEAD_2, onFeed: () => {} }))
    await flushMicrotasks(10)
  })
  assert.equal(
    opened.some(item => item.sid === LEAD_2 && item.path.includes('drt_alpha')),
    false,
    '切到 lead-2 首帧不得携带 lead-1 的 drt_alpha 去调 openRun(lead-2, drt_alpha)',
  )
})

// 负例留证 2026-12-04：BUG-584——useGraphFeed 未按 < planVersion 过滤快照，当 plan/v2.md 与 plan.md(v2) 同号时自差得零。
test('BUG-584 useGraphFeed：latestSnapshot 仅选择严格小于 currentPlanVersion 的旧图快照', async () => {
  const run = makeMaliciousRunSource({
    tree: {
      drt_ver: {
        'plan.md': [
          '图版本：v2',
          '| id | parent | lifecycle | kind | question | ownerRole | deps | output |',
          '|---|---|---|---|---|---|---|---|',
          '| W1 | — | active | broad-scan | q | Scout-1 | — | leads |',
        ].join('\n'),
        plan: {
          'v1.md': '图版本：v1\n| id | kind |\n|---|---|\n| W0 | broad-scan |\n',
          'v2.md': '图版本：v2\n| id | kind |\n|---|---|\n| W1 | broad-scan |\n',
          'v3.md': '图版本：v3\n| id | kind |\n|---|---|\n| W9 | broad-scan |\n',
        },
      },
    },
  })
  const follow = followPlanPath('drt_ver/plan.md')
  const LEAD_V = SessionId('lead-v')
  let latestFeedState: GraphFeed | undefined
  const getLatestFeed = (): GraphFeed => {
    assert.ok(latestFeedState !== undefined)
    return latestFeedState
  }
  const view = render(createElement(Harness, {
    props: makeProps(LEAD_V, follow, () => run.source),
    leadSessionId: LEAD_V,
    onFeed: (f) => { latestFeedState = f },
  }))
  await act(async () => { await flushMicrotasks(15) })
  assert.equal(getLatestFeed().planVersion, 2)
  assert.equal(getLatestFeed().latestSnapshot, 1, 'BUG-584：v2 与 v3 异常快照不得压过前置快照 v1')
  view.unmount()
})

// 负例留证 2026-12-21：BUG-907 复核证伪——原判「5s 轮询每次 dispatch plan-loading 清空已加载 plan」
// 不成立：dispatch 在 effect 体（slug/retry 变才跑），不在 load() 内；5s 定时器只调 load()。
// 本反证守卫：5s 轮询后 planState 必须仍 ready、plan 不为 null（把 plan-loading 移进 load → 红）。
test('BUG-907 反证：5s 轮询不清空已加载 plan（plan-loading 只在 effect 起点，不在 load 内）', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], now: 1_700_000_000_000 })
  onTestFinished(() => { vi.useRealTimers() })
  const run = makeMaliciousRunSource({ tree: { drt_one: { 'plan.md': VALID_PLAN } } })
  const LEAD = SessionId('lead-907')
  let latest: GraphFeed | undefined
  const props = makeProps(LEAD, followPlanPath('drt_one/plan.md'), () => run.source)
  render(createElement(Harness, { props, leadSessionId: LEAD, onFeed: (f) => { latest = f } }))
  await act(async () => { await flushMicrotasks(15) })
  assert.equal(latest?.planState, 'ready')
  assert.ok(latest?.plan !== null)
  // 让 5s 后的那次重读悬在飞行中：若轮询会 dispatch plan-loading，就会把 plan 清成 null/loading 并停在那里。
  const slow = createDeferred()
  run.update({ deferredPaths: { 'drt_one/plan.md': slow } })
  await act(async () => { vi.advanceTimersByTime(5_000); await flushMicrotasks(15) })
  assert.equal(latest?.planState, 'ready', '5s 轮询后 planState 必须仍 ready（重读在飞也不得清空 plan）')
  assert.ok(latest?.plan !== null, '5s 轮询不得清空已加载 plan')
  slow.resolve()
  await act(async () => { await flushMicrotasks(15) })
  assert.equal(latest?.planState, 'ready')
})

// 负例留证 2026-12-23：BUG-1162 — useGraphFeed 恢复新流后不得因 followAttempt 依赖再次中止流，且 bind-slug 仍重置重试预算。
test('BUG-1162: useGraphFeed does not abort freshly recovered stream via followAttempt effect dep', async () => {
  const afterRetry = reduceGraphFeed(INITIAL_GRAPH_FEED_STATE, { kind: 'follow-retry' })
  assert.equal(afterRetry.followAttempt, 1)
  assert.equal(reduceGraphFeed(afterRetry, { kind: 'bind-slug', slug: 'demo' }).followAttempt, 0)

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: 1_700_000_000_000 })
  onTestFinished(() => { vi.useRealTimers() })

  let call = 0
  let secondAborted = false
  let latest: GraphFeed | undefined
  const follow: ResearchGraphTabProps['follow'] = (_sid, signal) => ({
    async *[Symbol.asyncIterator]() {
      call += 1
      if (call === 1) throw new Error('transient disconnect')
      signal.addEventListener('abort', () => { secondAborted = true })
      yield { kind: 'history', events: [toolCall({ name: 'write_file', arguments: { path: 'drt_demo/plan.md' } })] }
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
  })
  const { source } = makeMaliciousRunSource({
    tree: { drt_demo: { 'question.md': '# Q\n', 'plan.md': VALID_PLAN } },
  })
  const LEAD = SessionId('s-1162')
  const props = makeProps(LEAD, follow, () => source)
  const view = render(createElement(Harness, { props, leadSessionId: LEAD, onFeed: (f) => { latest = f } }))
  try {
    await act(async () => { await flushMicrotasks(15) })
    await act(async () => { vi.advanceTimersByTime(3_000); await flushMicrotasks(20) })
    assert.equal(call, 2, '断连后应重连一次')
    assert.equal(secondAborted, false, '恢复并 bind-slug 后不得因 followAttempt 重置中止新流')
    assert.equal(latest?.planState, 'ready')
    assert.ok(latest?.plan !== null)
  } finally {
    view.unmount()
  }
})

test('ResearchGraphTab：非空草稿插入节点 @ 引用经 inlineMentionPayloadOf 前置空格', async () => {
  const { ResearchGraphTab } = await import('../../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx')
  const { fireEvent } = await loadRtl()
  const { source } = makeMaliciousRunSource({
    tree: { drt_demo: { 'question.md': '# Q\n', 'plan.md': VALID_PLAN } },
  })
  const inserted: string[] = []
  const LEAD = SessionId('s-graph-mention')
  const view = render(createElement(ResearchGraphTab, makeResearchGraphTabProps({
    sessionId: LEAD,
    t: (k: string) => k,
    follow: followPlanPath('drt_demo/plan.md'),
    runSource: () => source,
    useInput: makeSelectorHook(makeInputState({ draft: '请复核' })),
    inputActions: makeInputActions({
      captureInsertion: () => ({ start: 3, end: 3, draftRev: 1 }),
      insertText: (text: string) => { inserted.push(text); return true },
      setDraft: () => { throw new Error('不得整框 setDraft') },
    }),
  })))
  try {
    await act(async () => { await flushMicrotasks(20) })
    const nodeToggle = view.container.querySelector('button[aria-expanded]')
    assert.ok(nodeToggle !== null, '应渲染可展开的 W1 节点卡按钮')
    fireEvent.click(nodeToggle)
    await act(async () => { await flushMicrotasks(5) })
    const insertBtn = view.container.querySelector('[data-testid="graph-insert-ref"]')
    assert.ok(insertBtn !== null, '展开节点卡后应渲染 graph-insert-ref 按钮')
    fireEvent.click(insertBtn)
    assert.deepEqual(inserted, [' @drt_demo/W1 '], '非空草稿插入图谱节点引用必须前置空格')
  } finally {
    view.unmount()
  }
})

// 自 state-note.spec.ts 迁入：plan.md 不可读时真实 useGraphFeed 必须进入 planState === 'error'，不冒充 missing。
test('BUG-355 useGraphFeed：plan.md unreadable 时落入 planState=error（非 missing）', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_err: { 'plan.md': VALID_PLAN } },
    fileFaults: { 'drt_err/plan.md': 'unreadable' },
  })
  const feedRef: { current: GraphFeed | undefined } = { current: undefined }
  const view = render(createElement(Harness, {
    props: makeProps(SessionId('s-graph-unreadable'), followPlanPath('drt_err/plan.md'), () => run.source),
    leadSessionId: SessionId('s-graph-unreadable'),
    onFeed: (feed) => { feedRef.current = feed },
  }))
  try {
    await act(async () => { await flushMicrotasks(25) })
    assert.equal(feedRef.current?.planState, 'error', 'plan.md 不可读必须落入 error 态，不得冒充 missing')
  } finally {
    view.unmount()
  }
})
