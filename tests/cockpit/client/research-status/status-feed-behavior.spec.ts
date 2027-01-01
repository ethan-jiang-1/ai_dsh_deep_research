// status-feed-behavior.spec.ts — useStatusFeed 与 useMemberActivity 的 JSDOM/React 行为测试。
//
// 归属：住 client/research-status/，只直接 import src/client/research-status/* 与根 locales.ts。
// 覆盖边界：会话切换异步竞态隔离、30s 轮询与停摆计时推进、retry() 恢复、HITL false→true 单次
// revealStatusTab 触发，以及 teammate subagent 地址格式与卸载 abort 清理。
//
// 红证：去掉 useStatusFeed 会话复位（BUG-117）/ stopped 守卫 / setInterval(30_000) /
// follow subagent 父地址 → 本文件对应测试当场红。
import { afterEach, onTestFinished, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionProjectionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import {
  ResearchStatusTab,
  ResearchStatusTitle,
  type FollowTarget,
  type JournalFrame,
  type ResearchStatusTabProps,
} from '../../../../packages/deep-research-pack/src/client/research-status/index.ts'
import { useStatusFeed, type StatusFeed } from '../../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts'
import { useMemberActivity } from '../../../../packages/deep-research-pack/src/client/research-status/useMemberActivity.ts'
import type { MemberActivitySummary } from '../../../../packages/deep-research-pack/src/lib/events/member-activity.ts'
import type { Entry, Outcome, Page, RunSource } from '../../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { sha256HexOfText } from '../../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { interpolate } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import { toolCall, toolResult } from '../../../fixtures/events.ts'
import { createDeferred, flushMicrotasks, flushUi, loadRtl, makeMaliciousRunSource } from '../../client-dom-helpers.ts'
import {
  makeGlobalStandardProps,
  makeInputActions,
  makeInputState,
  makePackTranslator,
  makeResearchHeaderPillProps,
  makeResearchStatusTabProps,
  makeSelectorHook,
  makeSessionListState,
  makeSessionProjectionSnapshot,
  makeSessionSnapshot,
  makeSessionStandardProps,
  makeSessionStatus,
  makeSessionStatusSnapshot,
  makeSessionSummary,
  makeSidebarRightTabInfo,
} from '../../client-fixture-helpers.ts'

const { render, act, cleanup, fireEvent } = await loadRtl()

function selectorHookOf<T>(value: T): SnapshotSelectorHook<T> {
  return <S>(sel: (s: T) => S): S => sel(value)
}

const makeUiTranslator = (table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> =>
  (key, params) => interpolate(String(table[key]), params)

const tZh = makeUiTranslator(zh)
const tEn = makeUiTranslator(en)

afterEach(() => {
  cleanup()
})

interface StreamEntry {
  readonly target: FollowTarget
  readonly signal: AbortSignal
  onFrame(frame: JournalFrame): void
  onError(err: unknown): void
}

function makeStreamController() {
  const streams = new Map<string, StreamEntry>()
  return {
    get calls(): string[] {
      return [...streams.keys()]
    },
    emitHistory(key: string, events: readonly unknown[]): void {
      streams.get(key)?.onFrame({ kind: 'history', events })
    },
    fail(key: string, err: unknown): void {
      streams.get(key)?.onError(err)
    },
    follow(target: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> {
      const key = typeof target === 'string'
        ? target
        : `${target.kind}:${target.parentSessionId}:${target.childSessionId}:${target.mode}`
      const queue: JournalFrame[] = []
      let waiting: {
        resolve: (res: IteratorResult<JournalFrame, void>) => void
        reject: (err: unknown) => void
      } | null = null
      let error: unknown = null
      const entry: StreamEntry = {
        target,
        signal,
        onFrame(frame: JournalFrame): void {
          if (waiting) {
            const w = waiting
            waiting = null
            w.resolve({ value: frame, done: false })
          } else {
            queue.push(frame)
          }
        },
        onError(err: unknown): void {
          error = err
          if (waiting) {
            const w = waiting
            waiting = null
            w.reject(err)
          }
        },
      }
      streams.set(key, entry)
      async function* iterate(): AsyncGenerator<JournalFrame> {
        while (true) {
          if (error) throw error
          if (queue.length > 0) {
            const nextFrame = queue.shift()
            if (nextFrame !== undefined) yield nextFrame
            continue
          }
          if (signal.aborted) return
          const nextRes = await new Promise<IteratorResult<JournalFrame, void>>((resolve, reject) => {
            waiting = { resolve, reject }
            signal.addEventListener('abort', () => {
              if (waiting) {
                waiting = null
                resolve({ value: undefined, done: true })
              }
            }, { once: true })
          })
          if (nextRes.done) return
          yield nextRes.value
        }
      }
      return iterate()
    },
    recordOf(key: string): StreamEntry | undefined {
      return streams.get(key)
    },
  }
}

function Harness({ props, onFeed }: { readonly props: ResearchStatusTabProps; readonly onFeed: (feed: StatusFeed) => void }) {
  const feed = useStatusFeed(props)
  onFeed(feed)
  return createElement('div', { 'data-settled': String(feed.scanSettled) }, feed.face?.questionLine ?? 'none')
}

function makeBaseProps(overrides: Partial<ResearchStatusTabProps> = {}): ResearchStatusTabProps {
  const defaultStream = makeStreamController()
  return makeResearchStatusTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useSession: makeSelectorHook(makeSessionSnapshot({ sessionId: SessionId('s1') })),
    useSessions: makeSelectorHook(makeSessionListState()),
    useSessionStatus: makeSelectorHook(makeSessionStatusSnapshot()),
    openFinal: () => {},
    revealStatusTab: () => {},
    follow: (target: FollowTarget, signal: AbortSignal) => defaultStream.follow(target, signal),
    runSource: () => makeMaliciousRunSource().source,
    useTabInfo: () => makeSidebarRightTabInfo({ tab: { visible: true } }),
    ...overrides,
  })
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

  const feedState: { current: StatusFeed | undefined } = { current: undefined }
  const props = makeBaseProps({
    sessionId: SessionId('s1'),
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    runSource: (sid: SessionId) => (sid === SessionId('s1') ? s1Source.source : s2Source.source),
  })

  const view = render(createElement(Harness, { props, onFeed: (f: StatusFeed) => { feedState.current = f } }))
  await act(async () => {
    ctrl.emitHistory('s1', [toolCall({ name: 'write_file', arguments: { path: 'drt_alpha/question.md' } })])
    await flushMicrotasks()
  })

  // 在 s1 仍在等待 drt_alpha list 期间切换到 s2
  await act(async () => {
    view.rerender(createElement(Harness, { props: { ...props, sessionId: SessionId('s2') }, onFeed: (f: StatusFeed) => { feedState.current = f } }))
    await flushMicrotasks()
  })

  const readFeed = (): StatusFeed => {
    assert.ok(feedState.current !== undefined)
    return feedState.current
  }

  const initialFeed = readFeed()
  assert.equal(initialFeed.trust.kind, 'unbound')
  assert.equal(initialFeed.face, null)

  await act(async () => {
    ctrl.emitHistory('s2', [toolCall({ name: 'write_file', arguments: { path: 'drt_beta/question.md' } })])
    await flushMicrotasks(15)
  })
  const boundFeed1 = readFeed()
  assert.ok(boundFeed1.trust.kind === 'bound')
  assert.equal(boundFeed1.trust.slug, 'beta')
  assert.equal(boundFeed1.face?.questionLine, '来自会话二的真实问题')

  // 现在才放行 s1 的陈旧慢读；s2 状态不得被 Alpha 覆盖
  await act(async () => {
    slowList.resolve()
    await flushMicrotasks(15)
  })
  const boundFeed2 = readFeed()
  assert.ok(boundFeed2.trust.kind === 'bound')
  assert.equal(boundFeed2.trust.slug, 'beta')
  assert.equal(boundFeed2.face?.questionLine, '来自会话二的真实问题')
})

test('useStatusFeed：30s 定时器重扫与停摆阈值推进 + retry() 从 unreadable 恢复', async () => {
  const startMs = 1_700_000_000_000
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], now: startMs })
  onTestFinished(() => { vi.useRealTimers() })

  const ctrl = makeStreamController()
  const run = makeMaliciousRunSource({
    tree: { drt_run1: { 'question.md': '# 研究\n\n有效研究正文\n' } },
    dirFaults: { drt_run1: 'unreadable' },
  })

  const feedState: { current: StatusFeed | undefined } = { current: undefined }
  const props = makeBaseProps({
    sessionId: SessionId('s1'),
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    runSource: () => run.source,
  })
  render(createElement(Harness, { props, onFeed: (f: StatusFeed) => { feedState.current = f } }))

  await act(async () => {
    ctrl.emitHistory('s1', [
      toolCall({ name: 'write_file', time: startMs - 29 * 60_000 - 40_000, arguments: { path: 'drt_run1/question.md' } }),
      { type: 'turn/end', time: startMs - 29 * 60_000 - 30_000, data: { error: 'boom' } },
    ])
    await flushMicrotasks(15)
  })

  assert.ok(feedState.current !== undefined)
  assert.equal(feedState.current.scanSettled, true)
  assert.equal(feedState.current.reads.bundle, 'unreadable')
  assert.equal(feedState.current.health?.stalled, false)

  // 修复故障并推进 30s：定时器既触发重扫（bundle ok），也推进 nowTick 使静默跨过 30min
  run.update({ dirFaults: {} })
  const callsBeforeTick = run.calls.length
  await act(async () => {
    vi.advanceTimersByTime(30_000)
    await flushMicrotasks(20)
  })
  assert.ok(run.calls.length > callsBeforeTick, '30s 定时器必须触发重扫')
  assert.ok(feedState.current !== undefined)
  assert.equal(feedState.current.reads.bundle, 'ok')
  assert.equal(feedState.current.health?.stalled, true)

  // 若再度变坏后再修好，调用 retry() 立即重扫恢复
  run.update({ dirFaults: { drt_run1: 'unreadable' } })
  const feedBeforeRetry1 = feedState.current
  await act(async () => {
    feedBeforeRetry1.retry()
    await flushMicrotasks(15)
  })
  assert.ok(feedState.current !== undefined)
  assert.equal(feedState.current.reads.bundle, 'unreadable')

  run.update({ dirFaults: {} })
  const feedBeforeRetry2 = feedState.current
  await act(async () => {
    feedBeforeRetry2.retry()
    await flushMicrotasks(15)
  })
  assert.ok(feedState.current !== undefined)
  assert.equal(feedState.current.reads.bundle, 'ok')
})

