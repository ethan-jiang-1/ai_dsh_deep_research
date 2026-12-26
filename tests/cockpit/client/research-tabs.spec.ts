// 负例留证 2026-12-09：BUG-751——未绑定态同屏写「未开始」与「研究中」；红配方：idle 分支改回 statusNoActivity → 本例红。
// research-tabs.spec.ts — 状态/图谱页签的 keyless 静态渲染（react-dom/server）。
//
// 覆盖边界：两页签在没有数据时的空态壳与机器标记；配置/终稿页签依赖 primitives 的 CSS 模块
// （Modal / MarkdownText），tsx 测试加载器无法解析 .css，故其组件行为归 client-load 真机档。
// 反证：把 `data-research-face` 或空态文案删掉 → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import type { TeamProjection, TeamTaskView } from '@deepseek-ai/dsh-agent-team/client'
import { loadRtl } from '../client-dom-helpers.ts'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import type { Follow } from '../../../packages/deep-research-pack/src/client/contract/session-follow.ts'
import { ResearchStatusTab, type JournalFrame, type ResearchStatusTabProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx'
import { ResearchGraphTab, type ResearchGraphTabProps } from '../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx'
import { ResearchTabMenuItem, type ResearchTabMenuItemProps } from '../../../packages/deep-research-pack/src/client/sidebar/ResearchTabMenuItem.tsx'
import { ResearchHeaderPill, type ResearchHeaderPillProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx'
import { RESEARCH_STATUS_TAB_KIND } from '../../../packages/deep-research-pack/src/client/contract/keys.ts'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

function selectorHookOf<T>(value: T): SnapshotSelectorHook<T> {
  return <S>(sel: (s: T) => S): S => sel(value)
}

const zhDict: Readonly<Record<string, string>> = zh
const tZh = (key: string, params: Record<string, unknown> = {}): string =>
  String(zhDict[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))

const emptySession = stubAs<SessionSnapshot>({})
const emptySessions: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }
const emptyStatuses: SessionStatusSnapshot = new Map()
const emptyRunSource: RunSource = {
  list: async () => ({ ok: false, reason: 'missing' }),
  read: async () => ({ ok: false, reason: 'missing' }),
  version: async () => ({ ok: false, reason: 'missing' }),
}

const sharedTabProps = {
  sessionId: 'session-test' as SessionId,
  t: tZh,
  useSession: selectorHookOf(emptySession),
  useSessions: selectorHookOf(emptySessions),
  useSessionStatus: selectorHookOf(emptyStatuses),
  openFinal: () => {},
  openOwner: () => {},
  follow: async function* (): AsyncGenerator<JournalFrame> {},
  runSource: () => emptyRunSource,
  revealStatusTab: () => {},
  useTabInfo: () => stubAs<ReturnType<ResearchStatusTabProps['useTabInfo']>>({
    tab: stubAs<ReturnType<ResearchStatusTabProps['useTabInfo']>['tab']>({ visible: true }),
  }),
}

test('研究状态：空态渲染 + data-research-face 机器标记（BUG-751）', () => {
  const html = renderToStaticMarkup(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>(sharedTabProps)))
  assert.match(html, /data-research-face="unbound"/, '状态页必须暴露机器可读数据面')
  assert.match(html, /本会话尚未绑定研究 run/, '未绑定空态如实说明')
  assert.match(html, /（研究中，暂无可见动作）/, '无活动流时的空态')
})

test('研究图谱：空态渲染 + 只读边界', () => {
  const html = renderToStaticMarkup(createElement(ResearchGraphTab, stubAs<ResearchGraphTabProps>(sharedTabProps)))
  assert.match(html, /研究图谱/)
  assert.match(html, /只读观察/)
  assert.match(html, /还没有团队投影/, '无 Team 投影时不画假图')
})

