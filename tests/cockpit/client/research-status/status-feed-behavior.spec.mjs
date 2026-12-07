// status-feed-behavior.spec.mjs — useStatusFeed 与 useMemberActivity 的 JSDOM/React 行为测试。
//
// 归属：住 client/research-status/，只直接 import src/client/research-status/* 与根 locales.ts。
// 覆盖边界：会话切换异步竞态隔离、30s 轮询与停摆计时推进、retry() 恢复、HITL false→true 单次
// revealStatusTab 触发，以及 teammate subagent 地址格式与卸载 abort 清理。
//
// 红证：去掉 useStatusFeed 会话复位（BUG-117）/ stopped 守卫 / setInterval(30_000) /
// follow subagent 父地址 → 本文件对应测试当场红。
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { ResearchStatusTab, ResearchStatusTitle } from '../../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx'
import { useStatusFeed } from '../../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts'
import { useMemberActivity } from '../../../../packages/deep-research-pack/src/client/research-status/useMemberActivity.ts'
import { toolCall } from '../../../fixtures/events.mjs'
import { createDeferred, flushMicrotasks, flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from '../../client-dom-helpers.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const { render, act, cleanup, fireEvent } = await loadRtl()
const tZh = makeTranslator(zh)
const tEn = makeTranslator(en)

afterEach(() => {
  cleanup()
})

function makeStreamController() {
  const streams = new Map()
  return {
    get calls() {
      return [...streams.keys()]
    },
    emitHistory(key, events) {
      streams.get(key)?.onFrame({ kind: 'history', events })
    },
    fail(key, err) {
      streams.get(key)?.onError(err)
    },
    follow(target, signal) {
      const key = typeof target === 'string' ? target : `${target.kind}:${target.parentSessionId}:${target.childSessionId}:${target.mode}`
      const queue = []
      let waiting = null
      let error = null
      const entry = {
        target,
        signal,
        onFrame(frame) {
          if (waiting) {
            const w = waiting
            waiting = null
            w.resolve({ value: frame, done: false })
          } else {
            queue.push(frame)
          }
        },
        onError(err) {
          error = err
          if (waiting) {
            const w = waiting
            waiting = null
            w.reject(err)
          }
        },
      }
      streams.set(key, entry)
      return {
        [Symbol.asyncIterator]() {
          return {
            async next() {
              if (error) throw error
              if (queue.length > 0) return { value: queue.shift(), done: false }
              if (signal.aborted) return { value: undefined, done: true }
              return await new Promise((resolve, reject) => {
                waiting = { resolve, reject }
                signal.addEventListener('abort', () => {
                  if (waiting) {
                    waiting = null
                    resolve({ value: undefined, done: true })
                  }
                }, { once: true })
              })
            },
          }
        },
      }
    },
    recordOf(key) {
      return streams.get(key)
    },
  }
}

function Harness({ props, onFeed }) {
  const feed = useStatusFeed(props)
  onFeed(feed)
  return createElement('div', { 'data-settled': String(feed.scanSettled) }, feed.face?.questionLine ?? 'none')
}

function makeBaseProps(overrides = {}) {
  return {
    sessionId: 's1',
    t: tZh,
    useSession: () => undefined,
    useSessions: () => undefined,
    useSessionStatus: () => undefined,
    openFinal: () => {},
    openOwner: () => {},
    revealStatusTab: () => {},
    follow: makeStreamController().follow,
    runSource: () => makeMaliciousRunSource().source,
    visible: true,
    ...overrides,
  }
}

test('useStatusFeed：会话切换竞态（s1 慢 IO 晚于 s2 落地，绝不串染 s2）', async () => {
  const ctrl = makeStreamController()
  const slowList = createDeferred()
  const s1Source = makeMaliciousRunSource({
    tree: {
      drt_alpha: { 'question.md': '# Alpha 问题\n\n详细正文内容\n' },
    },
    deferredPaths: { drt_alpha: slowList },
  })
  const s2Source = makeMaliciousRunSource({
    tree: {
      drt_beta: { 'question.md': '# Beta 问题\n\n来自会话二的真实问题\n' },
    },
  })

  let latestFeed
  const props = makeBaseProps({
    sessionId: 's1',
    follow: (target, signal) => ctrl.follow(target, signal),
    runSource: (sid) => (sid === 's1' ? s1Source.source : s2Source.source),
  })

  const view = render(createElement(Harness, { props, onFeed: (f) => { latestFeed = f } }))
  await act(async () => {
    ctrl.emitHistory('s1', [toolCall({ name: 'write_file', arguments: { path: 'drt_alpha/question.md' } })])
    await flushMicrotasks()
  })

  // 在 s1 仍在等待 drt_alpha list 期间切换到 s2
  await act(async () => {
    view.rerender(createElement(Harness, { props: { ...props, sessionId: 's2' }, onFeed: (f) => { latestFeed = f } }))
    await flushMicrotasks()
  })

  assert.equal(latestFeed.trust.kind, 'unbound')
  assert.equal(latestFeed.face, null)

  await act(async () => {
    ctrl.emitHistory('s2', [toolCall({ name: 'write_file', arguments: { path: 'drt_beta/question.md' } })])
    await flushMicrotasks(15)
  })
  assert.equal(latestFeed.trust.slug, 'beta')
  assert.equal(latestFeed.face?.questionLine, '来自会话二的真实问题')

  // 现在才放行 s1 的陈旧慢读；s2 状态不得被 Alpha 覆盖
  await act(async () => {
    slowList.resolve()
    await flushMicrotasks(15)
  })
  assert.equal(latestFeed.trust.slug, 'beta')
  assert.equal(latestFeed.face?.questionLine, '来自会话二的真实问题')
})

test('useStatusFeed：30s 定时器重扫与停摆阈值推进 + retry() 从 unreadable 恢复', async (t) => {
  const startMs = 1_700_000_000_000
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: startMs })
  t.after(() => t.mock.timers.reset())

  const ctrl = makeStreamController()
  const run = makeMaliciousRunSource({
    tree: { drt_run1: { 'question.md': '# 研究\n\n有效研究正文\n' } },
    dirFaults: { drt_run1: 'unreadable' },
  })

  let latestFeed
  const props = makeBaseProps({
    sessionId: 's1',
    follow: (target, signal) => ctrl.follow(target, signal),
    runSource: () => run.source,
  })
  render(createElement(Harness, { props, onFeed: (f) => { latestFeed = f } }))

  await act(async () => {
    ctrl.emitHistory('s1', [
      toolCall({ name: 'write_file', time: startMs - 29 * 60_000 - 40_000, arguments: { path: 'drt_run1/question.md' } }),
      { type: 'turn/end', time: startMs - 29 * 60_000 - 30_000, data: { error: 'boom' } },
    ])
    await flushMicrotasks(15)
  })

  assert.equal(latestFeed.scanSettled, true)
  assert.equal(latestFeed.reads.bundle, 'unreadable')
  assert.equal(latestFeed.health?.stalled, false)

  // 修复故障并推进 30s：定时器既触发重扫（bundle ok），也推进 nowTick 使静默跨过 30min
  run.update({ dirFaults: {} })
  const callsBeforeTick = run.calls.length
  await act(async () => {
    t.mock.timers.tick(30_000)
    await flushMicrotasks(20)
  })
  assert.ok(run.calls.length > callsBeforeTick, '30s 定时器必须触发重扫')
  assert.equal(latestFeed.reads.bundle, 'ok')
  assert.equal(latestFeed.health?.stalled, true)

  // 若再度变坏后再修好，调用 retry() 立即重扫恢复
  run.update({ dirFaults: { drt_run1: 'unreadable' } })
  await act(async () => {
    latestFeed.retry()
    await flushMicrotasks(15)
  })
  assert.equal(latestFeed.reads.bundle, 'unreadable')

  run.update({ dirFaults: {} })
  await act(async () => {
    latestFeed.retry()
    await flushMicrotasks(15)
  })
  assert.equal(latestFeed.reads.bundle, 'ok')
})