// 判据改写（V6.0 S4，issue 2026-12-09-v60-calm-return-experience）：挂起到达不再自动抢跳——
// 用户在读什么就留在哪里；信号 = 侧栏 HITL 卡 + 右栏胶囊 + 全屏终稿顶部提示。旧断言（单次触发 reveal）随 V5.5 铁律退役。
test('useStatusFeed：HITL false→true 不再自动 revealStatusTab（V6.0 S4 不打断）；已 pending 不重复动作', async () => {
  const ctrl = makeStreamController()
  let revealCount = 0
  const props = makeBaseProps({
    sessionId: SessionId('s1'),
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    revealStatusTab: () => { revealCount += 1 },
  })
  render(createElement(Harness, { props, onFeed: () => {} }))

  await act(async () => {
    ctrl.emitHistory('s1', [toolCall({ name: 'ask_user_question', callId: 'c1', arguments: { questions: [] } })])
    await flushMicrotasks()
  })
  assert.equal(revealCount, 0, 'V6.0 S4：挂起到达零抢跳')

  // 后续同在 pending 态的新事件同样零 revealStatusTab 调用
  await act(async () => {
    const s1Record = ctrl.recordOf('s1')
    assert.ok(s1Record !== undefined)
    s1Record.onFrame({ kind: 'event', event: { type: 'assistant/thinking', data: {} } })
    await flushMicrotasks()
  })
  assert.equal(revealCount, 0, 'V6.0 S4：pending 期间的新事件同样零抢跳')
})

test('useMemberActivity：teammate follow 必须携带持久 subagent 父地址并在卸载 abort', async () => {
  const ctrl = makeStreamController()
  let latestSummaries: Readonly<Record<string, MemberActivitySummary>> = {}
  function MemberHarness({ memberIds, sessionId }: { readonly memberIds: string; readonly sessionId: SessionId }) {
    useMemberActivity({
      memberIds,
      sessionId,
      follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
      t: tZh,
      setMemberSummaries: (next) => { latestSummaries = next },
    })
    return createElement('div')
  }

  const view = render(createElement(MemberHarness, { memberIds: 'm1,m2', sessionId: SessionId('lead-1') }))
  await flushUi(act)

  const m1Key = 'subagent:lead-1:m1:unknown'
  const m2Key = 'subagent:lead-1:m2:unknown'
  const m1Record = ctrl.recordOf(m1Key)
  const m2Record = ctrl.recordOf(m2Key)
  assert.ok(m1Record !== undefined, '必须使用 subagent 父地址 follow 队员 m1')
  assert.ok(m2Record !== undefined, '必须使用 subagent 父地址 follow 队员 m2')
  assert.equal(m1Record.signal.aborted, false)

  await act(async () => {
    ctrl.emitHistory(m1Key, [toolCall({ name: 'web_search', callId: 'ws-1', arguments: { queries: ['test query'] } })])
    await flushMicrotasks(15)
  })
  await flushUi(act)
  assert.equal(latestSummaries.m1?.searchCount, 1)

  view.unmount()
  assert.equal(m1Record.signal.aborted, true, '卸载后必须 abort 旧队员流')
  assert.equal(m2Record.signal.aborted, true, '卸载后必须 abort 旧队员流')
})

// 负例留证 2026-11-28：BUG-475——① memberJumpBtn 塞进 DisclosureRow.collapsedContent 导致 running 态双 DOM
// 且键盘 Enter/Space 触发折叠而非跳转；② ResearchStatusTitle 未在切会话时复位 hitl 且 index.ts 静态求值 labels
// 导致切语言冻结；③ useStatusFeed/useMemberActivity 把 t 放进 IO effect 依赖致切语重连流、重扫盘并劫持右栏；
// ④ Focus Hero 在 v2 HITL2 被旧 v1 delivery 挡住 statusReviewFinal，且 final/ 目录不可读误报 danglingReceipt。
test('BUG-475 ResearchStatusTab：running 队员仅渲染 1 枚跳转钮且置于 headerAccessory，键盘 Enter/Space 不折叠行', async () => {
  const ctrl = makeStreamController()
  const openedMembers: Array<[SessionId, SessionId]> = []
  const m1Id = SessionId('m1')
  const lead1Id = SessionId('lead-1')
  const subagentCatalog: NonNullable<SessionProjectionSnapshot['values']['subagentCatalog']> = [
    { id: m1Id, createdAt: 1000, mode: 'continuable', name: 'Scout-1', label: '宽搜来源' },
  ]
  const statuses: SessionStatusSnapshot = makeSessionStatusSnapshot([[m1Id, makeSessionStatus({ running: true })]])
  const props = makeBaseProps({
    sessionId: lead1Id,
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    useSessions: selectorHookOf(makeSessionListState({
      byId: { [m1Id]: makeSessionSummary({ id: m1Id, running: true }) },
      projectionsBySession: {
        [lead1Id]: makeSessionProjectionSnapshot({ values: { subagentCatalog } }),
      },
    })),
    useSessionStatus: selectorHookOf(statuses),
    openMember: (leadId: SessionId, memberId: SessionId) => { openedMembers.push([leadId, memberId]) },
  })

  const { container } = render(createElement(ResearchStatusTab, props))
  await flushUi(act)

  const jumpBtns = container.querySelectorAll('[data-testid="status-open-member"]')
  assert.equal(jumpBtns.length, 1, 'running 队员行不得因 TextShimmer 复制出 2 枚 status-open-member 按钮')
  const jumpBtn = jumpBtns[0]
  assert.ok(jumpBtn instanceof HTMLElement)
  assert.equal(jumpBtn.closest('[data-disclosure-row]'), null, 'status-open-member 必须位于 headerAccessory（在 data-disclosure-row 之外）')

  // 键盘 Enter/Space 在按钮上触发时不得冒泡折叠/展开 disclosure row
  const disclosureRow = jumpBtn.closest('[data-disclosure-header]')?.querySelector('[data-disclosure-row]')
  assert.ok(disclosureRow instanceof Element, '应存在对应的 disclosure row')
  assert.equal(disclosureRow.getAttribute('aria-expanded'), 'false')
  fireEvent.keyDown(jumpBtn, { key: 'Enter' })
  fireEvent.keyDown(jumpBtn, { key: ' ' })
  assert.equal(disclosureRow.getAttribute('aria-expanded'), 'false', '在跳转按钮上按 Enter/Space 不得切换 disclosure 展开态')

  fireEvent.click(jumpBtn)
  assert.deepEqual(openedMembers, [[lead1Id, m1Id]])
})

test('BUG-475 ResearchStatusTitle：切会话立即复位 hitl、切 zh↔en 标题实时刷新', async () => {
  // 注：apply.ts RESEARCH_TITLE_SLOT 的 locale: 'deepResearchPack' 与无静态 labels 已由 browser-plugin.spec.ts ① 直验真实 SlotRegistry。
  const ctrl = makeStreamController()
  const follow = (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal)
  type ResearchStatusTitleProps = Parameters<typeof ResearchStatusTitle>[0]
  const makeTitleProps = (overrides: { readonly sessionId?: SessionId; readonly t: TranslateNS<'deepResearchPack'> }): ResearchStatusTitleProps => {
    const sid = overrides.sessionId ?? SessionId('s-empty')
    return {
      ...makeGlobalStandardProps(),
      ...makeSessionStandardProps(sid, { useSession: makeSelectorHook(makeSessionSnapshot({ sessionId: sid })) }),
      follow,
      useTabInfo: () => makeSidebarRightTabInfo({ tab: { visible: true } }),
      ...(overrides.sessionId !== undefined ? { sessionId: overrides.sessionId } : {}),
      t: overrides.t,
    }
  }
  const view = render(createElement(ResearchStatusTitle, makeTitleProps({ sessionId: SessionId('s1'), t: tZh })))
  await act(async () => {
    ctrl.emitHistory('s1', [toolCall({ name: 'ask_user_question', callId: 'c1', arguments: { questions: [] } })])
    await flushMicrotasks(10)
  })
  assert.equal(view.container.textContent, tZh('tabStatusPending'))

  // 切英文 locale：不重连流，文案立即切为英文 pending
  const callsBeforeLocale = ctrl.calls.length
  view.rerender(createElement(ResearchStatusTitle, makeTitleProps({ sessionId: SessionId('s1'), t: tEn })))
  assert.equal(view.container.textContent, tEn('tabStatusPending'))
  assert.equal(ctrl.calls.length, callsBeforeLocale, '切换 t 不得重连活标题 follow 流')

  // 切到空会话 / 新会话：立即复位为 idle（不残留上一会话的 pending）
  view.rerender(createElement(ResearchStatusTitle, makeTitleProps({ t: tEn })))
  assert.equal(view.container.textContent, tEn('tabStatus'))

  view.rerender(createElement(ResearchStatusTitle, makeTitleProps({ sessionId: SessionId('s2'), t: tZh })))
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
  const s1Id = SessionId('s1')
  const m1Id = SessionId('m1')
  const subagentCatalog: NonNullable<SessionProjectionSnapshot['values']['subagentCatalog']> = [
    { id: m1Id, createdAt: 1000, mode: 'continuable', name: 'Scout-1', label: '宽搜来源' },
  ]
  const statuses: SessionStatusSnapshot = makeSessionStatusSnapshot([[m1Id, makeSessionStatus({ running: true })]])
  const follow = (target: FollowTarget, signal: AbortSignal) => {
    followCalls += 1
    return ctrl.follow(target, signal)
  }
  const revealStatusTab = () => { revealCount += 1 }
  const runSource = () => run.source
  const useSessions = selectorHookOf(makeSessionListState({
    byId: { [m1Id]: makeSessionSummary({ id: m1Id, running: true }) },
    projectionsBySession: {
      [s1Id]: makeSessionProjectionSnapshot({ values: { subagentCatalog } }),
    },
  }))
  const useSessionStatus = selectorHookOf(statuses)

  const feedState: { current: StatusFeed | undefined } = { current: undefined }
  const baseProps = makeBaseProps({
    sessionId: s1Id,
    t: tZh,
    follow,
    runSource,
    revealStatusTab,
    useSessions,
    useSessionStatus,
  })
  const view = render(createElement(Harness, { props: baseProps, onFeed: (f: StatusFeed) => { feedState.current = f } }))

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

  assert.equal(revealCount, 0, 'V6.0 S4：历史里已有挂起也不自动抢跳')
  assert.ok(feedState.current !== undefined)
  assert.equal(feedState.current.rows[0]?.text, tZh('activitySearch', { queries: 'alpha' }))
  assert.equal(feedState.current.memberSummaries.m1?.rows[0]?.text, tZh('activitySearch', { queries: 'beta' }))
  assert.equal(feedState.current.face?.steps[0]?.label, tZh('stepQuestion'))

  const followCallsBefore = followCalls
  const ioCallsBefore = run.calls.length
  const leadRecord = ctrl.recordOf('s1')
  const memberRecord = ctrl.recordOf('subagent:s1:m1:unknown')
  assert.ok(leadRecord !== undefined)
  assert.ok(memberRecord !== undefined)
  const leadSignal = leadRecord.signal
  const memberSignal = memberRecord.signal

  // 切换 locale t（zh → en）
  await act(async () => {
    view.rerender(createElement(Harness, { props: { ...baseProps, t: tEn }, onFeed: (f: StatusFeed) => { feedState.current = f } }))
    await flushMicrotasks(15)
  })

  assert.equal(followCalls, followCallsBefore, '切换 t 绝不得重连主/队员 follow 流')
  assert.equal(leadSignal.aborted, false, '切换 t 绝不得 abort 主流')
  assert.equal(memberSignal.aborted, false, '切换 t 绝不得 abort 队员流')
  assert.equal(run.calls.length, ioCallsBefore, '切换 t 绝不得重扫 bundle 磁盘')
  assert.equal(revealCount, 0, 'V6.0 S4：切换 t 期间同样零 revealStatusTab 调用（不打断）')
  assert.ok(feedState.current !== undefined)
  assert.equal(feedState.current.rows[0]?.text, tEn('activitySearch', { queries: 'alpha' }), '活动行应随新 t 投影')
  assert.equal(feedState.current.memberSummaries.m1?.rows[0]?.text, tEn('activitySearch', { queries: 'beta' }), '队员动态行应随新 t 投影')
  assert.equal(feedState.current.face?.steps[0]?.label, tEn('stepQuestion'), '步骤条文案应随新 t 投影')
})