test('研究图谱：有依赖边时画 DAG 并折叠全量节点列表，仅点击选中后聚焦详情', () => {
  const teamProjection = stubAs<TeamProjection>({
    enabled: true,
    tasks: [
      stubAs<TeamTaskView>({ id: 'W1' as TeamTaskView['id'], subject: 'W1 侦察', status: 'completed', ownerName: 'Scout-1', blockedBy: [] }),
      stubAs<TeamTaskView>({ id: 'W2' as TeamTaskView['id'], subject: 'W2 综合', status: 'in_progress', ownerName: 'Scout-1', blockedBy: ['W1' as TeamTaskView['id']] }),
    ],
  })
  const edgeSessions = stubAs<SessionListState>({
    ids: ['session-test' as SessionId],
    byId: {},
    phase: 'ready',
    projectionsBySession: {
      ['session-test' as SessionId]: {
        state: 'ready',
        error: null,
        values: { agentTeam: teamProjection },
      },
    },
  })
  const edgeProps = stubAs<ResearchGraphTabProps>({
    ...sharedTabProps,
    useSessionStatus: selectorHookOf(emptyStatuses),
    useSessions: selectorHookOf(edgeSessions),
  })
  const html = renderToStaticMarkup(createElement(ResearchGraphTab, edgeProps))
  assert.match(html, /data-testid="graph-all-nodes"/, '有边时全量节点列表默认折叠进 details')
  assert.doesNotMatch(html, /data-testid="graph-selected-node"/, '未点击节点前不展开聚焦详情卡')
  assert.match(html, /第 1 波次/, '中文界面波次标题必须本地化')
  assert.doesNotMatch(html, /\bWAVE\s+1\b/, '中文界面不得残留硬编码 WAVE 英文标题')
  assert.doesNotMatch(html, /\btop-level\b/, '中文界面不得残留硬编码 top-level')
})

