// ui-perturbation-contract.spec.mjs — 跨面板五大永恒扰动契约（v3，替代按 BUG 编号堆点状用例）。
//
// 覆五类 UI/UX 常见扰动，确保任何面板改版都不在跨态切变下静默失守：
//   P1 途中切语言（zh ↔ en）：不断流、不隐藏宿主、不丢未保存草稿（BUG-476 / BUG-658）；
//   P2 途中切布局形态（全屏 ↔ 侧栏重挂、窄屏折叠 ↔ 展开）：阅读态保留、折叠态即时反馈不延迟回放（BUG-656 / BUG-678）；
//   P3 非破坏性草稿预填环（空框 / 重复 / 手改 / 发送清空后恢复 / 无 useInput，BUG-640 / BUG-669）；
//   P4 异步写盘不阻塞兄弟控件 & 切工作区立即清旧目录（BUG-663 / BUG-666）；
//   P5 唯一门面离场守卫全通道矩阵：覆盖 backToChat / selectPanel / openSession / openMember / archiveSession /
//      workspace.add / session.new，守卫拒离时全部零突变，放行后全部直达（BUG-649/650/660/676/677）。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { AssertionError } from 'node:assert/strict'
import { createDeferred, flushUi, loadRtl, makeMaliciousRunSource } from '../client-dom-helpers.ts'
import { createElement, type ReactNode } from 'react'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../../vendor/dsh/packages/client/locale/src/client/index.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { MainPanelId, PanelInfo } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import type { ShortcutCatalogEntry, ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { Entry, Outcome, RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import { DefaultsPanel } from '../../../packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx'
import { createDefaultsStore } from '../../../packages/deep-research-pack/src/client/defaults/store.ts'
import { MethodCoachPanel, type MethodCoachPanelProps } from '../../../packages/deep-research-pack/src/client/method-library/coach.tsx'
import { useBriefSlides } from '../../../packages/deep-research-pack/src/client/research-final/panel-state.ts'
import { prefillActionOf } from '../../../packages/deep-research-pack/src/client/contract/prefill.ts'
import { ResearchHubPanel, type ResearchHubPanelProps } from '../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx'
import { ResearchSidebarBrowser, type ResearchSidebarBrowserProps } from '../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx'
import {
  createHubNavControl,
  createRightbarNav,
  type WorkspaceNavLike,
} from '../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts'
import { registerResearchSidebar } from '../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts'
import { RESEARCH_HUB_PANEL_ID, RESEARCH_SIDEBAR_SLOT } from '../../../packages/deep-research-pack/src/client/contract/keys.ts'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import {
  createDshClientBench,
  makeObservable,
  type ShortcutModifierName,
} from '../dsh-client-bench-helpers.ts'
import type { ClientSessionRowSeam } from '../../../packages/deep-research-pack/src/client/contract/dsh-seam.ts'

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

function selectorHookOf<T>(value: T): SnapshotSelectorHook<T> {
  return <S>(sel: (s: T) => S): S => sel(value)
}

function makePackTranslator(table: Readonly<Record<string, string>>) {
  return (key: string, params: Record<string, unknown> = {}): string =>
    String(table[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))
}

function makeShortcutEntry(id: string, label: string, code: string, modifiers: readonly ShortcutModifierName[]): ShortcutCatalogEntry {
  return {
    id: id as ShortcutCommandId,
    label,
    aliases: [],
    keys: [],
    aria: label,
    binding: { code, modifiers: [...modifiers] },
    modified: false,
    conflicts: [],
    issue: null,
  }
}

function isWorkspaceNav(value: unknown): value is WorkspaceNavLike {
  return typeof value === 'object' && value !== null && 'openSession' in value && typeof value.openSession === 'function'
}

const tZh = makePackTranslator(zh)
const tEn = makePackTranslator(en)

afterEach(async () => {
  const rtl = await loadRtl()
  rtl.cleanup()
})

test('P1 永恒扰动（途中切 zh ↔ en）：DefaultsPanel 保留草稿且 MethodCoachPanel 不断流/不隐藏', async () => {
  const rtl = await loadRtl()
  const ctx = new Context()
  const runtime = new LocaleRuntime(stubAs<ConstructorParameters<typeof LocaleRuntime>[0]>(ctx))
  runtime.register('deepResearchPack', { zh, en })
  runtime.setLocale('zh')

  let ensureCalls = 0
  const ensure: MethodCoachPanelProps['ensure'] = async (_sid, draftKey) => {
    ensureCalls += 1
    return {
      id: `method-coach-${draftKey}` as SessionId,
      reference: {
        release: () => {},
        ready: Promise.resolve(),
        binding: { session: { getSnapshot: () => ({ openState: 'open' }) } },
      },
    }
  }

  const store = createDefaultsStore({
    readText: async () => JSON.stringify({ schema: 1, revision: 1 }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [],
    execute: async () => ({ ok: true, value: { result: { kind: 'success', text: 'ok revision=2' } } }),
  })

  try {
    const t0 = runtime.bind('deepResearchPack')
    const defaultsView = rtl.render(createElement(DefaultsPanel, {
      sessionId: 's-p1' as SessionId,
      store,
      t: (k, p) => t0(k, p),
    }))
    await rtl.waitFor(() => {
      const btn = defaultsView.container.querySelector('[data-testid="defaults-depth"]')
      if (!(btn instanceof HTMLButtonElement) || btn.disabled) throw new Error('wait defaults ready')
    })
    const aud = defaultsView.container.querySelector('[data-testid="defaults-audience"]')
    assert.ok(aud instanceof HTMLInputElement)
    rtl.fireEvent.change(aud, { target: { value: 'Unsaved Audience Draft' } })

    runtime.setLocale('en')
    const t1 = runtime.bind('deepResearchPack')
    defaultsView.rerender(createElement(DefaultsPanel, {
      sessionId: 's-p1' as SessionId,
      store,
      t: (k, p) => t1(k, p),
    }))
    await flushUi(rtl.act, 2)
    assert.equal(aud.value, 'Unsaved Audience Draft', '切语言不得清空未提交受众草稿')
    rtl.cleanup()

    const coachView = rtl.render(createElement(MethodCoachPanel, {
      sessionId: 's-p1' as SessionId,
      draftKey: 'd-p1',
      visible: true,
      ensure,
      onStartInterview: async () => ({ ok: true }),
      title: '方法编辑',
      startLabel: '开始访谈',
      readyLabel: '就绪',
      pendingLabel: '开始中',
      startedLabel: '访谈已开始',
      t: (k, p) => tZh(k, p),
    }))
    await flushUi(rtl.act, 4)
    const startBtn = coachView.container.querySelector('[data-method-coach-start]')
    assert.ok(startBtn !== null)
    await rtl.act(async () => { rtl.fireEvent.click(startBtn) })
    await flushUi(rtl.act, 3)

    const host = coachView.container.querySelector('[data-method-coach-host]')
    assert.ok(host instanceof HTMLElement)
    assert.equal(host.style.display, 'flex')

    coachView.rerender(createElement(MethodCoachPanel, {
      sessionId: 's-p1' as SessionId,
      draftKey: 'd-p1',
      visible: true,
      ensure,
      onStartInterview: async () => ({ ok: true }),
      title: 'Method Editor',
      startLabel: 'Start interview',
      readyLabel: 'Ready',
      pendingLabel: 'Starting',
      startedLabel: 'Interview started',
      t: (k, p) => tEn(k, p),
    }))
    await flushUi(rtl.act, 4)
    assert.equal(ensureCalls, 1, '切语言（t 引用变更）不得重启教练会话')
    assert.equal(host.style.display, 'flex', '切语言后聊天宿主不得隐藏')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('P2 永恒扰动（布局形态切换）：useBriefSlides 跨重挂保页码且折叠侧栏即时 Toast 不滞后回放', async () => {
  const rtl = await loadRtl()
  let currentApi: ReturnType<typeof useBriefSlides> | null = null
  const setApi = (next: ReturnType<typeof useBriefSlides>): void => { currentApi = next }
  const getApi = (): ReturnType<typeof useBriefSlides> | null => currentApi
  function SlidesChild({ modeLabel }: { readonly modeLabel: string }): ReactNode {
    const snap = getApi()
    return createElement('div', { 'data-testid': 'slide-shell' }, `${modeLabel}:${String(snap?.slides.mode)}:${String(snap?.slides.index)}`)
  }
  function ParentShell({ fullscreen }: { readonly fullscreen: boolean }): ReactNode {
    setApi(useBriefSlides('s-1|drt_a|brief.json'))
    return fullscreen
      ? createElement('section', { key: 'studio' }, createElement(SlidesChild, { modeLabel: 'studio' }))
      : createElement('aside', { key: 'sidebar' }, createElement(SlidesChild, { modeLabel: 'sidebar' }))
  }
  const slidesView = rtl.render(createElement(ParentShell, { fullscreen: false }))
  const slidesApi = getApi()
  assert.ok(slidesApi !== null)
  rtl.act(() => {
    slidesApi.setMode(true)
    slidesApi.setIndex(2)
  })
  assert.equal(slidesView.container.textContent, 'sidebar:true:2')
  slidesView.rerender(createElement(ParentShell, { fullscreen: true }))
  assert.equal(slidesView.container.textContent, 'studio:true:2', '全屏换容器重挂必须保住幻灯模式与页码')
  rtl.cleanup()

  let currentNotice: { readonly seq: number; readonly message: string } | null = null
  const s1Id = 's-1' as SessionId
  const p2Sessions = stubAs<SessionListState>({
    phase: 'ready',
    ids: [s1Id],
    byId: { [s1Id]: stubAs<SessionListState['byId'][SessionId]>({ id: s1Id, title: 'R1', cwd: '/ws/a', updatedAt: 100 }) },
    projectionsBySession: {},
  })
  const p2Workspaces = stubAs<WorkspaceSnapshot>({
    phase: 'ready',
    items: [stubAs<WorkspaceSnapshot['items'][number]>({ workspaceId: 'w-a' as WorkspaceSnapshot['items'][number]['workspaceId'], title: 'WS-A', path: '/ws/a', sessionIds: [s1Id] })],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  })
  const makeProps = (wide: boolean): ResearchSidebarBrowserProps => stubAs<ResearchSidebarBrowserProps>({
    wide,
    expandSidebar: () => {},
    t: tZh,
    useSessions: selectorHookOf(p2Sessions),
    useWorkspaces: selectorHookOf(p2Workspaces),
    usePanelInfo: selectorHookOf(stubAs<PanelInfo>({ activePanelId: RESEARCH_HUB_PANEL_ID as MainPanelId })),
    useActionNotices: <T>(sel: (note: { readonly seq: number; readonly message: string } | null) => T): T => sel(currentNotice),
    openSession: () => {},
    openSessionFinal: () => {},
    backToChat: () => true,
    promoteSession: async () => {},
    chooseWorkspace: async () => {},
    renameSession: async () => {},
    pinSession: async () => {},
    unpinSession: async () => {},
    archiveSession: async () => {},
    unarchiveSession: async () => {},
  })
  const sbView = rtl.render(createElement(ResearchSidebarBrowser, makeProps(false)))
  currentNotice = { seq: 1, message: '面板内不可归档' }
  sbView.rerender(createElement(ResearchSidebarBrowser, makeProps(false)))
  await flushUi(rtl.act, 3)
  const alertEl = document.body.querySelector('[role="alert"]')
  assert.ok(alertEl !== null && (alertEl.textContent ?? '').includes('面板内不可归档'), '折叠态 !wide 必须即时以 Toast 展示提示')

  sbView.rerender(createElement(ResearchSidebarBrowser, makeProps(true)))
  await flushUi(rtl.act, 2)
  assert.equal(sbView.container.querySelector('[data-testid="research-sidebar-notice-dismiss"]'), null, '展开后不得在 noticeBar 回放已过期的折叠态提示')
})

test('P3 永恒扰动（非破坏性预填环）：空框 / 重复 / 手改 / 清空后再填 / 无 useInput 完整闭合', () => {
  const A = '请补充 A 维度'
  const B = '请补充 B 维度'
  assert.equal(prefillActionOf({ currentDraft: '', prefilledCopy: null, copyText: A }), 'replace')
  assert.equal(prefillActionOf({ currentDraft: '用户手写内容', prefilledCopy: null, copyText: A }), 'append')
  assert.equal(prefillActionOf({ currentDraft: A, prefilledCopy: A, copyText: A }), 'skip')
  assert.equal(prefillActionOf({ currentDraft: A, prefilledCopy: A, copyText: B }), 'replace')
  assert.equal(prefillActionOf({ currentDraft: `${A} + 补充`, prefilledCopy: A, copyText: B }), 'append')
  assert.equal(prefillActionOf({ currentDraft: '', prefilledCopy: A, copyText: A }), 'replace', '发送/清空后不得永久卡死 skip')
  assert.equal(prefillActionOf({ currentDraft: null, prefilledCopy: null, copyText: A }), 'append')
})

test('P4 永恒扰动（异步并发不锁兄弟 & 切工作区立即清旧目录）', async () => {
  const rtl = await loadRtl()
  const resolvers: Array<() => void> = []
  let executed = 0
  const store = createDefaultsStore({
    readText: async () => JSON.stringify({ schema: 1, revision: 1 }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [],
    execute: () => new Promise((resolve) => {
      executed += 1
      resolvers.push(() =>{  resolve({ ok: true, value: { result: { kind: 'success', text: `ok revision=${executed + 1}` } } }) })
    }),
  })

  const dView = rtl.render(createElement(DefaultsPanel, { sessionId: 's-p4' as SessionId, store, t: tZh }))
  await rtl.waitFor(() => {
    const btn = dView.container.querySelector('[data-testid="defaults-depth"]')
    if (!(btn instanceof HTMLButtonElement) || btn.disabled) throw new Error('wait ready')
  })
  const input = dView.container.querySelector('[data-testid="defaults-audience"]')
  const pill = dView.container.querySelector('[data-testid="defaults-source-academic"]')
  assert.ok(input instanceof HTMLInputElement && pill instanceof HTMLButtonElement)
  rtl.fireEvent.focus(input)
  rtl.fireEvent.change(input, { target: { value: 'Board' } })
  rtl.fireEvent.blur(input)
  await flushUi(rtl.act, 2)
  assert.equal(executed, 1, 'blur 必须触发写盘')
  assert.equal(pill.disabled, false, 'blur 写盘 pending 期间不得禁用兄弟 Pill')
  rtl.fireEvent.click(pill)
  while (resolvers.length > 0) {
    await rtl.act(async () => { resolvers.shift()?.() })
    await flushUi(rtl.act, 2)
  }
  assert.equal(executed, 2)
  rtl.cleanup()

  const sourceA = makeMaliciousRunSource({ tree: { 'drt_ws-a': { 'question.md': '# Q\nA\n' } } }).source
  const deferredB = createDeferred<Outcome<readonly Entry[]>>()
  const sourceB = makeMaliciousRunSource({ tree: { 'drt_ws-b': { 'question.md': '# Q\nB\n' } } }).source
  const pendingSourceB: RunSource = {
    ...sourceB,
    list: async (p: string, opts?: { readonly signal?: AbortSignal }) => (p === '.' ? deferredB.promise : sourceB.list(p, opts)),
  }
  let currentWs = '/ws/a'
  const sAId = 's-a' as SessionId
  const sBId = 's-b' as SessionId
  const sessionsState = stubAs<SessionListState>({
    ids: [sAId, sBId],
    byId: {
      [sAId]: stubAs<SessionListState['byId'][SessionId]>({ id: sAId, cwd: '/ws/a', updatedAt: 2 }),
      [sBId]: stubAs<SessionListState['byId'][SessionId]>({ id: sBId, cwd: '/ws/b', updatedAt: 1 }),
    },
    projectionsBySession: {},
  })
  const wsState = stubAs<WorkspaceSnapshot>({
    phase: 'ready',
    items: [
      stubAs<WorkspaceSnapshot['items'][number]>({ workspaceId: 'wa' as WorkspaceSnapshot['items'][number]['workspaceId'], title: 'A', path: '/ws/a', sessionIds: [sAId] }),
      stubAs<WorkspaceSnapshot['items'][number]>({ workspaceId: 'wb' as WorkspaceSnapshot['items'][number]['workspaceId'], title: 'B', path: '/ws/b', sessionIds: [sBId] }),
    ],
    archivedSessionIds: [],
  })
  const makeHubProps = (): ResearchHubPanelProps => stubAs<ResearchHubPanelProps>({
    t: tZh,
    useSessions: selectorHookOf(sessionsState),
    useWorkspaces: selectorHookOf(wsState),
    selectedWorkspacePath: { getSnapshot: () => currentWs, subscribe: () => () => {} },
    runSource: (sid: SessionId) => (sid === sAId ? sourceA : pendingSourceB),
    openSession: () => {},
    openStatus: () => {},
    openFinal: () => {},
    backToChat: () => {},
    startResearch: () => {},
  })
  const hubView = rtl.render(createElement(ResearchHubPanel, makeHubProps()))
  await rtl.waitFor(() => {
    if (hubView.container.querySelector('[data-hub-run-slug="ws-a"]') === null) throw new Error('wait A')
  })
  currentWs = '/ws/b'
  hubView.rerender(createElement(ResearchHubPanel, makeHubProps()))
  await flushUi(rtl.act, 2)
  assert.equal(hubView.container.querySelector('[data-hub-run-slug="ws-a"]'), null, '切工作区必须立刻清掉旧目录卡片')
  await rtl.act(async () => { deferredB.resolve({ ok: true, value: [] }) })
})

test('P5 永恒扰动（唯一门面离场守卫全通道矩阵）：全部离场入口统一服从 hubLeaveGuard', async () => {
  const calls: string[] = []
  const hubId = RESEARCH_HUB_PANEL_ID as MainPanelId
  const leadId = 's-lead' as SessionId
  const childId = 's-child' as SessionId
  const bench = await createDshClientBench({
    mainPanels: [hubId],
    initialPanelId: hubId,
    withRightbarTabs: true,
    shortcuts: [
      makeShortcutEntry('session.new', 'New', 'KeyN', ['meta']),
      makeShortcutEntry('workspace.add', 'Add', 'KeyO', ['meta']),
      makeShortcutEntry('session.archive', 'Archive', 'KeyA', ['meta', 'alt']),
    ],
    sessions: {
      phase: 'ready',
      ids: ['s-lead'],
      byId: { 's-lead': stubAs<ClientSessionRowSeam>({ id: leadId, cwd: '/ws/a', blank: false, retainedBy: { mainView: 1 } }) },
      projectionsBySession: {},
    },
    workspaces: { items: [{ workspaceId: 'w-a', title: 'A', path: '/ws/a', sessionIds: ['s-lead'] }] },
    uiWorkspace: {
      openSession: (t) => {
        const targetId = typeof t === 'string'
          ? t
          : 'childSessionId' in t && typeof t.childSessionId === 'string'
            ? t.childSessionId
            : ''
        calls.push(`openSession:${targetId}`)
      },
      archiveSession: async (id) => { calls.push(`archiveSession:${id}`) },
    },
  })

  try {
    let allowLeave = false
    const hubNav = createHubNavControl(bench.layout, hubId)
    hubNav.registerHubLeaveGuard(() => allowLeave)
    const uiWs = bench.ctx.get('uiWorkspace')
    assert.ok(isWorkspaceNav(uiWs))
    const rightNav = createRightbarNav(
      { openResource: () => {}, mounted: makeObservable('s-lead') },
      uiWs,
      () => { hubNav.backToChat() },
      hubNav.canLeaveActivePanel,
    )

    let chosenWs = 0
    let startedResearch = 0
    registerResearchSidebar(bench.ctx, {
      startResearch: () => { if (hubNav.canLeaveActivePanel()) startedResearch += 1 },
      openSession: (id) => { if (hubNav.canLeaveActivePanel()) rightNav.openSession(id) },
      openSessionFinal: (id, path) => { if (hubNav.canLeaveActivePanel()) rightNav.openSessionFinal(id, path) },
      backToChat: hubNav.backToChat,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => { chosenWs += 1 },
      canLeaveActivePanel: hubNav.canLeaveActivePanel,
      t: tZh,
    })
    await Promise.resolve()

    const shellEntry = bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT)[0]
    assert.ok(shellEntry !== undefined)
    const rawShellInjected = shellEntry.inject?.() ?? {}
    const shellProps = Object.assign(stubAs<{ selectPanel?: (id: MainPanelId) => void }>({}), rawShellInjected)

    // 1) 守卫拦截：全部通道均不得突变面板或触发底层调用
    assert.equal(hubNav.backToChat(), false)
    shellProps.selectPanel?.('settings' as MainPanelId)
    rightNav.openMember(leadId, childId)
    assert.equal(bench.shortcuts?.fireKey('KeyN', ['meta']), true)
    assert.equal(bench.shortcuts?.fireKey('KeyO', ['meta']), true)
    assert.equal(bench.shortcuts?.fireKey('KeyA', ['meta', 'alt']), true)
    assert.equal(bench.panelInfo.getSnapshot().activePanelId, hubId, '守卫拒绝期间 Hub 面板不得关闭')
    assert.deepEqual([...calls], [], '守卫拒绝期间不得发生 openSession / archiveSession')
    assert.equal(chosenWs, 0)
    assert.equal(startedResearch, 0)

    // 2) 放行后：全部离场通道正常工作
    allowLeave = true
    rightNav.openMember(leadId, childId)
    assert.equal(bench.shortcuts?.fireKey('KeyO', ['meta']), true)
    assert.equal(bench.shortcuts?.fireKey('KeyN', ['meta']), true)
    assert.equal(hubNav.backToChat(), true)
    assert.equal(bench.panelInfo.getSnapshot().activePanelId, null)
    assert.ok(calls.includes('openSession:s-child'))
    assert.equal(chosenWs, 1)
    assert.equal(startedResearch, 1)
  } finally {
    await bench.dispose()
  }
})

test('S1 client-dom-helpers：JSDOM Node.prototype 注册 util.inspect.custom，DOM 断言失败毫秒级返回紧凑标签', async () => {
  const { inspect } = await import('node:util')
  const inspectSym = Symbol.for('nodejs.util.inspect.custom')
  const protoWithInspect = Node.prototype as { readonly [inspectSym]?: unknown }
  assert.equal(typeof protoWithInspect[inspectSym], 'function', 'installClientDom 必须在 Node.prototype 注册 util.inspect.custom 防止 Node 24 递归展开卡顿')
  const btn = document.createElement('button')
  btn.id = 'probe-id'
  btn.setAttribute('data-testid', 'probe-btn')
  btn.className = 'primary compact'
  const summary = inspect(btn)
  assert.match(summary, /<button#probe-id\[data-testid="probe-btn"\]/, `自定义 inspect 应输出紧凑标签，实际：${summary}`)
  assert.ok(summary.length < 160, `自定义 inspect 输出须紧凑（<160 字符），实际 ${summary.length}`)

  const startedAt = Date.now()
  let caught: unknown = null
  try {
    assert.equal(btn, null)
  } catch (err) {
    caught = err
  }
  assert.ok(caught instanceof AssertionError)
  const serialized = inspect(caught)
  const actualSummary = inspect(caught.actual)
  const elapsedMs = Date.now() - startedAt
  assert.match(actualSummary, /<button#probe-id\[data-testid="probe-btn"\]/, 'err.actual 经 util.inspect 必须命中紧凑 DOM 摘要')
  assert.ok(serialized.length < 1_000, `AssertionError 序列化必须保持紧凑，实际长度 ${serialized.length}`)
  assert.ok(elapsedMs < 500, `DOM assert.equal + inspect 失败耗时须 <500ms，实际 ${elapsedMs}ms`)
})