test('BUG-475 Focus Hero 与 danglingReceipt：v2 HITL2 优先展示审阅终稿按钮；final/ 读失败不误报 danglingReceipt', async () => {
  const ctrl = makeStreamController()
  const openedPaths: string[] = []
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
    sessionId: SessionId('s-v2'),
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    runSource: () => run.source,
    openFinal: (_sid: SessionId, path: string) => { openedPaths.push(path) },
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
  assert.ok(reviewBtn instanceof Element, 'v2 HITL2 已有旧 v1 delivery 时，Focus Hero 必须优先展示 status-hero-review-final')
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
  const feed2State: { current: StatusFeed | undefined } = { current: undefined }
  render(createElement(Harness, {
    props: makeBaseProps({
      sessionId: SessionId('s-err'),
      follow: (target: FollowTarget, signal: AbortSignal) => ctrl2.follow(target, signal),
      runSource: () => badFinalRun.source,
    }),
    onFeed: (f: StatusFeed) => { feed2State.current = f },
  }))
  await act(async () => {
    ctrl2.emitHistory('s-err', [toolCall({ name: 'write', arguments: { path: 'drt_err/question.md' } })])
    await flushMicrotasks(20)
  })
  assert.ok(feed2State.current !== undefined)
  assert.equal(feed2State.current.reads.final, 'unreadable')
  assert.equal(feed2State.current.receiptDangling, false, 'final/ 读取失败时不得将空列表折成 danglingReceipt')
})

test('EXP-029/030 useStatusFeed：切过未观察会话不沿用旧 wasObservingRef，首帧不拿新 sid 扫旧 slug', async () => {
  const ctrl = makeStreamController()
  let revealCount = 0
  const listed: Array<{ readonly sid: SessionId; readonly path: string }> = []
  const run = makeMaliciousRunSource({ tree: { drt_old: { 'question.md': '# Q\n\nBody\n' } } })
  const baseProps = makeBaseProps({
    sessionId: SessionId('s-obs'),
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    revealStatusTab: () => { revealCount += 1 },
    runSource: (sid: SessionId): RunSource => ({
      ...run.source,
      list: async (path: string, opts?: { readonly signal?: AbortSignal }) => {
        listed.push({ sid, path })
        return run.source.list(path, opts)
      },
    }),
  })
  const view = render(createElement(Harness, { props: baseProps, onFeed: () => {} }))
  await act(async () => {
    ctrl.emitHistory('s-obs', [toolCall({ name: 'write_file', arguments: { path: 'drt_old/question.md' } })])
    await flushMicrotasks(15)
  })
  listed.length = 0

  await act(async () => {
    view.rerender(createElement(Harness, { props: { ...baseProps, sessionId: SessionId('s-unobs') }, onFeed: () => {} }))
    await flushMicrotasks()
  })
  assert.equal(
    listed.some(item => item.sid === SessionId('s-unobs') && item.path.includes('drt_old')),
    false,
    '切到 s-unobs 首帧不得用新 sid 扫描旧 drt_old',
  )
  assert.equal(revealCount, 1, '从正被观察的 s-obs 切到 s-unobs 触发 1 次 revealStatusTab')

  // s-unobs 保持未发射/未观察；再切到 s-third 时不得重复沿用 s-obs 的 wasObservingRef
  await act(async () => {
    view.rerender(createElement(Harness, { props: { ...baseProps, sessionId: SessionId('s-third') }, onFeed: () => {} }))
    await flushMicrotasks()
  })
  assert.equal(revealCount, 1, '从从未观察到的 s-unobs 切到 s-third 不得误触发 revealStatusTab')
})