test('ResearchTabMenuItem：仅研究类页签渲染「打开方法与档案」，点击调用 openHub 与 dismiss', async () => {
  type MenuTab = ResearchTabMenuItemProps['tab']
  const nonResearch = renderToStaticMarkup(createElement(ResearchTabMenuItem, stubAs<ResearchTabMenuItemProps>({
    tab: stubAs<MenuTab>({ id: 't1' as MenuTab['id'], kind: 'file-preview', contentId: 'README.md', title: 'README.md' }),
    dismiss: () => {},
    openHub: () => {},
    t: tZh,
  })))
  assert.equal(nonResearch, '', '非研究类页签不应挂载工作台菜单项')

  const rtl = await loadRtl()
  let hubOpened = 0
  let dismissed = 0
  try {
    const { container } = rtl.render(createElement(ResearchTabMenuItem, stubAs<ResearchTabMenuItemProps>({
      tab: stubAs<MenuTab>({ id: 't2' as MenuTab['id'], kind: RESEARCH_STATUS_TAB_KIND, contentId: RESEARCH_STATUS_TAB_KIND, title: '研究状态' }),
      dismiss: () => { dismissed += 1 },
      openHub: () => { hubOpened += 1 },
      t: tZh,
    })))
    const item = container.querySelector('[role="menuitem"]')
    assert.ok(item !== null, '研究类页签应渲染 menuitem')
    assert.match(item.textContent ?? '', new RegExp(zh.tabMenuOpenHub))
    rtl.fireEvent.click(item)
    assert.equal(hubOpened, 1, '点击后应调用 openHub')
    assert.equal(dismissed, 1, '点击后应调用 dismiss')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-11-27：BUG-439——ResearchHeaderPill 使用默认 HoverCard（#2C2C2E 硬深色底）搭配
// 浅色主题文字 --dsw-alias-label-primary，导致浅色下黑底暗字不可辨；改用 inline 走主题随动底色。
// 红配方：去掉 ResearchHeaderPill 的 HoverCard inline 属性 → inline 类名缺失即红。
test('BUG-439 ResearchHeaderPill：HoverCard 使用 inline 主题随动表面（避免浅色模式黑底暗字）', async () => {
  const rtl = await loadRtl()
  try {
    const follow: Follow = async function* (): AsyncGenerator<JournalFrame> {
      yield {
        kind: 'history',
        events: [{ type: 'tool/call', data: { name: 'write_file', arguments: JSON.stringify({ path: 'drt_demo/question.md' }) } }],
      }
    }
    const { container } = rtl.render(createElement(ResearchHeaderPill, stubAs<ResearchHeaderPillProps>({
      sessionId: 's-pill' as SessionId,
      t: tZh,
      follow,
      openStatus: () => {},
      openFinal: () => {},
    })))
    const btn = await rtl.waitFor(() => {
      const el = container.querySelector('[data-testid="research-header-pill"]')
      if (el === null) throw new Error('wait pill')
      return el
    })
    const wrapper = btn.parentElement
    assert.ok(wrapper !== null && /\binline\b/.test(wrapper.className), `HoverCard 包装元素须含 inline 表面类，实际 className=${wrapper?.className}`)
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-05：BUG-600——ResearchHeaderPill 对 suppressed 启动态透传 slug 读取旧 delivered.json，
// 且消费 delivered.json 时未核验 final/vN.md 在盘存在，导致两种未交付场景均亮假绿「报告已就绪」。
// 红配方：slug 对 suppressed 放行或去掉 final/vN.md 在场核验 → 本例亮「报告已就绪」且误开旧/缺失终稿红。
test('BUG-600 ResearchHeaderPill：suppressed 立项预读与悬空 delivered.json 均不得亮「已就绪」或跳旧终稿', async () => {
  const rtl = await loadRtl()
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const run = makeMaliciousRunSource({
    tree: {
      drt_old: {
        final: { 'v1.md': '# Old\n\nDone\n' },
        'delivered.json': JSON.stringify({ version: 1, slug: 'drt_old', acceptedAt: '2026-12-01T00:00:00Z', gate: { status: 'PASS', exit: 0 }, final: { version: 1 }, present: { path: 'drt_old/final/v1.md', version: 1, callId: 'c-old' } }),
      },
      drt_dangling: {
        'question.md': '# Q\n\nBody\n',
        final: {},
        'delivered.json': JSON.stringify({ version: 1, slug: 'drt_dangling', acceptedAt: '2026-12-01T00:00:00Z', gate: { status: 'PASS', exit: 0 }, final: { version: 9 }, present: { path: 'drt_dangling/final/v9.md', version: 9, callId: 'c-9' } }),
      },
    },
  })
  try {
    const openedA: Array<[SessionId, string]> = []
    const followA: Follow = async function* (_sid, signal): AsyncGenerator<JournalFrame> {
      yield {
        kind: 'history',
        events: [
          { type: 'tool/call', seq: 1, time: 1, data: { name: 'skill', callId: 's1', arguments: { name: 'research-brief' } } },
          { type: 'tool/call', seq: 2, time: 2, data: { name: 'read', callId: 'r1', arguments: { file_path: 'drt_old/final.md' } } },
        ],
      }
      await new Promise<void>((r) => { signal.addEventListener('abort', () => { r() }, { once: true }) })
    }
    const { flushUi } = await import('../client-dom-helpers.ts')
    const viewA = rtl.render(createElement(ResearchHeaderPill, stubAs<ResearchHeaderPillProps>({
      sessionId: 's-600-kickoff' as SessionId,
      t: tZh,
      follow: followA,
      openStatus: () => {},
      openFinal: (sid, p) => { openedA.push([sid, p]) },
      runSource: () => run.source,
    })))
    await flushUi(rtl.act)
    const pillA = viewA.container.querySelector('[data-testid="research-header-pill"]')
    assert.ok(pillA !== null)
    rtl.fireEvent.click(pillA)
    assert.notEqual(pillA.textContent, zh.pillDelivered, 'suppressed 启动态不得亮绿色报告已就绪')
    assert.deepEqual(openedA, [], 'suppressed 点击不得打开 drt_old 终稿')
    viewA.unmount()

    const openedB: Array<[SessionId, string]> = []
    const followB: Follow = async function* (_sid, signal): AsyncGenerator<JournalFrame> {
      yield { kind: 'history', events: [{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_dangling/question.md' } } }] }
      await new Promise<void>((r) => { signal.addEventListener('abort', () => { r() }, { once: true }) })
    }
    const viewB = rtl.render(createElement(ResearchHeaderPill, stubAs<ResearchHeaderPillProps>({
      sessionId: 's-600-dangling' as SessionId,
      t: tZh,
      follow: followB,
      openStatus: () => {},
      openFinal: (sid, p) => { openedB.push([sid, p]) },
      runSource: () => run.source,
    })))
    await flushUi(rtl.act)
    const pillB = viewB.container.querySelector('[data-testid="research-header-pill"]')
    assert.ok(pillB !== null)
    rtl.fireEvent.click(pillB)
    assert.notEqual(pillB.textContent, zh.pillDelivered, '悬空 delivered.json（缺 final/v9.md）不得亮报告已就绪')
    assert.deepEqual(openedB, [], '悬空回执点击不得跳转到不存在的 final/v9.md')
    viewB.unmount()
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-09：BUG-735 / BUG-796 — 同一 run 的终稿页签按 contentId 去重且父目录含 drt_ 子串不误关。
test('BUG-735 / BUG-796 duplicateFinalTabIds：同 run 终稿保留 final.md 且父目录含 drt_ 子串不互关', async () => {
  const { duplicateFinalTabIds } = await import('../../../packages/deep-research-pack/src/client/contract/final-tab-dedupe.ts')
  const base = 'dsh-resource://file/session/s1/workspace/research-workspace/drt_x/'
  const tabs = [
    { sessionId: 's1', tabId: 't1', kind: 'research-final', contentId: base + 'final/v1.md' },
    { sessionId: 's1', tabId: 't2', kind: 'research-final', contentId: base + 'final.md' },
    { sessionId: 's2', tabId: 't3', kind: 'research-final', contentId: base + 'final.md' },
    { sessionId: 's1', tabId: 't4', kind: 'research-evidence', contentId: base + 'evidence/c1.md' },
    { sessionId: 's1', tabId: 't5', kind: 'research-final', contentId: 'dsh-resource://file/session/s1/workspace/research-workspace/drt_y/final.md' },
  ]
  assert.deepEqual(duplicateFinalTabIds(tabs), ['t1'])
  assert.equal(duplicateFinalTabIds(tabs.filter(t => !t.contentId.endsWith('/final.md'))).length, 0)

  const parentBase = 'dsh-resource://file/session/s1/projects/my_drt_workspace/'
  assert.deepEqual(duplicateFinalTabIds([
    { sessionId: 's1', tabId: 't-alpha', kind: 'research-final', contentId: parentBase + 'drt_alpha/final.md' },
    { sessionId: 's1', tabId: 't-beta', kind: 'research-final', contentId: parentBase + 'drt_beta/final/v1.md' },
  ]), [])
  assert.deepEqual(duplicateFinalTabIds([
    { sessionId: 's1', tabId: 't-a1', kind: 'research-final', contentId: parentBase + 'drt_alpha/final/v1.md' },
    { sessionId: 's1', tabId: 't-a2', kind: 'research-final', contentId: parentBase + 'drt_alpha/final.md' },
  ]), ['t-a1'])
})

// 负例留证 2026-12-06：BUG-653 / BUG-655 / BUG-707 / BUG-715 — 队员子会话回溯父 Lead、右栏状态页签跨窗格聚焦、视图切回 overview 与 preferNewPane 真分屏。
test('BUG-653 队员子会话：观察面回溯父 Lead 会话（顶栏胶囊 / 状态 / 交付监听）', async () => {
  const { useObservedSessionId } = await import('../../../packages/deep-research-pack/src/client/contract/session-observation.ts')
  const { watchDelivery } = await import('../../../packages/deep-research-pack/src/client/contract/delivery-watch.ts')
  const { ResearchStatusTab: StatusTabComp } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx')
  const subSnap = { subagent: { address: { parentSessionId: 'ses_lead' as SessionId } } }
  assert.equal(useObservedSessionId(((<T>(sel: (s: unknown) => T) => sel(subSnap)) as never), 'ses_child' as SessionId), 'ses_lead')
  assert.equal(useObservedSessionId(((<T>(sel: (s: unknown) => T) => sel({})) as never), 'ses_child' as SessionId), 'ses_child')
  assert.equal(useObservedSessionId(undefined, 'ses_child' as SessionId), 'ses_child')

  const followed: unknown[] = []
  const follow: Follow = (sid, signal) => (async function* () {
    followed.push(sid)
    if (followed.length < 0) yield { kind: 'history', events: [] }
    await new Promise<void>((r) => { signal.addEventListener('abort', () => r(), { once: true }) })
  })()
  const rtl = await loadRtl()
  const { flushUi, makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  try {
    const run = makeMaliciousRunSource({ tree: {} })
    rtl.render(createElement(ResearchHeaderPill, stubAs<ResearchHeaderPillProps>({
      sessionId: 'ses_child' as SessionId, t: tZh, useSession: (sel: (s: unknown) => unknown) => sel(subSnap),
      follow, runSource: () => run.source, openStatus: () => {}, openFinal: () => {},
    } as never)))
    await flushUi(rtl.act, 4)
    assert.deepEqual(followed, ['ses_lead'])
    rtl.cleanup()

    followed.length = 0
    rtl.render(createElement(StatusTabComp, {
      sessionId: 'ses_child' as SessionId, t: tZh, useSession: (sel: (s: unknown) => unknown) => sel(subSnap),
      useSessions: (sel: (s: unknown) => unknown) => sel({ projectionsBySession: {} }),
      useSessionStatus: (sel: (s: unknown) => unknown) => sel(new Map()),
      useTabInfo: () => ({ sidebar: { fullscreen: false }, tab: { navigation: { address: '' }, actions: { openResource: () => {} } } }),
      follow, runSource: () => run.source, revealStatusTab: () => {}, openFinal: () => {},
    } as never))
    await flushUi(rtl.act, 4)
    assert.ok(followed.length > 0 && followed.every(s => s === 'ses_lead'))
  } finally { rtl.cleanup() }

  const watched: unknown[] = []
  const dispose = watchDelivery({
    follow: (sid, signal) => (async function* () { watched.push(sid); await new Promise<void>((r) => { signal.addEventListener('abort', () => r(), { once: true }) }) })(),
    openFinal: () => {},
    mounted: { getSnapshot: () => 'ses_child' as SessionId, subscribe: () => () => {} },
    isObserverOnly: sid => sid === 'ses_child',
  })
  assert.deepEqual(watched, [])
  dispose()
})

test('BUG-655 / BUG-707 / BUG-715 createRightbarNav：跨窗格聚焦去重、overview 切回信号与 preferNewPane 真分屏迁移', async () => {
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { RESEARCH_STATUS_TAB_KIND: STATUS_KIND } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')
  const focused: string[] = []; let openTabCalls = 0
  const baseHost = {
    openResource: () => {}, openTab: () => { openTabCalls += 1 },
    mounted: { getSnapshot: () => 's-main' }, isExpanded: () => false, toggleExpanded: () => {},
    tabsIn: (sid: string) => sid === 's-main' ? [{ id: 'tab-final', kind: 'research-final' }, { id: 'tab-status-sibling', kind: STATUS_KIND }] : [],
    focus: (id: string) => { focused.push(id) },
  }
  const nav = createRightbarNav(baseHost as never, { openSession: () => {} } as never, () => {})
  const seen: Array<{ view: string; nodeId: string | null }> = []
  const unsub = nav.requestedStatusView.subscribe(() => {
    const req = nav.requestedStatusView.get()
    if (req !== null) { seen.push({ view: req.view, nodeId: req.nodeId ?? null }); nav.requestedStatusView.clear() }
  })
  nav.revealGraphTab('W2')
  nav.revealStatusTab()
  assert.deepEqual(focused, ['tab-status-sibling', 'tab-status-sibling'])
  assert.equal(openTabCalls, 0)
  assert.deepEqual(seen, [{ view: 'graph', nodeId: 'W2' }, { view: 'overview', nodeId: null }])
  unsub(); nav.dispose()

  const ops: unknown[] = []
  let tabs = [{ id: 'tab-status-1', kind: RESEARCH_STATUS_TAB_KIND }, { id: 'tab-final-1', kind: 'research-final' }]
  let allowSplit = true
  const navSplit = createRightbarNav({
    ...baseHost, isExpanded: () => true, tabsIn: () => tabs,
    openTab: (tabKind: string, opts?: unknown) => { ops.push({ kind: 'openTab', tabKind, opts }) },
    split: () => { if (!allowSplit) return undefined; ops.push({ kind: 'split' }); tabs = [...tabs, { id: 'tab-guide-2', kind: 'guide' }]; return 'pane-2' },
    close: (id: string) => { ops.push({ kind: 'close', id }) },
    focus: (id: string) => { ops.push({ kind: 'focus', id }) },
  } as never, { openSession: () => {} } as never, () => {})
  navSplit.revealStatusTab(undefined, { preferNewPane: true })
  assert.deepEqual(ops, [
    { kind: 'split' },
    { kind: 'openTab', tabKind: RESEARCH_STATUS_TAB_KIND, opts: { paneId: 'pane-2', replaceTab: 'tab-guide-2' } },
    { kind: 'close', id: 'tab-status-1' },
  ])
  ops.length = 0; allowSplit = false
  navSplit.revealStatusTab(undefined, { preferNewPane: true })
  assert.deepEqual(ops, [{ kind: 'focus', id: 'tab-status-1' }])
  navSplit.dispose()
})