test('useStatusFeed：HITL false→true 单次触发 revealStatusTab；已 pending 不重复拉起', async () => {
  const ctrl = makeStreamController()
  let revealCount = 0
  const props = makeBaseProps({
    sessionId: 's1',
    follow: (target, signal) => ctrl.follow(target, signal),
    revealStatusTab: () => { revealCount += 1 },
  })
  render(createElement(Harness, { props, onFeed: () => {} }))

  await act(async () => {
    ctrl.emitHistory('s1', [toolCall({ name: 'ask_user_question', callId: 'c1', arguments: { questions: [] } })])
    await flushMicrotasks()
  })
  assert.equal(revealCount, 1)

  // 后续同在 pending 态的新事件不得反复抢焦点调用 revealStatusTab
  await act(async () => {
    ctrl.recordOf('s1').onFrame({ kind: 'event', event: { type: 'assistant/thinking', data: {} } })
    await flushMicrotasks()
  })
  assert.equal(revealCount, 1)
})

test('useMemberActivity：teammate follow 必须携带持久 subagent 父地址并在卸载 abort', async () => {
  const ctrl = makeStreamController()
  let latestSummaries = {}
  function MemberHarness({ memberIds, sessionId }) {
    useMemberActivity({
      memberIds,
      sessionId,
      follow: (target, signal) => ctrl.follow(target, signal),
      t: tZh,
      setMemberSummaries: (next) => { latestSummaries = next },
    })
    return createElement('div')
  }

  const view = render(createElement(MemberHarness, { memberIds: 'm1,m2', sessionId: 'lead-1' }))
  await flushUi(act)

  const m1Key = 'subagent:lead-1:m1:unknown'
  const m2Key = 'subagent:lead-1:m2:unknown'
  assert.ok(ctrl.recordOf(m1Key), '必须使用 subagent 父地址 follow 队员 m1')
  assert.ok(ctrl.recordOf(m2Key), '必须使用 subagent 父地址 follow 队员 m2')
  assert.equal(ctrl.recordOf(m1Key).signal.aborted, false)

  await act(async () => {
    ctrl.emitHistory(m1Key, [toolCall({ name: 'web_search', callId: 'ws-1', arguments: { queries: ['test query'] } })])
    await flushMicrotasks(15)
  })
  await flushUi(act)
  assert.equal(latestSummaries.m1?.searchCount, 1)

  view.unmount()
  assert.equal(ctrl.recordOf(m1Key).signal.aborted, true, '卸载后必须 abort 旧队员流')
  assert.equal(ctrl.recordOf(m2Key).signal.aborted, true, '卸载后必须 abort 旧队员流')
})