// 负例留证 2026-12-03：BUG-512 / BUG-513——未接 delivered 给 deriveSteps 且未接入
// status-receipt-retry / retrying / signal.aborted 守卫前，查询 [data-testid="status-receipt-retry"] 为 null 且过期扫描会覆写状态（exit 1）。
test('BUG-512 / BUG-513 ResearchStatusTab：交付后轨道 final 为 done；重试有在途态、结果反馈且屏蔽过期扫描覆写', async () => {
  const ctrl = makeStreamController()
  let receiptText = '{bad json'
  const gateRef: { current: { readonly promise: Promise<string> } | null } = { current: null }
  const baseFiles: Readonly<Record<string, string>> = {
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
  const source: RunSource = {
    async list(dir: string): Promise<Outcome<readonly Entry[]>> {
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
    async read(path: string): Promise<Outcome<Page>> {
      if (path === 'drt_retry/delivered.json') {
        if (gateRef.current !== null) {
          const text = await gateRef.current.promise
          return { ok: true, value: { text, lines: 1, eof: true } }
        }
        return { ok: true, value: { text: receiptText, lines: 1, eof: true } }
      }
      const rel = path.replace(/^drt_retry\//, '')
      const fileText = baseFiles[rel]
      if (fileText !== undefined) return { ok: true, value: { text: fileText, lines: 5, eof: true } }
      return { ok: false, reason: 'missing' }
    },
    async version(): Promise<Outcome<string>> { return { ok: true, value: '1' } },
  }

  const follow = (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal)
  const baseProps = makeBaseProps({
    sessionId: SessionId('s-retry'),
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
  const gate1 = createDeferred<string>()
  gateRef.current = { promise: gate1.promise }
  const retryBtn = view.container.querySelector('[data-testid="status-receipt-retry"]')
  assert.ok(retryBtn instanceof HTMLButtonElement, '回执报错旁必须有可定位的重试按钮')
  fireEvent.click(retryBtn)
  await act(async () => { await flushMicrotasks(5) })
  assert.equal(retryBtn.disabled, true, '重试扫描进行中按钮应禁用并显式呈现在途态')
  assert.match(view.container.textContent ?? '', /重试中/)

  gateRef.current = null
  gate1.resolve('{still bad')
  await act(async () => { await flushMicrotasks(25) })
  await flushUi(act)
  assert.match(view.container.textContent ?? '', /已重新扫描：交付回执仍不合法/, '重扫后结果未变也必须给出明确完成反馈')

  // 先以 read 绑定发起慢扫描并切到 write 绑定触发 abort 重扫；慢扫描晚归旧内容不得覆盖新扫描的已交付态
  const staleGate = createDeferred<string>()
  gateRef.current = { promise: staleGate.promise }
  await act(async () => {
    ctrl.emitHistory('s-retry', [toolCall({ name: 'read', arguments: { path: 'drt_retry/question.md' } })])
    await flushMicrotasks(25)
  })

  gateRef.current = null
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
    staleGate.resolve('{stale invalid json')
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
  const retryBtnAfter = view.container.querySelector('[data-testid="status-receipt-retry"]')
  assert.ok(retryBtnAfter instanceof HTMLButtonElement)
  fireEvent.click(retryBtnAfter)
  await act(async () => { await flushMicrotasks(25) })
  await flushUi(act)
  assert.equal(view.container.querySelector('[data-testid="status-delivered-badge"]') !== null, true)
  assert.equal(view.container.querySelector('[data-step-key="final"]')?.getAttribute('data-step-state'), 'done')
  assert.match(view.container.textContent ?? '', /已重新扫描：已确认交付/)
})

test('dashboard receipt repair：红错面点「修回执」→ host 命令 → 重扫 → 红条消失、已交付回来', async () => {
  const ctrl = makeStreamController()
  const badReceipt = {
    version: 1,
    slug: 'drt_repair',
    acceptedAt: '2026-12-10T16:40:00+08:00',
    gate: { status: 'PASS', exit: 0 },
    present: { path: 'drt_repair/final/report-v1.html', version: 1 },
    final: { version: 1 },
  }
  const goodReceipt = {
    ...badReceipt,
    present: { ...badReceipt.present, path: 'drt_repair/final/v1.md' },
  }
  const tree = {
    'question.md': '# Q\n\n研究问题正文\n',
    'final.md': '# Draft\n\n终稿正文\n',
    final: { 'v1.md': '# Final v1\n\n终稿 v1\n' },
    'delivered.json': JSON.stringify(badReceipt),
  }
  const run = makeMaliciousRunSource({ tree: { drt_repair: tree } })
  const received: Array<[string, string]> = []
  const baseProps = makeBaseProps({
    sessionId: SessionId('s-repair'),
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    runSource: () => run.source,
    repairReceipt: async (sid, bundleRel) => {
      received.push([String(sid), bundleRel])
      run.update({ tree: { drt_repair: { ...tree, 'delivered.json': JSON.stringify(goodReceipt) } } })
      return { kind: 'repaired', bundle: bundleRel, from: badReceipt.present.path, to: goodReceipt.present.path, version: 1 }
    },
  })
  const view = render(createElement(ResearchStatusTab, baseProps))
  await act(async () => {
    ctrl.emitHistory('s-repair', [toolCall({ name: 'write', arguments: { path: 'drt_repair/question.md' } })])
    await flushMicrotasks(25)
  })
  await flushUi(act)
  assert.match(view.container.textContent ?? '', /交付回执不合法/)
  const repairBtn = view.container.querySelector('[data-testid="status-repair-receipt"]')
  assert.ok(repairBtn instanceof HTMLButtonElement, 'invalid 回执旁必须有「修回执」按钮')
  fireEvent.click(repairBtn)
  await act(async () => { await flushMicrotasks(25) })
  await flushUi(act)
  assert.deepEqual(received, [[String(SessionId('s-repair')), 'drt_repair']])
  assert.match(view.container.textContent ?? '', /已修好交付回执：drt_repair\/final\/v1\.md/)
  assert.equal(view.container.querySelector('[data-testid="status-delivered-badge"]') !== null, true, '修好后必须回到已交付')
  assert.equal(view.container.querySelector('[data-testid="status-repair-receipt"]'), null, '修好后红错按钮必须消失')
})

test('dashboard receipt repair：unrepairable 给出原因与下一步，不伪造已修好', async () => {
  const ctrl = makeStreamController()
  const badReceipt = {
    version: 1,
    slug: 'drt_repair2',
    acceptedAt: '2026-12-10T16:40:00+08:00',
    gate: { status: 'PASS', exit: 0 },
    present: { path: 'drt_repair2/final/report-v1.html', version: 1 },
    final: { version: 1 },
  }
  const run = makeMaliciousRunSource({
    tree: {
      drt_repair2: {
        'question.md': '# Q\n\n研究问题正文\n',
        'final.md': '# Draft\n\n终稿正文\n',
        final: { 'v1.md': '# Final v1\n\n终稿 v1\n' },
        'delivered.json': JSON.stringify(badReceipt),
      },
    },
  })
  const inserted: string[] = []
  const baseProps = makeBaseProps({
    sessionId: SessionId('s-repair2'),
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    runSource: () => run.source,
    inputActions: makeInputActions({
      insertText: (text) => { inserted.push(text); return true },
    }),
    repairReceipt: async (_sid, bundleRel) => ({
      kind: 'unrepairable',
      bundle: bundleRel,
      detail: 'no final/v2.md exists in this bundle',
    }),
  })
  const view = render(createElement(ResearchStatusTab, baseProps))
  await act(async () => {
    ctrl.emitHistory('s-repair2', [toolCall({ name: 'write', arguments: { path: 'drt_repair2/question.md' } })])
    await flushMicrotasks(25)
  })
  await flushUi(act)
  const repairBtn = view.container.querySelector('[data-testid="status-repair-receipt"]')
  assert.ok(repairBtn instanceof HTMLButtonElement)
  fireEvent.click(repairBtn)
  await act(async () => { await flushMicrotasks(25) })
  await flushUi(act)
  const feedback = view.container.querySelector('[data-testid="status-repair-receipt-feedback"]')
  assert.ok(feedback !== null)
  assert.match(feedback.textContent ?? '', /no final\/v2\.md exists in this bundle/)
  assert.match(feedback.textContent ?? '', /重新扫描|Lead/)
  assert.match(view.container.textContent ?? '', /交付回执不合法/, '修不了时必须保留原红错')
  assert.equal(view.container.querySelector('[data-testid="status-delivered-badge"]'), null)
  const askLead = view.container.querySelector('[data-testid="status-repair-receipt-ask-lead"]')
  assert.ok(askLead instanceof HTMLButtonElement, '修不了时必须有可点的下一步「交给 Lead 查看」')
  fireEvent.click(askLead)
  assert.equal(inserted.length, 1)
  assert.match(inserted[0] ?? '', /drt_repair2/)
  assert.match(inserted[0] ?? '', /delivered\.json/)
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
  const openedA: Array<[SessionId, string]> = []
  const viewA = render(createElement(ResearchStatusTab, {
    ...makeBaseProps({
      sessionId: SessionId('s-601-a'),
      openFinal: (s: SessionId, p: string) => { openedA.push([s, p]) },
      follow: (_t: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> => (async function* () {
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
        await new Promise<void>((resolve) =>{  signal.addEventListener('abort', () => { resolve() }, { once: true }) })
      })(),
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
      sessionId: SessionId('s-601-b'),
      follow: (_t: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> => (async function* () {
        yield {
          kind: 'history',
          events: [
            { type: 'tool/call', seq: 1, time: oldTs - 2000, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_v2_rerun/question.md' } } },
            { type: 'turn/start', seq: 2, time: oldTs - 1000, data: { turn: 2 } },
            { type: 'turn/end', seq: 3, time: oldTs, data: { turn: 2, reason: { kind: 'error', error: { message: 'v2 crashed', code: 'UPSTREAM' } } } },
          ],
        }
        await new Promise<void>((resolve) =>{  signal.addEventListener('abort', () => { resolve() }, { once: true }) })
      })(),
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
    fileFaults: { 'drt_x/final.md': 'unreadable' },
  })
  const view = render(createElement(ResearchStatusTab, {
    ...makeBaseProps({
      sessionId: SessionId('s-603'),
      follow: (_t: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> => (async function* () {
        yield { kind: 'history', events: [{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_x/question.md' } } }] }
        await new Promise<void>((resolve) =>{  signal.addEventListener('abort', () => { resolve() }, { once: true }) })
      })(),
      runSource: () => run.source,
    }),
  }))
  await flushUi(act)
  assert.equal(view.container.querySelector('[data-step-key="final"]')?.getAttribute('data-step-state'), 'unknown', 'final.md unreadable 时不得静默呈 pending')
  view.unmount()
})

// 负例留证 2026-12-27：BUG-1264 —— useStatusFeed 的 v3 PASS 也必须核 final.md 哈希，失配 conflict。
test('BUG-1264 useStatusFeed：v3 PASS 的 final.md 哈希失配显示 conflict', async () => {
  const draft = '# Final\n\nBound body.\n'
  const sha = await sha256HexOfText(draft)
  const readiness = JSON.stringify({
    version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-27T00:00:00.000Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256: sha, finalRef: 1,
  })
  const treeFor = (finalMd: string) => ({
    drt_x: {
      'question.md': '# Q\n\nBody\n',
      'review.md': '# Review\nreadiness: PASS\n',
      review: { 'readiness.json': readiness },
      'final.md': finalMd,
      final: { 'v1.md': draft, 'readable-v1.md': draft },
    },
  })
  const verdictFor = async (finalMd: string) => {
    const run = makeMaliciousRunSource({ tree: treeFor(finalMd) })
    const feedState: { current: StatusFeed | undefined } = { current: undefined }
    const view = render(createElement(Harness, {
      props: makeBaseProps({
        sessionId: SessionId('s-1264'),
        follow: (_t: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> => (async function* () {
          yield { kind: 'history', events: [{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_x/question.md' } } }] }
          await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
        })(),
        runSource: () => run.source,
      }),
      onFeed: (feed: StatusFeed) => { feedState.current = feed },
    }))
    await flushUi(act, 8)
    const verdict = feedState.current?.reviewVerdict
    view.unmount()
    return verdict
  }
  assert.equal(await verdictFor(draft), 'pass')
  assert.equal(await verdictFor(`${draft} `), 'conflict')
})

test('0.2.2 subagentCatalog：external 成员不发起 follow；subagent/not-found 静默降级；意外传输错误仍报 console.error', async () => {
  const followed: string[] = []
  const errors: string[] = []
  const origError = console.error
  console.error = (...args: unknown[]) => { errors.push(args.map(String).join(' ')) }
  const leadExtId = SessionId('lead-ext')
  try {
    const view = render(createElement(Harness, {
      props: makeBaseProps({
        sessionId: leadExtId,
        useSessions: selectorHookOf(makeSessionListState({
          byId: {},
          projectionsBySession: {
            [leadExtId]: makeSessionProjectionSnapshot({
              values: {
                subagentCatalog: [
                  { id: SessionId('ext-1'), createdAt: 1, mode: 'external', name: 'ext-worker' },
                  { id: SessionId('gone-1'), createdAt: 2, mode: 'continuable', name: 'scout-gone', label: 'gone' },
                  { id: SessionId('boom-1'), createdAt: 3, mode: 'continuable', name: 'analyst-boom', label: 'boom' },
                ],
              },
            }),
          },
        })),
        follow: (target: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> => {
          async function* stream(): AsyncGenerator<JournalFrame> {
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
            if (key === '') yield { kind: 'history', events: [] }
            await new Promise<void>((resolve) => {
              signal.addEventListener('abort', () => { resolve() }, { once: true })
            })
          }
          return stream()
        },
      }),
      onFeed: () => {},
    }))
    await flushUi(act)
    assert.equal(followed.includes('ext-1'), false, 'external 子代理不得发起 follow')
    assert.equal(followed.includes('gone-1'), true)
    assert.equal(followed.includes('boom-1'), true)
    assert.equal(errors.some(e => e.includes('gone-1')), false, 'subagent/not-found 属预期不可达，不得刷 console.error')
    assert.equal(errors.some(e => e.includes('boom-1') && e.includes('transport exploded')), true, '非预期传输故障仍必须报 console.error')
    view.unmount()
  } finally {
    console.error = origError
  }
})

// 负例留证 2026-12-07：BUG-711——外部子代理（mode='external'）在 StatusActivitySection 仍渲染本地子会话跳转按钮；
// 红配方：去掉 StatusActivitySection 的 canOpenMemberSession 过滤 → BUG-711 用例红。
test('BUG-711 StatusActivitySection：外部子代理（mode="external"）不得渲染本地子会话跳转按钮', async () => {
  const { StatusActivitySection } = await import('../../../../packages/deep-research-pack/src/client/research-status/index.ts')
  const statusView = render(createElement(StatusActivitySection, {
    observedSessionId: SessionId('lead-1'),
    rows: [],
    activityDotState: 'ongoing',
    activityRunning: true,
    members: [
      { id: 'ext-1', name: 'external-scout', label: 'external-scout', phase: 'active', running: true, mode: 'external' },
      { id: 'loc-1', name: 'local-scout', label: 'local-scout', phase: 'active', running: true, mode: 'continuable' },
    ],
    memberSummaries: {},
    openMember: () => {},
    t: tZh,
  }))
  try {
    const jumpBtns = [...statusView.container.querySelectorAll('[data-testid="status-open-member"]')]
    assert.equal(jumpBtns.length, 1, 'BUG-711：external 子代理不得渲染 status-open-member 按钮')
    assert.match(jumpBtns[0]?.getAttribute('aria-label') ?? '', /local-scout/)
  } finally {
    statusView.unmount()
  }
})

test('V7 M8 useStatusFeed：控制文件写入完成（tool/result）与 hitl.pending 边沿触发 150ms 防抖立即重扫，无需等 30s', async () => {
  vi.useFakeTimers()
  const ctrl = makeStreamController()
  let currentSource = makeMaliciousRunSource({
    tree: {
      drt_fast: {
        'question.md': '# 研究主题\n\n即时补扫验证\n',
      },
    },
  }).source
  const feedState: { current: StatusFeed | undefined } = { current: undefined }
  const view = render(createElement(Harness, {
    props: makeBaseProps({
      sessionId: SessionId('s1'),
      follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
      runSource: () => currentSource,
    }),
    onFeed: (f: StatusFeed) => { feedState.current = f },
  }))
  try {
    await act(async () => {
      ctrl.emitHistory('s1', [toolCall({ name: 'write', callId: 'c-q', arguments: { file_path: 'drt_fast/question.md' } })])
      await flushMicrotasks()
    })
    assert.equal(feedState.current?.face?.protocol?.state, 'absent')

    currentSource = makeMaliciousRunSource({
      tree: {
        drt_fast: {
          'question.md': '# 研究主题\n\n即时补扫验证\n',
          'protocol.json': JSON.stringify({ schema: 1, version: 1, status: 'draft', method: { id: 'fact-check', kind: 'builtin', libraryName: '事实核查', adjustments: [] } }),
          'topics.md': '## T1: 核心\n- lenses: [official, adversarial]\n',
        },
      },
    }).source

    const rec = ctrl.recordOf('s1')
    assert.ok(rec !== undefined)
    await act(async () => {
      rec.onFrame({ kind: 'event', event: toolCall({ name: 'write', callId: 'c-proto', arguments: { file_path: 'drt_fast/protocol.json' } }) })
      rec.onFrame({ kind: 'event', event: toolResult({ callId: 'c-proto', text: 'wrote protocol.json' }) })
      await flushMicrotasks()
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
      await flushMicrotasks()
    })
    assert.equal(feedState.current?.face?.protocol?.state, 'ok')
    assert.deepEqual(feedState.current?.face?.resolvedLenses?.lenses, ['official', 'adversarial'])
  } finally {
    vi.useRealTimers()
    view.unmount()
  }
})

test('V7 M9 useStatusFeed：sessionRunning 仅在主会话 running 为真时为 true；read 后非立项 ask 仍保持绑定态', async () => {
  const ctrl = makeStreamController()
  const runningSource = makeMaliciousRunSource({
    tree: {
      drt_live: {
        'question.md': '# 运行态校验\n\n核实运行信号\n',
      },
    },
  }).source
  const feedIdle: { current: StatusFeed | undefined } = { current: undefined }
  const idleView = render(createElement(Harness, {
    props: makeBaseProps({
      sessionId: SessionId('s-idle'),
      follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
      runSource: () => runningSource,
    }),
    onFeed: (f: StatusFeed) => { feedIdle.current = f },
  }))
  try {
    await act(async () => {
      ctrl.emitHistory('s-idle', [
        toolCall({ name: 'read', callId: 'c-r', arguments: { path: 'drt_live/question.md' } }),
        toolCall({
          name: 'ask_user_question',
          callId: 'c-resume',
          arguments: { questions: [{ id: 'resume_confirm', header: '确认恢复范围' }] },
        }),
      ])
      await flushMicrotasks()
    })
    assert.equal(feedIdle.current?.sessionRunning, false)
    assert.equal(feedIdle.current?.trust.kind, 'bound')
    assert.equal(feedIdle.current?.face?.questionLine, '核实运行信号')
  } finally {
    idleView.unmount()
  }

  const feedRunning: { current: StatusFeed | undefined } = { current: undefined }
  const runningStatuses: SessionStatusSnapshot = makeSessionStatusSnapshot([
    [SessionId('s-active'), makeSessionStatus({ running: true })],
  ])
  const runningView = render(createElement(Harness, {
    props: makeBaseProps({
      sessionId: SessionId('s-active'),
      useSessionStatus: selectorHookOf(runningStatuses),
      follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
      runSource: () => runningSource,
    }),
    onFeed: (f: StatusFeed) => { feedRunning.current = f },
  }))
  try {
    await act(async () => {
      ctrl.emitHistory('s-active', [toolCall({ name: 'write', callId: 'c-w', arguments: { file_path: 'drt_live/question.md' } })])
      await flushMicrotasks()
    })
    assert.equal(feedRunning.current?.sessionRunning, true)
  } finally {
    runningView.unmount()
  }
})

// 负例留证 2026-12-21：BUG-913——ResearchStatusTitle 直接消费裸 follow，clean end 后不重订，
// HITL 标题永远停在 tabStatus。红配方：改回裸 follow（不用 followWithCleanEndRetry）→ 本例红。
test('BUG-913 ResearchStatusTitle：follow clean end 后有界重订，后续 ask 让标题进入 pending', async () => {
  let calls = 0
  const follow = async function* (_target: FollowTarget, _signal: AbortSignal): AsyncGenerator<JournalFrame> {
    calls += 1
    if (calls === 1) {
      yield { kind: 'history', events: [] }
      return
    }
    yield { kind: 'event', event: toolCall({ name: 'ask_user_question', callId: 'c-913', arguments: { questions: [] } }) }
  }
  const s913 = SessionId('s-913')
  vi.useFakeTimers()
  const view = render(createElement(ResearchStatusTitle, {
    ...makeGlobalStandardProps(),
    ...makeSessionStandardProps(s913, { useSession: makeSelectorHook(makeSessionSnapshot({ sessionId: s913 })) }),
    useTabInfo: () => makeSidebarRightTabInfo({ tab: { visible: true } }),
    follow,
    sessionId: s913,
    t: tZh,
  }))
  try {
    await act(async () => { await flushMicrotasks(10) })
    assert.equal(view.container.textContent, tZh('tabStatus'), '首帧 history 无 pending → idle')
    await act(async () => { await vi.advanceTimersByTimeAsync(1150); await flushMicrotasks(10) })
    assert.equal(calls, 2, 'clean end 后应重订一次（followWithCleanEndRetry）')
    assert.equal(view.container.textContent, tZh('tabStatusPending'), '第二次订阅的 ask 应让活标题进入 pending')
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})

// 负例留证 2026-12-21：BUG-925——BUG-909 的 clean-end 重订拿到 hasMore 尾部快照后
// `events = [...frame.events]` 整体替换，更早的 HITL ask 被清掉。红配方：退回整组替换 → 本例红。
test('BUG-925 useStatusFeed：clean-end 重订的有界尾部快照不丢更早的 HITL ask', async () => {
  const ask = toolCall({ name: 'ask_user_question', callId: 'c-old', arguments: { questions: [{ id: 'hitl2_delivery', header: '交付审阅' }] } })
  const chatter = Array.from({ length: 50 }, (_, i) => ({
    type: 'assistant/message',
    seq: 2 + i,
    time: 2000 + i,
    data: { message: { content: [{ type: 'text', text: `chatter ${i}` }] } },
  }))
  let calls = 0
  const follow = async function* (_target: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> {
    calls += 1
    if (calls === 1) { yield { kind: 'history', events: [ask] }; return }
    if (calls === 2) { yield { kind: 'history', events: chatter, hasMore: true, cursor: 51 }; return }
    await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
  }
  const feed: { current: StatusFeed | undefined } = { current: undefined }
  vi.useFakeTimers()
  const view = render(createElement(Harness, {
    props: makeBaseProps({ sessionId: SessionId('s-925'), follow }),
    onFeed: (f: StatusFeed) => { feed.current = f },
  }))
  try {
    await act(async () => { await flushMicrotasks(10) })
    assert.equal(feed.current?.hitl.pending, true, '首帧 ask → pending')
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); await flushMicrotasks(20) })
    assert.ok(calls >= 2, 'clean end 后重订')
    assert.equal(feed.current?.hitl.pending, true, '尾部快照不得清掉更早的 pending ask')
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})

// 负例留证 2026-12-23：BUG-1102 — ResearchHeaderPill 切换 bundle 或损坏回执时必须清空 diskDelivered，不得持续亮绿。
test('BUG-1102 ResearchHeaderPill：切到无回执或回执损坏 bundle 后立即退出 pillDelivered', async () => {
  const { ResearchHeaderPill } = await import('../../../../packages/deep-research-pack/src/client/research-status/index.ts')
  const receiptA = JSON.stringify({
    version: 1,
    slug: 'drt_a',
    acceptedAt: '2026-12-01T00:00:00Z',
    gate: { status: 'PASS' },
    present: { path: 'drt_a/final/v1.md', version: 1 },
  })
  const runSource = () => makeMaliciousRunSource({
    tree: {
      drt_a: { 'question.md': '# A\n\ntopic A\n', 'delivered.json': receiptA, final: { 'v1.md': '# A v1' } },
      drt_b: { 'question.md': '# B\n\ntopic B\n', 'delivered.json': '{corrupt' },
    },
  }).source
  const ctrl = makeStreamController()
  const stableFollow = (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal)
  const stableOpenStatus = () => {}
  const stableOpenFinal = () => {}
  const makePillProps = (slug: string) => makeResearchHeaderPillProps({
    sessionId: SessionId('s-1102'),
    follow: stableFollow,
    runSource,
    useSession: makeSelectorHook(makeSessionSnapshot({ sessionId: SessionId('s-1102') })),
    useSessionStatus: makeSelectorHook(makeSessionStatusSnapshot()),
    useSessions: selectorHookOf(makeSessionListState({
      byId: {},
      projectionsBySession: {
        [SessionId('s-1102')]: makeSessionProjectionSnapshot({
          values: {
            researchRun: {
              schemaVersion: 1,
              slug,
              deliveredPath: null,
              phase: 'idle',
              hitlKind: null,
              reopenedAt: null,
              updatedAt: 0,
            },
          },
        }),
      },
    })),
    openStatus: stableOpenStatus,
    openFinal: stableOpenFinal,
    t: tZh,
  })
  const view = render(createElement(ResearchHeaderPill, makePillProps('a')))
  try {
    await act(async () => {
      ctrl.emitHistory('s-1102', [toolCall({ name: 'write', arguments: { path: 'drt_a/question.md' } })])
      await flushMicrotasks(25)
    })
    assert.equal(view.container.querySelector('[data-testid="research-header-pill"]')?.textContent?.includes(tZh('pillDelivered')), true, '前置：drt_a 应识别盘上 delivered.json')
    await act(async () => {
      view.rerender(createElement(ResearchHeaderPill, makePillProps('b')))
      ctrl.emitHistory('s-1102', [toolCall({ name: 'write', arguments: { path: 'drt_b/question.md' } })])
      await flushMicrotasks(25)
    })
    assert.equal(view.container.querySelector('[data-testid="research-header-pill"]')?.textContent?.includes(tZh('pillDelivered')) ?? false, false, 'BUG-1102：切到回执损坏的 drt_b 后不得残留 drt_a 的 pillDelivered')
  } finally {
    view.unmount()
  }
})

// 负例留证 2026-12-23：BUG-1103 — 根 final.md 交付不得误报 danglingReceipt，合法 gap 卡不得计作 evidenceEmptyCount。
test('BUG-1103 useStatusFeed：根 final.md 不误报悬空回执，gap 卡不触发 evidenceIssue=empty', async () => {
  const gapCard = [
    '---',
    'source_url: https://example.org/gap',
    'retrieved_at: 2026-12-23',
    'quality: D',
    'found_by: analyst-1',
    'supports: T1',
    'lens: official',
    'source_tier: unknown',
    'publisher: example.org',
    '---',
    '',
    '# 缺口卡：T1 暂无公开数据',
  ].join('\n')
  const receiptRootFinal = JSON.stringify({
    version: 1,
    slug: 'drt_root',
    acceptedAt: '2026-12-23T00:00:00Z',
    gate: { status: 'PASS' },
    present: { path: 'drt_root/final.md' },
  })
  const ctrl = makeStreamController()
  const feed: { current: StatusFeed | undefined } = { current: undefined }
  const view = render(createElement(Harness, {
    props: makeBaseProps({
      sessionId: SessionId('s-1103'),
      follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
      runSource: () => makeMaliciousRunSource({
        tree: {
          drt_root: {
            'question.md': '# Root\n\nroot final test\n',
            'final.md': '# Final Report\n\ncomplete\n',
            'delivered.json': receiptRootFinal,
            evidence: { 'e1-gap.md': gapCard },
          },
        },
      }).source,
    }),
    onFeed: (f: StatusFeed) => { feed.current = f },
  }))
  try {
    await act(async () => {
      ctrl.emitHistory('s-1103', [
        toolCall({ name: 'write', arguments: { path: 'drt_root/question.md' } }),
      ])
      await flushMicrotasks(25)
    })
    assert.equal(feed.current?.reads.bundle, 'ok', '前置：应绑定并扫描 drt_root')
    assert.equal(feed.current?.receiptDangling, false, 'BUG-1103：根 final.md 在盘不得误报 receiptDangling')
    assert.notEqual(feed.current?.face?.evidenceIssue, 'empty', 'BUG-1103：合法 gap 卡不得计为 evidenceIssue=empty')
  } finally {
    view.unmount()
  }
})

// 负例留证 2026-12-23：BUG-1164 — 根 final.md 路径按相对 bundle 判定，且 scanTrigger 不闪清 diskDelivered。
test('BUG-1164: root final.md check uses bundle-relative path and scanTrigger does not flash diskDelivered', async () => {
  const { ResearchHeaderPill } = await import('../../../../packages/deep-research-pack/src/client/research-status/index.ts')
  const rtl = await loadRtl()
  const ctrl = makeStreamController()
  const rescanGate = createDeferred()
  let receiptReadCount = 0
  const baseRun = makeMaliciousRunSource({
    tree: {
      drt_root: {
        'question.md': '# Q\n\nBody\n',
        'final.md': '# Root final\n',
        'delivered.json': JSON.stringify({
          version: 1,
          slug: 'drt_root',
          acceptedAt: '2026-12-23T00:00:00Z',
          gate: { status: 'PASS' },
          present: { path: 'drt_root/final.md' },
        }),
      },
    },
  })
  const gatedSource: RunSource = {
    ...baseRun.source,
    read: async (path, opts) => {
      if (path.endsWith('delivered.json')) {
        receiptReadCount += 1
        if (receiptReadCount >= 2) await rescanGate.promise
      }
      return baseRun.source.read(path, opts)
    },
  }
  const view = rtl.render(createElement(ResearchHeaderPill, makeResearchHeaderPillProps({
    sessionId: SessionId('s-root-pill'),
    t: tZh,
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    openStatus: () => {},
    openFinal: () => {},
    runSource: () => gatedSource,
  })))
  try {
    await act(async () => {
      ctrl.emitHistory('s-root-pill', [
        { type: 'turn/start', seq: 1, data: { turn: 1 } },
        toolCall({ name: 'write', arguments: { file_path: 'drt_root/question.md' } }),
      ])
      await flushMicrotasks(25)
    })
    assert.ok((view.container.querySelector('[data-testid="research-header-pill"]')?.textContent ?? '').includes(zh.pillDelivered))
    await act(async () => {
      ctrl.emitHistory('s-root-pill', [
        { type: 'turn/start', seq: 1, data: { turn: 1 } },
        toolCall({ name: 'write', arguments: { file_path: 'drt_root/question.md' } }),
        { type: 'turn/end', seq: 2, data: { turn: 1 } },
      ])
      await flushMicrotasks(5)
    })
    assert.ok((view.container.querySelector('[data-testid="research-header-pill"]')?.textContent ?? '').includes(zh.pillDelivered), 'rescan 未完成前不得闪清根 final.md 已交付状态')
    await act(async () => {
      rescanGate.resolve()
      await flushMicrotasks(20)
    })
    assert.ok((view.container.querySelector('[data-testid="research-header-pill"]')?.textContent ?? '').includes(zh.pillDelivered))
  } finally {
    rescanGate.resolve()
    view.unmount()
    rtl.cleanup()
  }
})

// 负例留证 2026-12-25：BUG-1228 — 已交付 + question.md 稳定收敛，不因 delivery 对象重建死循环读盘。
test('BUG-1228: delivered + question.md settles instead of looping question.md reads', async () => {
  const { ResearchHeaderPill } = await import('../../../../packages/deep-research-pack/src/client/research-status/index.ts')
  const { createFinalAvailabilityStore } = await import('../../../../packages/deep-research-pack/src/client/contract/final-availability-store.ts')
  const rtl = await loadRtl()
  const T = 1_800_000_000_000
  const deliveredEvents = [
    { type: 'turn/start', seq: 1, time: T - 3, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, time: T - 2, data: { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: { file_path: 'drt_gone/question.md' } } },
    { type: 'deliverables/presented', seq: 3, time: T - 1, data: { turn: 2, callId: 'p1', files: [{ path: 'drt_gone/final/readable-v1.md' }] } },
    { type: 'turn/end', seq: 4, time: T - 1, data: { turn: 2 } },
  ]
  const { source } = makeMaliciousRunSource({
    tree: { drt_gone: { 'question.md': '# Q\n', final: { 'readable-v1.md': '# R1\n', 'v1.md': '# V1\n' } } },
  })
  let reads = 0
  let listCalls = 0
  const wrapped = {
    ...source,
    list: async (...args: Parameters<typeof source.list>) => {
      listCalls += 1
      return await source.list(...args)
    },
    read: async (...args: Parameters<typeof source.read>) => {
      if (args[0].endsWith('question.md')) {
        reads += 1
        if (reads > 50) return { ok: false as const, reason: 'unreadable' as const, detail: 'test-stop' }
      }
      return await source.read(...args)
    },
  }
  const finalAvailability = createFinalAvailabilityStore({ runSource: () => wrapped })
  const pillT = makePackTranslator(zh)
  const view = rtl.render(createElement(ResearchHeaderPill, makeResearchHeaderPillProps({
    sessionId: SessionId('s1'),
    t: pillT,
    follow: async function* (): AsyncGenerator<JournalFrame> { yield { kind: 'history', events: deliveredEvents } },
    openStatus: () => {},
    openFinal: () => {},
    runSource: () => wrapped,
    finalAvailability,
  })))
  try {
    for (let i = 0; i < 4 && reads < 50; i += 1) {
      await rtl.act(async () => { await new Promise(resolve => setTimeout(resolve, 150)) })
    }
    assert.ok(reads <= 3, `question.md reads=${reads}`)
    assert.ok(listCalls < 20, `listCalls=${listCalls}`)
  } finally {
    view.unmount()
    rtl.cleanup()
  }
}, 90_000)

// 负例留证 2026-12-09：BUG-764 / BUG-765 / BUG-766 — 状态页回执明细、计划非法明细与零矛盾版本未知文案。
test('BUG-764 / BUG-765 / BUG-766 status-state & ResearchStatusTab：回执/计划明细可见且不报计划版本未知', async () => {
  const { collectStatusNotices } = await import('../../../../packages/deep-research-pack/src/client/research-status/status-state.ts')
  const base = {
    face: null,
    reads: {
      bundle: 'ok' as const, question: 'ok' as const, plan: 'invalid' as const, review: 'absent' as const,
      readiness: 'absent' as const, evidence: 'absent' as const, leads: 'absent' as const,
      findings: 'absent' as const, final: 'absent' as const, receipt: 'absent' as const,
    },
    reviewVerdict: 'absent' as const,
    reviewDetail: null,
  }
  assert.equal(collectStatusNotices(base).some(n => n.detailKey === 'statusPlanInvalidDetail'), true)
  assert.equal(collectStatusNotices({ ...base, reads: { ...base.reads, plan: 'empty' } }).some(n => n.detailKey === 'statusPlanEmptyDetail'), true)
  const cases: ReadonlyArray<{
    readonly receipt: string
    readonly plan: string
    readonly expectReceipt: string
    readonly expectPlan: string
  }> = [
    { receipt: '{broken', plan: '# Plan\nnot a table\n', expectReceipt: zh.statusReceiptInvalidDetail, expectPlan: zh.statusPlanInvalidDetail },
    { receipt: '   ', plan: '   ', expectReceipt: zh.statusReceiptEmptyDetail, expectPlan: zh.statusPlanEmptyDetail },
    { receipt: 'unreadable', plan: '# Plan\nnot a table\n', expectReceipt: zh.statusReceiptReadFailedDetail, expectPlan: zh.statusPlanInvalidDetail },
  ]
  for (const item of cases) {
    const run = makeMaliciousRunSource({
      tree: {
        drt_detail: {
          'question.md': '# Q\n\nBody\n',
          'plan.md': item.plan,
          'delivered.json': item.receipt === 'unreadable' ? '{}' : item.receipt,
        },
      },
      ...(item.receipt === 'unreadable' ? { fileFaults: { 'drt_detail/delivered.json': 'unreadable' } } : {}),
    })
    const ctrl = makeStreamController()
    const view = render(createElement(ResearchStatusTab, makeBaseProps({
      sessionId: SessionId('s-detail'),
      follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
      runSource: () => run.source,
    })))
    try {
      await act(async () => {
        ctrl.emitHistory('s-detail', [toolCall({ name: 'write', arguments: { file_path: 'drt_detail/question.md' } })])
        await flushMicrotasks(25)
      })
      const text = view.container.textContent ?? ''
      assert.ok(text.includes(item.expectReceipt), `缺少回执明细：${item.expectReceipt}`)
      assert.ok(text.includes(item.expectPlan), `缺少计划明细：${item.expectPlan}`)
      assert.equal(text.includes(zh.statusPlanVersionUnknown), false, '不得渲染矛盾的计划版本未知文案')
    } finally {
      view.unmount()
    }
  }
})

// 负例留证 2026-12-09：BUG-771 / BUG-885 — 交付后同 bundle 重跑（含绝对 present 路径）胶囊亮「重跑中」进状态页，未重跑仍亮「报告已就绪」。
test('BUG-771 / BUG-885 ResearchHeaderPill：交付后重跑（含绝对路径）显「重跑中」进状态页，未重跑负控仍开终稿', async () => {
  const { ResearchHeaderPill } = await import('../../../../packages/deep-research-pack/src/client/research-status/index.ts')
  const rtl = await loadRtl()
  const T = 1_800_000_000_000
  const delivered = [
    { type: 'turn/start', seq: 1, time: T - 3, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, time: T - 2, data: { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: { file_path: 'drt_demo/question.md' } } },
    { type: 'deliverables/presented', seq: 3, time: T - 1, data: { turn: 2, callId: 'p1', files: [{ path: 'drt_demo/final/v1.md' }] } },
    { type: 'turn/end', seq: 4, time: T - 1, data: { turn: 2 } },
  ]
  const reworked = [
    ...delivered,
    { type: 'turn/start', seq: 5, time: T, data: { turn: 3 } },
    { type: 'tool/call', seq: 6, time: T + 1, data: { turn: 3, step: 1, callId: 'c2', name: 'edit', arguments: { file_path: 'drt_demo/final/v2.md' } } },
  ]
  const absoluteReworked = [
    { type: 'turn/start', seq: 1, time: T - 3, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, time: T - 2, data: { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: { file_path: 'drt_demo/question.md' } } },
    { type: 'deliverables/presented', seq: 3, time: T - 1, data: { turn: 2, callId: 'p1', files: [{ path: '/ws/drt_demo/final/v1.md' }] } },
    { type: 'turn/end', seq: 4, time: T - 1, data: { turn: 2 } },
    { type: 'turn/start', seq: 5, time: T, data: { turn: 3 } },
    { type: 'tool/call', seq: 6, time: T + 1, data: { turn: 3, step: 1, callId: 'c2', name: 'edit', arguments: { file_path: 'drt_demo/final/v2.md' } } },
  ]
  const runPill = async (events: readonly unknown[], dict: typeof zh | typeof en) => {
    const { source } = makeMaliciousRunSource({ tree: { drt_demo: { 'question.md': '# Q\n课题\n', final: { 'v1.md': '# V1\n\n正文\n' } } } })
    const counters = { openFinal: [] as (readonly unknown[])[], openStatus: 0 }
    const view = rtl.render(createElement(ResearchHeaderPill, makeResearchHeaderPillProps({
      sessionId: SessionId('s1'),
      t: makePackTranslator(dict),
      follow: async function* (): AsyncGenerator<JournalFrame> { yield { kind: 'history', events } },
      openStatus: () => { counters.openStatus += 1 },
      openFinal: (...args: unknown[]) => { counters.openFinal.push(args) },
      runSource: () => source,
    })))
    return { view, counters }
  }
  try {
    const r1 = await runPill(reworked, zh)
    await rtl.waitFor(() => { if (!(r1.view.container.querySelector('[data-testid="research-header-pill"]')?.textContent ?? '').includes(zh.pillRerunning)) throw new Error('wait') })
    rtl.fireEvent.click(r1.view.container.querySelector('[data-testid="research-header-pill"]')!)
    assert.equal(r1.counters.openStatus, 1)
    assert.equal(r1.counters.openFinal.length, 0)
    r1.view.unmount()

    const r2 = await runPill(delivered, en)
    await rtl.waitFor(() => { if (!(r2.view.container.querySelector('[data-testid="research-header-pill"]')?.textContent ?? '').includes(en.pillDeliveredPendingAcceptance)) throw new Error('wait') })
    rtl.fireEvent.click(r2.view.container.querySelector('[data-testid="research-header-pill"]')!)
    assert.equal(r2.counters.openFinal.length, 1)
    assert.equal(r2.counters.openFinal[0]?.[1], 'drt_demo/final/v1.md')
    r2.view.unmount()

    const r3 = await runPill(absoluteReworked, zh)
    await rtl.waitFor(() => { if (!(r3.view.container.querySelector('[data-testid="research-header-pill"]')?.textContent ?? '').includes(zh.pillRerunning)) throw new Error('wait abs') })
    r3.view.unmount()
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-06：BUG-673 / BUG-674 — HITL 全屏/窄视口防遮挡与 v2 rerun 不亮陈旧 v1 已交付绿标。
test('BUG-673 HITL 全屏与窄视口防遮挡：退出全屏 / 窄收起态不强盖 / 状态横幅提供前往对话按钮', async () => {
  const { createRightbarNav } = await import('../../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const rtl = await loadRtl()
  const origWidth = window.innerWidth
  const fsEl = document.createElement('div')
  let expandedCalls = 0; let openTabCalls = 0; let toggleFsCalls = 0
  const narrowHost = {
    openResource: () => {}, openTab: () => { openTabCalls += 1 },
    mounted: { getSnapshot: () => 's1', subscribe: () => () => {} }, isExpanded: () => false,
    toggleExpanded: () => { expandedCalls += 1 }, tabsIn: () => [{ id: 'tab-st', kind: 'research-status' }], focus: () => {},
  }
  const navNarrow = createRightbarNav(narrowHost, { openSession: () => {} }, () => {})
  const navNoTab = createRightbarNav({ ...narrowHost, tabsIn: () => [] }, { openSession: () => {} }, () => {})
  try {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
    navNarrow.revealStatusTab(undefined, { avoidFullscreenOcclusion: true })
    navNoTab.revealStatusTab(undefined, { avoidFullscreenOcclusion: true })
    assert.equal(expandedCalls, 0); assert.equal(openTabCalls, 0)

    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
    fsEl.setAttribute('data-sidebar-right-panel', 'fullscreen'); document.body.appendChild(fsEl)
    const fsHost = { ...narrowHost, isExpanded: () => true, commandTarget: () => ({ paneId: 'p1' }), toggleFullscreen: () => { toggleFsCalls += 1 } }
    const navFs = createRightbarNav(fsHost, { openSession: () => {} }, () => {})
    navFs.revealStatusTab(undefined, { avoidFullscreenOcclusion: true })
    assert.equal(toggleFsCalls, 1)
    navFs.dispose()

    fsEl.remove()
    navNarrow.revealStatusTab(undefined, { avoidFullscreenOcclusion: true })
    assert.equal(expandedCalls, 1)

    const { source } = makeMaliciousRunSource({ tree: { drt_demo: { 'question.md': '# Q\n题' } } })
    const hitlEvents = [
      { type: 'turn/start', seq: 1, data: { turn: 1 } },
      { type: 'tool/call', seq: 2, data: { callId: 'w1', name: 'write', arguments: { path: 'drt_demo/question.md' } } },
      { type: 'tool/call', seq: 3, data: { callId: 'q1', name: 'ask_user_question', arguments: { questions: [{ header: '选题' }] } } },
    ]
    let bannerExits = 0
    const view = rtl.render(createElement(ResearchStatusTab, makeResearchStatusTabProps({
      sessionId: SessionId('s1'), t: makePackTranslator(zh), useSessions: makeSelectorHook(makeSessionListState()),
      useTabInfo: () => makeSidebarRightTabInfo({ sidebar: { fullscreen: true }, tab: { visible: true, navigation: { address: '' }, actions: { openResource: () => {} } } }),
      follow: async function* (): AsyncGenerator<JournalFrame> { yield { kind: 'history', events: hitlEvents } },
      runSource: () => source, revealStatusTab: () => {}, openFinal: () => {}, toggleFullscreen: () => { bannerExits += 1 },
    })))
    await rtl.waitFor(() => { if (view.container.querySelector('[data-testid="status-hitl-back-to-chat"]') === null) throw new Error('wait') })
    rtl.fireEvent.click(view.container.querySelector('[data-testid="status-hitl-back-to-chat"]')!)
    assert.equal(bannerExits, 1)
  } finally {
    navNarrow.dispose(); navNoTab.dispose(); fsEl.remove(); rtl.cleanup()
    Object.defineProperty(window, 'innerWidth', { value: origWidth, configurable: true })
  }
})

test('BUG-674 v2 rerun：运行期与 HITL2 待审期，顶栏胶囊与状态页均不得亮出陈旧 v1 已交付绿标', async () => {
  const { isRerunPendingDelivery } = await import('../../../../packages/deep-research-pack/src/lib/run/client-run.ts')
  const { ResearchHeaderPill } = await import('../../../../packages/deep-research-pack/src/client/research-status/index.ts')
  assert.equal(isRerunPendingDelivery('> rerun: v2 · evidence-expansion · 2026-12-05\n', 1), true)
  assert.equal(isRerunPendingDelivery('> rerun: v2 · evidence-expansion · 2026-12-05\n', 2), false)
  const rtl = await loadRtl()
  const { source } = makeMaliciousRunSource({
    tree: { drt_demo: { 'question.md': '> rerun: v2 · evidence-expansion · 2026-12-05\n\n# Q\n课题\n', 'plan.md': '# 调研计划 v1\n目标', final: { 'v1.md': '# V1' } } },
  })
  const base = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, data: { callId: 'c1', name: 'write', arguments: { path: 'drt_demo/question.md' } } },
    { type: 'deliverables/presented', seq: 3, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_demo/final/v1.md' }] } },
  ]
  try {
    const sv = rtl.render(createElement(ResearchStatusTab, makeResearchStatusTabProps({
      sessionId: SessionId('s1'), t: makePackTranslator(zh), useSessions: makeSelectorHook(makeSessionListState()),
      follow: async function* (): AsyncGenerator<JournalFrame> { yield { kind: 'history', events: [...base, { type: 'tool/call', seq: 4, data: { callId: 'q2', name: 'ask_user_question', arguments: { questions: [{ id: 'hitl2_delivery', header: '审阅' }] } } }] } },
      runSource: () => source, revealStatusTab: () => {}, openFinal: () => {},
    })))
    await rtl.waitFor(() => {
      if (sv.container.querySelector('[data-testid="research-focus-hero"]')?.getAttribute('data-focus-phase') !== 'hitl2') throw new Error('wait hitl2')
    })
    assert.equal(sv.container.querySelector('[data-testid="status-delivered-badge"]'), null)
    sv.unmount()

    const pv = rtl.render(createElement(ResearchHeaderPill, makeResearchHeaderPillProps({
      sessionId: SessionId('s1'), t: makePackTranslator(zh),
      follow: async function* (): AsyncGenerator<JournalFrame> { yield { kind: 'history', events: [...base, { type: 'turn/end', seq: 4, data: { turn: 1 } }, { type: 'turn/start', seq: 5, data: { turn: 2 } }] } },
      openStatus: () => {}, openFinal: () => {}, runSource: () => source,
    })))
    await rtl.waitFor(() => {
      if (!(pv.container.querySelector('[data-testid="research-header-pill"]')?.textContent ?? '').includes(zh.pillResearching)) throw new Error('wait pill')
    })
    assert.doesNotMatch(pv.container.textContent ?? '', new RegExp(zh.pillDelivered))
    pv.unmount()
  } finally { rtl.cleanup() }
})

test('useStatusFeed：切会话首帧屏蔽旧 trust、revealStatusTab 换引用不重启流、未交付工作稿不标 face.delivered', async () => {
  const ctrl = makeStreamController()
  let followCalls = 0
  const trackingFollow = (target: FollowTarget, signal: AbortSignal) => {
    followCalls += 1
    return ctrl.follow(target, signal)
  }
  const run = makeMaliciousRunSource({
    tree: {
      drt_one: {
        'question.md': '# Q\n\nBody\n',
        'final.md': '# Draft only\n\nNot presented yet.\n',
      },
    },
  })
  const seenBySession = new Map<string, StatusFeed[]>()
  const baseProps = makeBaseProps({
    sessionId: SessionId('s1'),
    follow: trackingFollow,
    runSource: () => run.source,
    revealStatusTab: () => {},
  })
  let currentSid = 's1'
  const view = render(createElement(Harness, {
    props: baseProps,
    onFeed: (feed: StatusFeed) => {
      const list = seenBySession.get(currentSid) ?? []
      list.push(feed)
      seenBySession.set(currentSid, list)
    },
  }))
  try {
    await act(async () => {
      ctrl.emitHistory('s1', [toolCall({ name: 'write', arguments: { file_path: 'drt_one/question.md' } })])
      await flushMicrotasks(20)
    })
    const s1Last = seenBySession.get('s1')?.at(-1)
    assert.equal(s1Last?.trust.kind, 'bound')
    assert.equal(s1Last?.face?.delivered, false, '仅 final.md 在盘且无 present 时 face.delivered 必须为 false')
    assert.equal(followCalls, 1)

    view.rerender(createElement(Harness, {
      props: { ...baseProps, revealStatusTab: () => {} },
      onFeed: (feed: StatusFeed) => {
        const list = seenBySession.get(currentSid) ?? []
        list.push(feed)
        seenBySession.set(currentSid, list)
      },
    }))
    await flushUi(act, 2)
    assert.equal(followCalls, 1, '仅 revealStatusTab 引用变化不得重启 journal follow 流')

    currentSid = 's2'
    view.rerender(createElement(Harness, {
      props: { ...baseProps, sessionId: SessionId('s2') },
      onFeed: (feed: StatusFeed) => {
        const list = seenBySession.get(currentSid) ?? []
        list.push(feed)
        seenBySession.set(currentSid, list)
      },
    }))
    const s2First = seenBySession.get('s2')?.[0]
    assert.equal(s2First?.trust.kind, 'unbound', '切会话首帧不得泄露旧会话 bound trust')
  } finally {
    view.unmount()
  }
})

test('ResearchStatusTab：终稿缺失时重试反馈与状态语义不得报已交付', async () => {
  const { createFinalAvailabilityStore } = await import('../../../../packages/deep-research-pack/src/client/contract/final-availability-store.ts')
  const { source } = makeMaliciousRunSource({
    tree: { drt_miss: { 'question.md': '# Q\n\n课题\n' } },
  })
  const finalAvailability = createFinalAvailabilityStore({ runSource: () => source })
  const events = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, data: { callId: 'w1', name: 'write', arguments: { file_path: 'drt_miss/question.md' } } },
    { type: 'deliverables/presented', seq: 3, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_miss/final/v1.md' }] } },
    { type: 'turn/end', seq: 4, data: { turn: 1, reason: { kind: 'error', error: { code: 'MALFORMED_RESPONSE', message: 'boom' } } } },
  ]
  const ctrl = makeStreamController()
  const view = render(createElement(ResearchStatusTab, makeBaseProps({
    sessionId: SessionId('s-miss'),
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    runSource: () => source,
    finalAvailability,
  })))
  try {
    await act(async () => {
      ctrl.emitHistory('s-miss', events)
      await flushMicrotasks(25)
    })
    assert.ok(view.container.querySelector('[data-testid="status-final-missing"]') !== null, '终稿缺失应渲染 status-final-missing 横幅')
    const retryBtn = view.container.querySelector('[data-testid="status-recovery-resync"]')
    assert.ok(retryBtn !== null, '应渲染 status-recovery-resync 重试按钮')
    fireEvent.click(retryBtn)
    await flushUi(act, 6)
    const feedback = view.container.querySelector('[data-testid="status-retry-feedback"]')?.textContent ?? ''
    assert.equal(feedback, zh.statusRetryRecovered, 'finalMissing=true 时重试反馈不得宣称报告已交付')
    assert.equal(view.container.querySelector('[data-testid="status-delivered-badge"]'), null)
  } finally {
    view.unmount()
  }
})

test('ResearchStatusTab：非空草稿点击自救询问时经 appendPayloadOf 前置换行', async () => {
  const inserted: string[] = []
  const run = makeMaliciousRunSource({ tree: { drt_demo: { 'question.md': '# Q\n\nBody\n' } } })
  const deadEvents = [
    { type: 'tool/call', seq: 1, data: { name: 'write', arguments: { file_path: 'drt_demo/question.md' } } },
    { type: 'turn/end', seq: 2, data: { turn: 1, reason: { kind: 'error', error: { code: 'MALFORMED_RESPONSE', message: 'boom' } } } },
  ]
  const ctrl = makeStreamController()
  const view = render(createElement(ResearchStatusTab, makeBaseProps({
    sessionId: SessionId('s-prefill'),
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    runSource: () => run.source,
    useInput: makeSelectorHook(makeInputState({ draft: '已有问题' })),
    inputActions: makeInputActions({
      captureInsertion: () => ({ start: 4, end: 4, draftRev: 1 }),
      insertText: (text: string) => { inserted.push(text); return true },
      setDraft: () => {},
    }),
  })))
  try {
    await act(async () => {
      ctrl.emitHistory('s-prefill', deadEvents)
      await flushMicrotasks(25)
    })
    const askBtn = view.container.querySelector('[data-testid="status-recovery-ask-lead"]')
    assert.ok(askBtn !== null, '流异常时应渲染自救询问按钮')
    fireEvent.click(askBtn)
    assert.deepEqual(inserted, [`\n${zh.statusRecoveryAskPrompt}`], 'ResearchStatusTab.askLeadForStatus 必须经 appendPayloadOf 前置换行')
  } finally {
    view.unmount()
  }
})

test('useStatusFeed：重开后进入 hitl_pending 清 delivery；final/ 不可读既不误报悬空也不报已交付', async () => {
  const ctrl = makeStreamController()
  const unreadFinalRun = makeMaliciousRunSource({
    tree: {
      drt_reopen: {
        'question.md': '# Q\n\nBody\n',
        'delivered.json': JSON.stringify({
          version: 1, slug: 'drt_reopen', acceptedAt: '2026-12-23T00:00:00Z',
          gate: { status: 'PASS' }, present: { path: 'drt_reopen/final/v1.md', version: 1 },
        }),
        final: { 'v1.md': '# V1\n' },
      },
    },
    dirFaults: { 'drt_reopen/final': 'unreadable' },
  })
  const feedRef: { current: StatusFeed | undefined } = { current: undefined }
  const view = render(createElement(Harness, {
    props: makeBaseProps({
      sessionId: SessionId('s-reopen-hitl'),
      follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
      runSource: () => unreadFinalRun.source,
    }),
    onFeed: (feed: StatusFeed) => { feedRef.current = feed },
  }))
  try {
    await act(async () => {
      ctrl.emitHistory('s-reopen-hitl', [
        { type: 'tool/call', seq: 1, time: 1, data: { turn: 1, callId: 'w1', name: 'write', arguments: { file_path: 'drt_reopen/question.md' } } },
      ])
      await flushMicrotasks(25)
    })
    assert.equal(feedRef.current?.reads.final, 'unreadable')
    assert.equal(feedRef.current?.receiptDangling, false, 'final/ 不可读不得误报悬空回执')
    assert.equal(feedRef.current?.delivery, null, 'final/ 不可读不得将未核验回执当已交付')

    await act(async () => {
      ctrl.emitHistory('s-reopen-hitl', [
        { type: 'tool/call', seq: 1, time: 1, data: { turn: 1, callId: 'w1', name: 'write', arguments: { file_path: 'drt_reopen/question.md' } } },
        { type: 'deliverables/presented', seq: 2, time: 2, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_reopen/final/v1.md' }] } },
        { type: 'tool/call', seq: 3, time: 3, data: { turn: 2, callId: 'w2', name: 'edit', arguments: { file_path: 'drt_reopen/findings.md' } } },
        { type: 'tool/call', seq: 4, time: 4, data: { turn: 2, callId: 'a1', name: 'ask_user_question', arguments: { questions: [{ id: 'hitl2_delivery', header: 'Review' }] } } },
      ])
      await flushMicrotasks(20)
    })
    assert.equal(feedRef.current?.delivery, null, '重开后进入 hitl_pending 仍必须清除 delivery')
    assert.equal(feedRef.current?.face?.delivered, false)
  } finally {
    view.unmount()
  }
})

// 自 tests/cockpit/lib/run/health.spec.ts 迁入：真实 useStatusFeed 30s tick 推动 health.stalled 从 false 翻为 true。
test('BUG-351 useStatusFeed：30s 定时 tick 推动 now 并将静默故障翻为 stalled', async () => {
  const START = 1_800_000_000_000
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], now: START })
  onTestFinished(() => { vi.useRealTimers() })
  const ctrl = makeStreamController()
  const run = makeMaliciousRunSource({ tree: {} })
  const feedRef: { current: StatusFeed | undefined } = { current: undefined }
  const view = render(createElement(Harness, {
    props: makeBaseProps({
      sessionId: SessionId('s-health-tick'),
      follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
      runSource: () => run.source,
    }),
    onFeed: (feed: StatusFeed) => { feedRef.current = feed },
  }))
  try {
    await act(async () => {
      ctrl.emitHistory('s-health-tick', [
        { type: 'turn/start', seq: 1, time: START - 29 * 60_000 - 40_000, data: { turn: 1 } },
        { type: 'llm/retry', seq: 2, time: START - 29 * 60_000 - 40_000, data: { turn: 1, failure: { message: 'TIMEOUT' } } },
      ])
      await flushMicrotasks(10)
    })
    assert.equal(feedRef.current?.health?.stalled, false, '未到 30min 静默阈值前不应报 stalled')
    await act(async () => {
      vi.advanceTimersByTime(30_000)
      await flushMicrotasks(10)
    })
    assert.equal(feedRef.current?.health?.stalled, true, '30s tick 跨过阈值后必须翻为 stalled')
  } finally {
    view.unmount()
  }
})

// ── 自 v60-reading-contracts.spec.ts 归位：S4 待决定不打断 ──
// 负例留证 2026-12-09：useStatusFeed 在 HITL 挂起 false→true 时自动 revealStatusTab
// （avoidFullscreenOcclusion），把正在读的终稿切走（走查第 8 站）。
// 红配方：恢复 useStatusFeed 里挂起迁移时的 revealStatusTab(...) 调用。
test('V6.0 S4：HITL 挂起到达时状态页不再自动抢跳（revealStatusTab 零调用）', async () => {
  const revealCalls: unknown[] = []
  const runLive = makeMaliciousRunSource({ tree: { drt_demo: { 'question.md': '# Q\n\n课题\n', final: { 'v1.md': '# v1\n\n正文\n' } } } })
  const queue: unknown[] = []
  let closed = false
  const follow = async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'history', events: [{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_demo/question.md' } } }] }
    while (!closed) {
      while (queue.length > 0) { const ev = queue.shift(); if (ev !== undefined) yield { kind: 'event', event: ev } }
      await new Promise(r => setTimeout(r, 8))
    }
  }
  const liveSid = SessionId('s-live-v60')
  render(createElement(ResearchStatusTab, makeResearchStatusTabProps({
    sessionId: liveSid,
    t: tZh,
    follow,
    runSource: () => runLive.source,
    revealStatusTab: (opts) => { revealCalls.push(opts ?? {}) },
    openFinal: () => {},
    useSession: makeSelectorHook(makeSessionSnapshot({ sessionId: liveSid })),
    useSessions: makeSelectorHook(makeSessionListState()),
    useSessionStatus: makeSelectorHook(makeSessionStatusSnapshot()),
  })))
  try {
    await flushUi(act, 6)
    assert.deepEqual(revealCalls, [], '前置：初始挂载不触发 reveal')
    queue.push({ type: 'tool/call', seq: 2, time: 2, data: { callId: 'ask1', name: 'ask_user_question', arguments: { questions: [{ id: 'hitl2_delivery', header: '交付审阅' }] } } })
    await new Promise(r => setTimeout(r, 120))
    assert.deepEqual(revealCalls, [], 'V6.0 S4：挂起到达不自动抢跳——用户在读什么就留在哪里（侧栏角标 + 问卡在对话里）')
  } finally { closed = true; cleanup() }
})

// 2026-12-31 真 run 实测：状态页首帧 `未开始` badge 与 `正在读取研究状态…` 同屏（F05）。
// 红配方：把 phaseBadge 的 firstReadLoading 分支删掉 → 本例红（首帧回落 statusFocusIdle）。
test('状态页首帧 loading：badge 是「读取中…」，不是「未开始」（F05）', async () => {
  const ctrl = makeStreamController()
  const slowList = createDeferred()
  const source = makeMaliciousRunSource({
    tree: { drt_alpha: { 'question.md': '# Alpha 问题\n\n详细正文内容\n' } },
    deferredPaths: { drt_alpha: slowList },
  })
  const props = makeBaseProps({
    follow: (target: FollowTarget, signal: AbortSignal) => ctrl.follow(target, signal),
    runSource: () => source.source,
  })
  const view = render(createElement(ResearchStatusTab, props))
  try {
    await act(async () => {
      ctrl.emitHistory('s1', [toolCall({ name: 'write_file', arguments: { path: 'drt_alpha/question.md' } })])
      await flushMicrotasks()
    })
    const text = view.container.textContent ?? ''
    assert.match(text, /正在读取研究状态/, '首帧仍在扫描')
    assert.match(text, /读取中…/, 'loading 的 phase 徽标')
    assert.doesNotMatch(text, /(?<!尚)未开始/, '未落定的读取不得伪称未开始')
    assert.doesNotMatch(text, /尚未开始研究活动/, '未落定的读取也不得冒充未开始活动')
  } finally {
    slowList.resolve()
    await flushMicrotasks(15)
    view.unmount()
  }
})