// 负例留证 2026-11-28：BUG-475——① memberJumpBtn 塞进 DisclosureRow.collapsedContent 导致 running 态双 DOM
// 且键盘 Enter/Space 触发折叠而非跳转；② ResearchStatusTitle 未在切会话时复位 hitl 且 index.ts 静态求值 labels
// 导致切语言冻结；③ useStatusFeed/useMemberActivity 把 t 放进 IO effect 依赖致切语重连流、重扫盘并劫持右栏；
// ④ Focus Hero 在 v2 HITL2 被旧 v1 delivery 挡住 statusReviewFinal，且 final/ 目录不可读误报 danglingReceipt。
test('BUG-475 ResearchStatusTab：running 队员仅渲染 1 枚跳转钮且置于 headerAccessory，键盘 Enter/Space 不折叠行', async () => {
  const ctrl = makeStreamController()
  const openedMembers = []
  const subagentCatalog = [
    { id: 'm1', createdAt: 1000, mode: 'continuable', name: 'Scout-1', label: '宽搜来源' },
  ]
  const statuses = new Map([['m1', { running: true }]])
  const props = makeBaseProps({
    sessionId: 'lead-1',
    follow: (target, signal) => ctrl.follow(target, signal),
    useSessions: (selector) => selector({
      byId: { m1: { running: true } },
      projectionsBySession: { 'lead-1': { values: { subagentCatalog } } },
    }),
    useSessionStatus: (selector) => selector(statuses),
    openMember: (leadId, memberId) => { openedMembers.push([leadId, memberId]) },
  })

  const { container } = render(createElement(ResearchStatusTab, props))
  await flushUi(act)

  const jumpBtns = container.querySelectorAll('[data-testid="status-open-member"]')
  assert.equal(jumpBtns.length, 1, 'running 队员行不得因 TextShimmer 复制出 2 枚 status-open-member 按钮')
  const jumpBtn = jumpBtns[0]
  assert.equal(jumpBtn.closest('[data-disclosure-row]'), null, 'status-open-member 必须位于 headerAccessory（在 data-disclosure-row 之外）')

  // 键盘 Enter/Space 在按钮上触发时不得冒泡折叠/展开 disclosure row
  const disclosureRow = jumpBtn.closest('[data-disclosure-header]')?.querySelector('[data-disclosure-row]')
  assert.ok(disclosureRow, '应存在对应的 disclosure row')
  assert.equal(disclosureRow.getAttribute('aria-expanded'), 'false')
  fireEvent.keyDown(jumpBtn, { key: 'Enter' })
  fireEvent.keyDown(jumpBtn, { key: ' ' })
  assert.equal(disclosureRow.getAttribute('aria-expanded'), 'false', '在跳转按钮上按 Enter/Space 不得切换 disclosure 展开态')

  fireEvent.click(jumpBtn)
  assert.deepEqual(openedMembers, [['lead-1', 'm1']])
})

test('BUG-475 ResearchStatusTitle：切会话立即复位 hitl、切 zh↔en 标题实时刷新且 index.ts 声明 locale', async () => {
  const indexSource = readFileSync(join(ROOT, 'packages/deep-research-pack/src/client/index.ts'), 'utf8')
  const titleRegIdx = indexSource.indexOf('RESEARCH_TITLE_SLOT, () => [')
  assert.ok(titleRegIdx >= 0, '找不到 RESEARCH_TITLE_SLOT 注册块')
  const titleRegSlice = indexSource.slice(titleRegIdx, titleRegIdx + 360)
  assert.match(titleRegSlice, /locale:\s*'deepResearchPack'/, 'ResearchStatusTitle 注册必须声明 locale: deepResearchPack')
  assert.doesNotMatch(titleRegSlice, /labels:\s*\{/, 'ResearchStatusTitle 注册不得在 inject 中静态求值 labels')

  const ctrl = makeStreamController()
  const follow = (target, signal) => ctrl.follow(target, signal)
  const view = render(createElement(ResearchStatusTitle, { sessionId: 's1', follow, t: tZh }))
  await act(async () => {
    ctrl.emitHistory('s1', [toolCall({ name: 'ask_user_question', callId: 'c1', arguments: { questions: [] } })])
    await flushMicrotasks(10)
  })
  assert.equal(view.container.textContent, tZh('tabStatusPending'))

  // 切英文 locale：不重连流，文案立即切为英文 pending
  const callsBeforeLocale = ctrl.calls.length
  view.rerender(createElement(ResearchStatusTitle, { sessionId: 's1', follow, t: tEn }))
  assert.equal(view.container.textContent, tEn('tabStatusPending'))
  assert.equal(ctrl.calls.length, callsBeforeLocale, '切换 t 不得重连活标题 follow 流')

  // 切到空会话 / 新会话：立即复位为 idle（不残留上一会话的 pending）
  view.rerender(createElement(ResearchStatusTitle, { sessionId: undefined, follow, t: tEn }))
  assert.equal(view.container.textContent, tEn('tabStatus'))

  view.rerender(createElement(ResearchStatusTitle, { sessionId: 's2', follow, t: tZh }))
  assert.equal(view.container.textContent, tZh('tabStatus'))
})

test('BUG-475 useStatusFeed / useMemberActivity：切换 t 不重连 follow、不重扫目录、不劫持右栏，文案实时切换', async () => {
  const ctrl = makeStreamController()
  let followCalls = 0
  let revealCount = 0
  const run = makeMaliciousRunSource({
    tree: {
      drt_alpha: { 'question.md': '# 主题\n\n真实研究问题\n' },
    },
  })
  const subagentCatalog = [
    { id: 'm1', createdAt: 1000, mode: 'continuable', name: 'Scout-1', label: '宽搜来源' },
  ]
  const statuses = new Map([['m1', { running: true }]])
  const follow = (target, signal) => {
    followCalls += 1
    return ctrl.follow(target, signal)
  }
  const revealStatusTab = () => { revealCount += 1 }
  const runSource = () => run.source
  const useSessions = (selector) => selector({
    byId: { m1: { running: true } },
    projectionsBySession: { s1: { values: { subagentCatalog } } },
  })
  const useSessionStatus = (selector) => selector(statuses)

  let latestFeed
  const baseProps = makeBaseProps({
    sessionId: 's1',
    t: tZh,
    follow,
    runSource,
    revealStatusTab,
    useSessions,
    useSessionStatus,
  })
  const view = render(createElement(Harness, { props: baseProps, onFeed: (f) => { latestFeed = f } }))

  await act(async () => {
    ctrl.emitHistory('s1', [
      toolCall({ name: 'write', arguments: { path: 'drt_alpha/question.md' } }),
      toolCall({ name: 'web_search', callId: 'ws-lead', arguments: { queries: ['alpha'] } }),
      toolCall({ name: 'ask_user_question', callId: 'q1', arguments: { questions: [] } }),
    ])
    ctrl.emitHistory('subagent:s1:m1:unknown', [
      toolCall({ name: 'web_search', callId: 'ws-m1', arguments: { queries: ['beta'] } }),
    ])
    await flushMicrotasks(20)
  })
  await act(async () => {
    await flushMicrotasks(25)
  })

  assert.equal(revealCount, 1)
  assert.equal(latestFeed.rows[0]?.text, tZh('activitySearch', { queries: 'alpha' }))
  assert.equal(latestFeed.memberSummaries.m1?.rows[0]?.text, tZh('activitySearch', { queries: 'beta' }))
  assert.equal(latestFeed.face?.steps[0]?.label, tZh('stepQuestion'))

  const followCallsBefore = followCalls
  const ioCallsBefore = run.calls.length
  const leadSignal = ctrl.recordOf('s1').signal
  const memberSignal = ctrl.recordOf('subagent:s1:m1:unknown').signal

  // 切换 locale t（zh → en）
  await act(async () => {
    view.rerender(createElement(Harness, { props: { ...baseProps, t: tEn }, onFeed: (f) => { latestFeed = f } }))
    await flushMicrotasks(15)
  })

  assert.equal(followCalls, followCallsBefore, '切换 t 绝不得重连主/队员 follow 流')
  assert.equal(leadSignal.aborted, false, '切换 t 绝不得 abort 主流')
  assert.equal(memberSignal.aborted, false, '切换 t 绝不得 abort 队员流')
  assert.equal(run.calls.length, ioCallsBefore, '切换 t 绝不得重扫 bundle 磁盘')
  assert.equal(revealCount, 1, '切换 t 绝不得再次调用 revealStatusTab 劫持右栏')
  assert.equal(latestFeed.rows[0]?.text, tEn('activitySearch', { queries: 'alpha' }), '活动行应随新 t 投影')
  assert.equal(latestFeed.memberSummaries.m1?.rows[0]?.text, tEn('activitySearch', { queries: 'beta' }), '队员动态行应随新 t 投影')
  assert.equal(latestFeed.face?.steps[0]?.label, tEn('stepQuestion'), '步骤条文案应随新 t 投影')
})

test('BUG-475 Focus Hero 与 danglingReceipt：v2 HITL2 优先展示审阅终稿按钮；final/ 读失败不误报 danglingReceipt', async () => {
  const ctrl = makeStreamController()
  const openedPaths = []
  const run = makeMaliciousRunSource({
    tree: {
      drt_v2: {
        'question.md': '# Question\n\nReal body\n',
        'final.md': '# Draft v2\n\nUpdated body for HITL2\n',
        final: { 'v1.md': '# Delivered v1\n\nOld v1\n' },
        'delivered.json': JSON.stringify({
          version: 1,
          slug: 'drt_v2',
          acceptedAt: '2026-11-28T00:00:00Z',
          gate: { status: 'PASS', exit: 0 },
          final: { version: 1, sha256: 'abc' },
          present: { path: 'drt_v2/final/v1.md', version: 1, callId: 'c-v1' },
        }),
      },
    },
  })
  const view = render(createElement(ResearchStatusTab, makeBaseProps({
    sessionId: 's-v2',
    follow: (target, signal) => ctrl.follow(target, signal),
    runSource: () => run.source,
    openFinal: (_sid, path) => { openedPaths.push(path) },
  })))

  await act(async () => {
    ctrl.emitHistory('s-v2', [
      toolCall({ name: 'write', arguments: { path: 'drt_v2/question.md' } }),
      toolCall({ name: 'present', callId: 'c-v1', arguments: { files: [{ path: 'drt_v2/final/v1.md' }] } }),
      toolCall({ name: 'ask_user_question', callId: 'c-hitl2', arguments: { questions: [{ id: 'hitl2_delivery', header: '交付审阅' }] } }),
    ])
    await flushMicrotasks(20)
  })
  await flushUi(act)

  const reviewBtn = view.container.querySelector('[data-testid="status-hero-review-final"]')
  assert.ok(reviewBtn, 'v2 HITL2 已有旧 v1 delivery 时，Focus Hero 必须优先展示 status-hero-review-final')
  assert.equal(view.container.querySelector('[data-testid="status-hero-open-final"]'), null, 'v2 HITL2 不得把主按钮指回旧 v1 delivery')
  fireEvent.click(reviewBtn)
  assert.deepEqual(openedPaths, ['drt_v2/final.md'])

  // final/ 目录临时不可读：danglingReceipt 必须为 false（不得同时报目录不可读与悬空回执）
  const ctrl2 = makeStreamController()
  const badFinalRun = makeMaliciousRunSource({
    tree: {
      drt_err: {
        'question.md': '# Q\n\nBody\n',
        final: { 'v1.md': '# v1\n\nBody\n' },
        'delivered.json': JSON.stringify({
          version: 1,
          slug: 'drt_err',
          acceptedAt: '2026-11-28T00:00:00Z',
          gate: { status: 'PASS', exit: 0 },
          final: { version: 1, sha256: 'abc' },
          present: { path: 'drt_err/final/v1.md', version: 1, callId: 'c-v1' },
        }),
      },
    },
    dirFaults: { 'drt_err/final': 'unreadable' },
  })
  let feed2
  render(createElement(Harness, {
    props: makeBaseProps({
      sessionId: 's-err',
      follow: (target, signal) => ctrl2.follow(target, signal),
      runSource: () => badFinalRun.source,
    }),
    onFeed: (f) => { feed2 = f },
  }))
  await act(async () => {
    ctrl2.emitHistory('s-err', [toolCall({ name: 'write', arguments: { path: 'drt_err/question.md' } })])
    await flushMicrotasks(20)
  })
  assert.equal(feed2.reads.final, 'unreadable')
  assert.equal(feed2.receiptDangling, false, 'final/ 读取失败时不得将空列表折成 danglingReceipt')
})

test('EXP-029/030 useStatusFeed：切过未观察会话不沿用旧 wasObservingRef，首帧不拿新 sid 扫旧 slug', async () => {
  const ctrl = makeStreamController()
  let revealCount = 0
  const listed = []
  const run = makeMaliciousRunSource({ tree: { drt_old: { 'question.md': '# Q\n\nBody\n' } } })
  const baseProps = makeBaseProps({
    sessionId: 's-obs',
    follow: (target, signal) => ctrl.follow(target, signal),
    revealStatusTab: () => { revealCount += 1 },
    runSource: (sid) => ({
      ...run.source,
      list: async (path, opts) => { listed.push({ sid, path }); return run.source.list(path, opts) },
    }),
  })
  const view = render(createElement(Harness, { props: baseProps, onFeed: () => {} }))
  await act(async () => {
    ctrl.emitHistory('s-obs', [toolCall({ name: 'write_file', arguments: { path: 'drt_old/question.md' } })])
    await flushMicrotasks(15)
  })
  listed.length = 0

  await act(async () => {
    view.rerender(createElement(Harness, { props: { ...baseProps, sessionId: 's-unobs' }, onFeed: () => {} }))
    await flushMicrotasks()
  })
  assert.equal(
    listed.some((item) => item.sid === 's-unobs' && String(item.path).includes('drt_old')),
    false,
    '切到 s-unobs 首帧不得用新 sid 扫描旧 drt_old',
  )
  assert.equal(revealCount, 1, '从正被观察的 s-obs 切到 s-unobs 触发 1 次 revealStatusTab')

  // s-unobs 保持未发射/未观察；再切到 s-third 时不得重复沿用 s-obs 的 wasObservingRef
  await act(async () => {
    view.rerender(createElement(Harness, { props: { ...baseProps, sessionId: 's-third' }, onFeed: () => {} }))
    await flushMicrotasks()
  })
  assert.equal(revealCount, 1, '从从未观察到的 s-unobs 切到 s-third 不得误触发 revealStatusTab')
})

// 负例留证 2026-12-03：BUG-512 / BUG-513——未接 delivered 给 deriveSteps 且未接入 status-receipt-retry / retrying / signal.aborted 守卫前，查询 [data-testid="status-receipt-retry"] 为 null 且过期扫描会覆写状态（exit 1）。
test('BUG-512 / BUG-513 ResearchStatusTab：交付后轨道 final 为 done；重试有在途态、结果反馈且屏蔽过期扫描覆写', async () => {
  const ctrl = makeStreamController()
  let receiptText = '{bad json'
  let pendingGate = null
  const baseFiles = {
    'question.md': '# Q\n\n研究问题正文\n',
    'leads.md': '# Leads\n\n- 线索一\n',
    'findings.md': '# Findings\n\n结论依据\n',
    'review.md': '## readiness（终局）: PASS\n',
    'review/readiness.json': JSON.stringify({
      version: 2, readiness: 'PASS', conditional: false, round: 1,
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
    }),
    'final.md': '# Draft\n\n终稿正文\n',
    'final/v1.md': '# Final v1\n\n终稿 v1\n',
  }
  const source = {
    async list(dir) {
      if (dir === 'drt_retry') {
        return {
          ok: true,
          value: [
            { name: 'question.md', type: 'file' },
            { name: 'leads.md', type: 'file' },
            { name: 'findings.md', type: 'file' },
            { name: 'review.md', type: 'file' },
            { name: 'review', type: 'directory' },
            { name: 'final.md', type: 'file' },
            { name: 'final', type: 'directory' },
            { name: 'delivered.json', type: 'file' },
          ],
        }
      }
      if (dir === 'drt_retry/review') return { ok: true, value: [{ name: 'readiness.json', type: 'file' }] }
      if (dir === 'drt_retry/final') return { ok: true, value: [{ name: 'v1.md', type: 'file' }] }
      if (dir === 'drt_retry/evidence') return { ok: true, value: [] }
      return { ok: false, reason: 'missing' }
    },
    async read(path) {
      if (path === 'drt_retry/delivered.json') {
        if (pendingGate !== null) {
          const text = await pendingGate.promise
          return { ok: true, value: { text, lines: 1, eof: true } }
        }
        return { ok: true, value: { text: receiptText, lines: 1, eof: true } }
      }
      const rel = path.replace(/^drt_retry\//, '')
      if (rel in baseFiles) return { ok: true, value: { text: baseFiles[rel], lines: 5, eof: true } }
      return { ok: false, reason: 'missing' }
    },
    async version() { return { ok: true, value: '1' } },
  }

  const follow = (target, signal) => ctrl.follow(target, signal)
  const baseProps = makeBaseProps({
    sessionId: 's-retry',
    follow,
    runSource: () => source,
  })
  const view = render(createElement(ResearchStatusTab, baseProps))

  await act(async () => {
    ctrl.emitHistory('s-retry', [toolCall({ name: 'write', arguments: { path: 'drt_retry/question.md' } })])
    await flushMicrotasks(25)
  })
  await flushUi(act)

  // 未交付前：有 final.md 草稿但回执不合法 → final 步仍为 current，且报回执不合法
  assert.match(view.container.textContent ?? '', /交付回执不合法/)
  assert.equal(view.container.querySelector('[data-step-key="final"]')?.getAttribute('data-step-state'), 'current')

  // 第 1 次重试（挂起扫描以检验在途态；完成后回执仍不合法，必须有明确结果反馈）
  let resolveGate1
  pendingGate = { promise: new Promise((resolve) => { resolveGate1 = resolve }) }
  const retryBtn = view.container.querySelector('[data-testid="status-receipt-retry"]')
  assert.ok(retryBtn, '回执报错旁必须有可定位的重试按钮')
  fireEvent.click(retryBtn)
  await act(async () => { await flushMicrotasks(5) })
  assert.equal(retryBtn.disabled, true, '重试扫描进行中按钮应禁用并显式呈现在途态')
  assert.match(view.container.textContent ?? '', /重试中/)

  pendingGate = null
  resolveGate1('{still bad')
  await act(async () => { await flushMicrotasks(25) })
  await flushUi(act)
  assert.match(view.container.textContent ?? '', /已重新扫描：交付回执仍不合法/, '重扫后结果未变也必须给出明确完成反馈')

  // 先以 read 绑定发起慢扫描并切到 write 绑定触发 abort 重扫；慢扫描晚归旧内容不得覆盖新扫描的已交付态
  let resolveStale
  const stalePromise = new Promise((resolve) => { resolveStale = resolve })
  pendingGate = { promise: stalePromise }
  await act(async () => {
    ctrl.emitHistory('s-retry', [toolCall({ name: 'read', arguments: { path: 'drt_retry/question.md' } })])
    await flushMicrotasks(25)
  })

  pendingGate = null
  receiptText = JSON.stringify({
    version: 1,
    slug: 'drt_retry',
    acceptedAt: '2026-12-03T00:00:00Z',
    gate: { status: 'PASS' },
    present: { path: 'drt_retry/final/v1.md', version: 1 },
    final: { version: 1 },
  })
  await act(async () => {
    ctrl.emitHistory('s-retry', [toolCall({ name: 'write', arguments: { path: 'drt_retry/question.md' } })])
    await flushMicrotasks(25)
  })
  await flushUi(act)
  assert.equal(view.container.querySelector('[data-testid="status-delivered-badge"]') !== null, true)
  assert.equal(view.container.querySelector('[data-step-key="final"]')?.getAttribute('data-step-state'), 'done')

  // 故意让被 abort 的旧扫描晚归并带回旧坏 JSON：绝不能把页面覆写回 invalid
  await act(async () => {
    resolveStale('{stale invalid json')
    await flushMicrotasks(25)
  })
  await flushUi(act)
  assert.equal(view.container.querySelector('[data-testid="status-delivered-badge"]') !== null, true, '被 abort 的旧扫描晚归不得覆写最新已交付结果')
  assert.doesNotMatch(view.container.textContent ?? '', /交付回执不合法/)

  // 再将回执置回坏 JSON 后重扫，随后修好回执并点击重试，确认拿到「已确认交付」反馈
  receiptText = '{bad again'
  await act(async () => {
    view.rerender(createElement(ResearchStatusTab, {
      ...baseProps,
      runSource: () => ({ ...source }),
    }))
    await flushMicrotasks(25)
  })
  await flushUi(act)
  assert.match(view.container.textContent ?? '', /交付回执不合法/)

  receiptText = JSON.stringify({
    version: 1,
    slug: 'drt_retry',
    acceptedAt: '2026-12-03T00:00:00Z',
    gate: { status: 'PASS' },
    present: { path: 'drt_retry/final/v1.md', version: 1 },
    final: { version: 1 },
  })
  fireEvent.click(view.container.querySelector('[data-testid="status-receipt-retry"]'))
  await act(async () => { await flushMicrotasks(25) })
  await flushUi(act)
  assert.equal(view.container.querySelector('[data-testid="status-delivered-badge"]') !== null, true)
  assert.equal(view.container.querySelector('[data-step-key="final"]')?.getAttribute('data-step-state'), 'done')
  assert.match(view.container.textContent ?? '', /已重新扫描：已确认交付/)
})

// 负例留证 2026-12-05：BUG-601——useStatusFeed 对 latestFinalDelivery 不按当前 boundSlug 截断，
// 且在 v2 rerun 进行中继续复用旧 delivered=true，导致切换新 run 或 v2 rerun 崩溃时仍亮假绿「delivered」并压制停摆横幅。
// 红配方：去掉 boundSlug 隔离与 rerun-in-progress 对 delivery 的抑制 → 下面两场景均误判 focusPhase=delivered 且吞掉停摆横幅。
test('BUG-601 ResearchStatusTab：跨 run 切换与 v2 rerun 进行中不得延续旧交付态压制停摆报错', async () => {
  const oldTs = Date.now() - 40 * 60_000
  const run = makeMaliciousRunSource({
    tree: {
      drt_run1: { 'question.md': '# R1\n\nOld\n', final: { 'v1.md': '# v1\n\nOld\n' } },
      drt_run2: { 'question.md': '# R2\n\nNew\n' },
      drt_v2_rerun: {
        'question.md': '# Rerun\n> rerun: v2 · evidence-expansion · 2026-12-04 · 触发：补证据\n\nBody\n',
        'leads.md': '# L\n\n- L1\n',
        evidence: { 'e1.md': '# E\n\nBody\n' },
        'findings.md': '# F\n\nBody\n',
        'review.md': '# R\nreadiness: PASS\n',
        'final.md': '# Draft\n\nDraft\n',
        final: { 'v1.md': '# v1\n\nBody\n' },
        'delivered.json': JSON.stringify({ version: 1, slug: 'drt_v2_rerun', acceptedAt: '2026-12-01T00:00:00Z', gate: { status: 'PASS', exit: 0 }, final: { version: 1 }, present: { path: 'drt_v2_rerun/final/v1.md', version: 1, callId: 'c1' } }),
      },
    },
  })

  // 场景A：从已交付 drt_run1 切换到 drt_run2 并停摆报错 provider 500
  const openedA = []
  const viewA = render(createElement(ResearchStatusTab, {
    ...makeBaseProps({
      sessionId: 's-601-a',
      openFinal: (s, p) => { openedA.push([s, p]) },
      follow: (_t, signal) => ({
        async *[Symbol.asyncIterator]() {
          yield {
            kind: 'history',
            events: [
              { type: 'tool/call', seq: 1, time: oldTs - 5000, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_run1/question.md' } } },
              { type: 'deliverables/presented', seq: 2, time: oldTs - 4000, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_run1/final/v1.md' }] } },
              { type: 'turn/start', seq: 3, time: oldTs - 1000, data: { turn: 2 } },
              { type: 'tool/call', seq: 4, time: oldTs - 500, data: { name: 'write', callId: 'w2', arguments: { file_path: 'drt_run2/question.md' } } },
              { type: 'turn/end', seq: 5, time: oldTs, data: { turn: 2, reason: { kind: 'error', error: { message: 'provider 500', code: 'UPSTREAM' } } } },
            ],
          }
          await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
        },
      }),
      runSource: () => run.source,
    }),
  }))
  await flushUi(act)
  assert.notEqual(viewA.container.querySelector('[data-testid="research-focus-hero"]')?.getAttribute('data-focus-phase'), 'delivered', '切换 drt_run2 后不得继承 drt_run1 delivered 态')
  assert.match(viewA.container.textContent ?? '', /provider 500/, 'provider 500 停摆横幅必须显现')
  viewA.unmount()

  // 场景B：drt_v2_rerun 有 v1 回执但正在跑 v2 rerun 且崩溃 → 不能报 delivered/done，须显露 v2 crashed 横幅
  const viewB = render(createElement(ResearchStatusTab, {
    ...makeBaseProps({
      sessionId: 's-601-b',
      follow: (_t, signal) => ({
        async *[Symbol.asyncIterator]() {
          yield {
            kind: 'history',
            events: [
              { type: 'tool/call', seq: 1, time: oldTs - 2000, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_v2_rerun/question.md' } } },
              { type: 'turn/start', seq: 2, time: oldTs - 1000, data: { turn: 2 } },
              { type: 'turn/end', seq: 3, time: oldTs, data: { turn: 2, reason: { kind: 'error', error: { message: 'v2 crashed', code: 'UPSTREAM' } } } },
            ],
          }
          await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
        },
      }),
      runSource: () => run.source,
    }),
  }))
  await flushUi(act)
  assert.notEqual(viewB.container.querySelector('[data-testid="research-focus-hero"]')?.getAttribute('data-focus-phase'), 'delivered')
  assert.notEqual(viewB.container.querySelector('[data-step-key="final"]')?.getAttribute('data-step-state'), 'done')
  assert.match(viewB.container.textContent ?? '', /v2 crashed/, 'v2 rerun 停摆错误横幅不得被旧 v1 回执压制')
  viewB.unmount()
})

// 负例留证 2026-12-05：BUG-603——useStatusFeed 计算 stepInputs.final 只看 finalBody ? 'present' : 'absent'，
// 当 drt_x/final.md 发生 unreadable 或 empty 读故障时误渲染 pending 而非 unknown。
// 红配方：final 步骤忽略 finalBodyIssue → finalStep data-step-state='pending' 红。
test('BUG-603 ResearchStatusTab：final.md unreadable 或空文件时步骤条 final 须呈 unknown（而非 pending）', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_x: { 'question.md': '# Q\n\nBody\n', 'leads.md': '# L\n\nBody\n', evidence: { 'e1.md': '# E\n\nBody\n' }, 'findings.md': '# F\n\nBody\n', 'review.md': '# R\nreadiness: PASS\n', 'final.md': '' } },
    readFaults: { 'drt_x/final.md': 'unreadable' },
  })
  const view = render(createElement(ResearchStatusTab, {
    ...makeBaseProps({
      sessionId: 's-603',
      follow: (_t, signal) => ({
        async *[Symbol.asyncIterator]() {
          yield { kind: 'history', events: [{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_x/question.md' } } }] }
          await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
        },
      }),
      runSource: () => run.source,
    }),
  }))
  await flushUi(act)
  assert.equal(view.container.querySelector('[data-step-key="final"]')?.getAttribute('data-step-state'), 'unknown', 'final.md unreadable 时不得静默呈 pending')
  view.unmount()
})

test('0.2.2 subagentCatalog：external 成员不发起 follow；subagent/not-found 静默降级；意外传输错误仍报 console.error', async () => {
  const followed = []
  const errors = []
  const origError = console.error
  console.error = (...args) => { errors.push(args.map(String).join(' ')) }
  try {
    const view = render(createElement(Harness, {
      props: makeBaseProps({
        sessionId: 'lead-ext',
        useSessions: (selector) => selector({
          byId: {},
          projectionsBySession: {
            'lead-ext': {
              values: {
                subagentCatalog: [
                  { id: 'ext-1', createdAt: 1, mode: 'external', name: 'ext-worker' },
                  { id: 'gone-1', createdAt: 2, mode: 'continuable', name: 'scout-gone', label: 'gone' },
                  { id: 'boom-1', createdAt: 3, mode: 'continuable', name: 'analyst-boom', label: 'boom' },
                ],
              },
            },
          },
        }),
        follow: (target, signal) => ({
          async *[Symbol.asyncIterator]() {
            const key = typeof target === 'string' ? target : target.childSessionId
            followed.push(key)
            if (key === 'gone-1') {
              const err = new Error('subagent is unavailable')
              Object.assign(err, { code: 'subagent/not-found' })
              throw err
            }
            if (key === 'boom-1') {
              throw new Error('transport exploded')
            }
            await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
          },
        }),
      }),
      onFeed: () => {},
    }))
    await flushUi(act)
    assert.equal(followed.includes('ext-1'), false, 'external 子代理不得发起 follow')
    assert.equal(followed.includes('gone-1'), true)
    assert.equal(followed.includes('boom-1'), true)
    assert.equal(errors.some((e) => e.includes('gone-1')), false, 'subagent/not-found 属预期不可达，不得刷 console.error')
    assert.equal(errors.some((e) => e.includes('boom-1') && e.includes('transport exploded')), true, '非预期传输故障仍必须报 console.error')
    view.unmount()
  } finally {
    console.error = origError
  }
})

// 负例留证 2026-12-07：BUG-711——外部子代理（mode='external'）在 StatusActivitySection 仍渲染本地子会话跳转按钮；红配方：去掉 StatusActivitySection 的 canOpenMemberSession 过滤 → BUG-711 用例红。
test('BUG-711 StatusActivitySection：外部子代理（mode="external"）不得渲染本地子会话跳转按钮', async () => {
  const { StatusActivitySection } = await import('../../../../packages/deep-research-pack/src/client/research-status/StatusActivitySection.tsx')
  const statusView = render(createElement(StatusActivitySection, /** @type {any} */ ({
    observedSessionId: 'lead-1',
    rows: [],
    activityDotState: 'ongoing',
    activityRunning: true,
    members: [
      { id: 'ext-1', name: 'external-scout', phase: 'active', running: true, mode: 'external' },
      { id: 'loc-1', name: 'local-scout', phase: 'active', running: true, mode: 'continuable' },
    ],
    memberSummaries: {},
    openMember: () => {},
    t: tZh,
  })))
  try {
    const jumpBtns = [...statusView.container.querySelectorAll('[data-testid="status-open-member"]')]
    assert.equal(jumpBtns.length, 1, 'BUG-711：external 子代理不得渲染 status-open-member 按钮')
    assert.match(jumpBtns[0]?.getAttribute('aria-label') ?? '', /local-scout/)
  } finally {
    statusView.unmount()
  }
})
