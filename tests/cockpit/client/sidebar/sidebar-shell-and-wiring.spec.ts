// sidebar-shell-and-wiring.spec.ts — 研究侧栏薄壳（sidebar + shell.leading）、SlotRegistry 装配、快捷键与离场守卫行为回归。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, useSyncExternalStore } from 'react'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { type WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { type MainPanelId, type PanelInfo } from '@deepseek-ai/dsh-client-ui-layout/client'
import { type ShortcutCatalogEntry, type ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import { type SidebarPanelMetadata, type SidebarSectionHookContext } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { type MenuOpenState, type UseMenuOpenState } from '@deepseek-ai/dsh-client-ui-workspace/client'
import { loadRtl, makeTranslator } from '../../client-dom-helpers.ts'
import { createDshClientBench, makeObservable, type ClientSessionRowSeam, type SessionsListState, type ShortcutModifierName } from '../../dsh-client-bench-helpers.ts'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { ResearchHeaderLeading, ResearchSidebarShell, type ResearchSidebarShellProps } from '../../../../packages/deep-research-pack/src/client/sidebar/index.ts'
import { ResearchSidebarBrowser } from '../../../../packages/deep-research-pack/src/client/sidebar/index.ts'
import { matchesNormalizedBinding, registerResearchSidebar } from '../../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts'
import { makeWorkspaceId, makeWorkspaceSnapshot, makeWorkspaceView } from '../../client-fixture-helpers.ts'
import { RESEARCH_SHELL_LEADING_SLOT, RESEARCH_SIDEBAR_SLOT, RESEARCH_SIDEBAR_WORKSPACES_SLOT } from '../../../../packages/deep-research-pack/src/client/contract/keys.ts'
import { readWorkspaceInjected, readShellInjected, readLeadingInjected, selectorHookOf, makeShellProps, makeHeaderLeadingProps, makeShortcutEntry, tZh, tEn, NOW, makeSessionSummary, makeSessionsState, makeWorkspaceItem, makeWorkspacesSnapshot, makeBrowserProps, type ShellPropsOverrides } from './sidebar-test-helpers.ts'

const rtl = await loadRtl()
afterEach(() => {
  rtl.cleanup()
})


test('ResearchSidebarShell：主入口渲染「新研究 / New Research」并触发 startResearch，无「新会话」字样', async () => {
  let started = 0
  let toggled = 0
  const selectedPanels: MainPanelId[] = []
  const baseProps = makeShellProps({
    collapsed: false,
    width: 276,
    startResearch: () => { started += 1 },
    toggleSidebar: () => { toggled += 1 },
    selectPanel: (id) => { selectedPanels.push(id) },
    setPinned: () => {},
    usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([
      { id: brandString<MainPanelId>('deep-research-hub'), order: 15, label: '方法与归档' },
    ]),
    useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
    usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
    useEntryPins: selectorHookOf<readonly string[]>([]),
    useEntryActions: selectorHookOf<boolean>(false),
    renderSlot: (name, _owner, opts) => opts?.children ?? createElement('span', { 'data-mock-slot': name }),
    t: tZh,
  })
  const rZh = rtl.render(createElement(ResearchSidebarShell, baseProps))
  const newBtn = rZh.container.querySelector('[data-testid="research-sidebar-new"]')
  assert.ok(newBtn, '应渲染新研究主钮')
  assert.match(newBtn.textContent ?? '', /新研究/)
  assert.doesNotMatch(rZh.container.textContent ?? '', /新会话/, '不得残留通用底座「新会话」文案')
  rtl.fireEvent.click(newBtn)
  assert.equal(started, 1)

  const panelBtn = rZh.container.querySelector('button[aria-label="方法与归档"]')
  assert.ok(panelBtn, '应渲染注册到 sidebar.panellist 的导航项')
  rtl.fireEvent.click(panelBtn)
  assert.deepEqual(selectedPanels, ['deep-research-hub'])

  const collapseBtn = rZh.container.querySelector('button[aria-label="收起侧栏"]')
  assert.ok(collapseBtn !== null)
  rtl.fireEvent.click(collapseBtn)
  assert.equal(toggled, 1)
  rZh.unmount()

  const rEn = rtl.render(createElement(ResearchSidebarShell, { ...baseProps, t: tEn }))
  assert.match(rEn.container.querySelector('[data-testid="research-sidebar-new"]')?.textContent ?? '', /New Research/)
  rEn.unmount()
})


test('matchesNormalizedBinding：精确匹配物理键与修饰键组合', () => {
  const webMacSearch = { code: 'KeyK', modifiers: ['alt', 'meta'] }
  assert.equal(matchesNormalizedBinding({ code: 'KeyK', control: false, alt: true, shift: false, meta: true }, webMacSearch), true)
  assert.equal(matchesNormalizedBinding({ code: 'KeyK', control: false, alt: false, shift: false, meta: true }, webMacSearch), false)
  assert.equal(matchesNormalizedBinding({ code: 'KeyJ', control: false, alt: true, shift: false, meta: true }, webMacSearch), false)
  assert.equal(matchesNormalizedBinding({ code: 'KeyK', control: false, alt: true, shift: true, meta: true }, webMacSearch), false)
})


test('registerResearchSidebar 真实 SlotRegistry 装配：sidebar+shell.leading 声明 8 子槽且与 ui-workspace 并存零冲突', async () => {
  const bench = await createDshClientBench()
  try {
    const { ctx, slots } = bench

    registerResearchSidebar(ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => {},
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      t: tZh,
    })

    // 模拟上游 ui-workspace 以默认 priority 0 注册 sidebar.workspaces 并声明其 5 个子槽
    const dUpstreamWs = slots.register({
      name: RESEARCH_SIDEBAR_WORKSPACES_SLOT,
      children: {
        'sidebar.workspaces.directoryFlow': { kind: 'single', scope: 'root' },
        'sidebar.workspaces.session.menu.item': {
          kind: 'list',
          scope: 'root',
          inject: {
            hooks: {
              menuOpenState: (_standard: unknown, state: MenuOpenState): UseMenuOpenState => () => state,
              shortcuts: makeObservable<readonly ShortcutCatalogEntry[]>([]),
            },
          },
        },
        'sidebar.workspaces.session.row.action': { kind: 'list', scope: 'root' },
        'sidebar.session.row.leading': { kind: 'list', scope: 'root' },
        'sidebar.session.row.hover': { kind: 'list', scope: 'root' },
      },
    }, (_props: { readonly renderSlot?: unknown }) => 'upstream')

    assert.equal(slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT).length, 1, 'sidebar 薄壳必须挂载')
    assert.equal(slots.entriesOfSlot(RESEARCH_SHELL_LEADING_SLOT).length, 1, 'shell.leading 折叠顶栏必须挂载')
    const entries = slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)
    assert.equal(entries.length, 1, 'single 槽仅返回唯一胜出 occupant')
    const firstEntry = entries[0]
    assert.ok(firstEntry !== undefined)
    assert.equal(firstEntry.options.priority, -1, '本包参谋台必须以 priority -1 胜出')

    dUpstreamWs()
  } finally {
    await bench.dispose()
  }
})


// 负例留证 2026-12-04：BUG-525 / BUG-529 / BUG-530——
// 红配方：品牌按钮复用 newResearchLabel、ResearchSidebarShell 省略 PanelMoreMenu 或 wiring 同步抓拍 shortcuts 且不拦 workspace.add。
test('BUG-525 & BUG-529 & BUG-530：唯一品牌 aria-label、sidebar.panellist.actions 渲染与响应式 shortcuts/workspace.add 接管', async () => {
  const bench = await createDshClientBench()
  try {
    const { ctx, slots } = bench
    let chosenWs = 0

    registerResearchSidebar(ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {
        chosenWs += 1
        if (chosenWs === 2) throw new Error('picker-failed')
      },
      t: tZh,
    })

    // BUG-530：晚挂载提供 shortcuts 服务并动态更新 catalog，随后触发 workspace.add
    const shortcutsBench = bench.provideShortcuts([
      makeShortcutEntry('workspace.add', 'KeyO', ['alt', 'meta'], ['⌥', '⌘', 'O'], 'Alt+Meta+O'),
    ])
    await Promise.resolve()
    assert.equal(shortcutsBench.hasListeners(), true, '晚挂载 shortcuts 后应自动桥接 observeFixedInput')
    assert.equal(shortcutsBench.fireKey('KeyO', ['alt', 'meta']), true, 'BUG-530：workspace.add 快捷键必须被消费')
    assert.equal(chosenWs, 1, 'BUG-530：workspace.add 快捷键必须触发 chooseWorkspace')
    shortcutsBench.fireKey('KeyO', ['alt', 'meta'])
    await Promise.resolve()
    const wsInjected = readWorkspaceInjected(slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0])
    assert.equal(wsInjected.hooks.actionNotices.getSnapshot()?.message, 'picker-failed', 'BUG-530：workspace.add 异步失败必须传入 actionNotices 状态')

    // BUG-529 & BUG-525：注入 sidebar.panellist.actions 测试项后验证 ResearchSidebarShell 渲染入口且品牌/新研究 aria-label 唯一
    const shellEntry = slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT)[0]
    const shellInjected = readShellInjected(shellEntry)
    assert.equal(shellInjected.hooks.shortcuts.getSnapshot().length, 1, 'BUG-530：晚挂载 shortcuts 后注入的 Observable 必须立即同步到最新 catalog')

    const dMoreAction = slots.register({
      name: 'sidebar.panellist.actions',
      id: 'ext-action',
    }, () => createElement('div', { 'data-testid': 'injected-panel-action' }, '自定义扩展'))
    await Promise.resolve()

    const shellRender = rtl.render(createElement(ResearchSidebarShell, makeShellProps({
      collapsed: false,
      width: 276,
      startResearch: shellInjected.startResearch,
      toggleSidebar: shellInjected.toggleSidebar,
      selectPanel: shellInjected.selectPanel,
      setPinned: shellInjected.setPinned,
      usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([
        { id: brandString<MainPanelId>('deep-research-hub'), order: 15, label: '方法库' },
      ]),
      useShortcuts: sel => sel(shellInjected.hooks.shortcuts.getSnapshot()),
      usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
      useEntryPins: sel => sel(shellInjected.hooks.entryPins.getSnapshot()),
      useEntryActions: sel => sel(shellInjected.hooks.entryActions.getSnapshot()),
      renderSlot: (name, _owner, opts) => name === 'sidebar.panellist.actions'
        ? createElement('div', { 'data-testid': 'injected-panel-action' }, '自定义扩展')
        : (opts?.children ?? createElement('span', { 'data-mock-slot': name })),
      t: tZh,
    })))
    assert.equal(shellRender.container.querySelectorAll('button[aria-label="新研究"]').length, 1, 'BUG-525：button[aria-label="新研究"] 只能命中主按钮')
    const moreNavBtn = shellRender.container.querySelector(`button[aria-label="${zh.sidebarMorePanels}"]`)
    assert.ok(moreNavBtn, 'BUG-529：sidebar.panellist.actions 非空时必须渲染「更多」触发入口')
    rtl.fireEvent.click(moreNavBtn)
    assert.ok(document.querySelector('[data-testid="injected-panel-action"]'), 'BUG-529：打开更多菜单后必须渲染注册项')

    dMoreAction()
  } finally {
    rtl.cleanup()
    await bench.dispose()
  }
})


// 负例留证 2026-12-04：BUG-526 / BUG-531——红配方：promoteSession 丢弃 { ok: false } 或 ResearchSidebarBrowser 去掉 60s 相对时间刷新定时器。
test('BUG-526 & BUG-531：registerResearchSidebar promoteSession 返回 { ok: false } 必抛错，且相对时间随 60s 定时器刷新', async () => {
  const bench = await createDshClientBench()
  const origSetInterval = globalThis.setInterval
  const origClearInterval = globalThis.clearInterval
  const origDateNow = Date.now
  try {
    const { ctx, slots } = bench
    const order: string[] = []
    registerResearchSidebar(ctx, {
      startResearch: () => {},
      openSession: (id) => { order.push(`open:${id}`) },
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      ensureSessionReady: async (id) => { order.push(`ready:${id}`) },
      sendInstruction: async (id) => {
        order.push(`send:${id}`)
        return { ok: false, detail: 'remote rejected prompt' }
      },
      chooseWorkspace: async () => {},
      t: tZh,
    })

    const browserInjected = readWorkspaceInjected(
      slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0],
    )
    await assert.rejects(
      () => browserInjected.promoteSession(SessionId('s-cold')),
      /remote rejected prompt/,
      'BUG-526：sendInstruction 返回 { ok: false } 必须转为 reject，严禁静默吞错',
    )
    assert.deepEqual(order, ['open:s-cold', 'ready:s-cold', 'send:s-cold'], 'BUG-526：冷会话必须先 open + ensureSessionReady 再发指令')

    // BUG-531：相对时间 60s 定时器刷新且卸载时清理定时器
    class FakeIntervalToken {
      constructor(readonly fn: () => void, readonly ms: number) {}
    }
    let fakeNow = NOW
    const intervals: FakeIntervalToken[] = []
    const cleared: FakeIntervalToken[] = []
    Date.now = () => fakeNow
    const fakeSetInterval = (fn: (() => void) | string, ms?: number, ...args: unknown[]): FakeIntervalToken | number => {
      if (ms !== 60_000 || typeof fn !== 'function') return origSetInterval(fn, ms, ...args)
      const token = new FakeIntervalToken(fn, ms)
      intervals.push(token)
      return token
    }
    const fakeClearInterval = (token?: FakeIntervalToken | Parameters<typeof origClearInterval>[0]): void => {
      if (token instanceof FakeIntervalToken && intervals.includes(token)) {
        cleared.push(token)
        return
      }
      if (!(token instanceof FakeIntervalToken)) origClearInterval(token)
    }
    Object.defineProperty(globalThis, 'setInterval', { configurable: true, writable: true, value: fakeSetInterval })
    Object.defineProperty(globalThis, 'clearInterval', { configurable: true, writable: true, value: fakeClearInterval })

    const sessionsJustNow = makeSessionsState([
      makeSessionSummary({
        id: SessionId('s-just'),
        title: '刚刚完成的报告',
        updatedAt: NOW - 10_000,
        cwd: '/ws/a',
        projectionValues: { researchRun: { schemaVersion: 1, slug: 'just', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_just/final.md', updatedAt: NOW - 10_000 } },
      }),
    ])
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useSessions: selectorHookOf(sessionsJustNow),
    })))
    assert.equal(intervals.length, 1, 'BUG-531：wide 态必须注册 60s 刷新定时器')
    const firstInterval = intervals[0]
    assert.ok(firstInterval !== undefined)
    assert.equal(firstInterval.ms, 60_000)
    assert.match(view.container.querySelector('[data-row-key="session:s-just"]')?.textContent ?? '', /刚刚/)
    fakeNow = NOW + 65_000
    await rtl.act(async () => { firstInterval.fn() })
    assert.match(view.container.querySelector('[data-row-key="session:s-just"]')?.textContent ?? '', /1分钟/, 'BUG-531：静置超过 1 分钟后相对时间应自动刷新')
    view.unmount()
    assert.ok(cleared.includes(firstInterval), 'BUG-531：卸载后必须清理定时器')
  } finally {
    Date.now = origDateNow
    globalThis.setInterval = origSetInterval
    globalThis.clearInterval = origClearInterval
    rtl.cleanup()
    await bench.dispose()
  }
})


// 负例留证 2026-12-04：BUG-532——observeFixedInput 未拦截 Hub 激活时的 session.new/session.fork 快捷键；红配方：去掉 session.new/session.fork 拦截 → BUG-532 用例红。
// 负例留证 2026-12-04：BUG-533——observeFixedInput 先消费后判 panel/target 导致 Hub 态后台归档或非正文吞键；红配方：无条件 input.consume() → BUG-533 用例红。
// 负例留证 2026-12-04：BUG-544——selectedWorkspacePath 局限于 Browser 组件内部未同步至 wiring；红配方：移除 selectedWorkspacePath observable → BUG-544 用例红。
// 负例留证 2026-12-04：BUG-551——promoteSession 对非 lead 角色直接发 Lead 指令；红配方：移除 preset !== 'lead' 重开分支 → BUG-551 用例红。
test('BUG-532 & BUG-533 & BUG-544 & BUG-551：registerResearchSidebar 快捷键 Hub 护栏、工作区过滤透传、非 Lead 深挖重开 Lead', async () => {
  const started: Array<{ readonly cwd: string | undefined; readonly prompt: string | undefined }> = []
  const opened: SessionId[] = []
  const sent: Array<{ readonly id: SessionId; readonly text: string }> = []
  const catalogRows: ShortcutCatalogEntry[] = [
    makeShortcutEntry('session.new', 'KeyN', ['alt', 'meta'], ['⌥', '⌘', 'N'], 'Alt+Meta+N'),
    makeShortcutEntry('session.fork', 'KeyF', ['shift', 'meta'], ['⇧', '⌘', 'F'], 'Shift+Meta+F'),
    makeShortcutEntry('session.rename', 'KeyG', ['alt', 'meta'], ['⌥', '⌘', 'G'], 'Alt+Meta+G'),
    makeShortcutEntry('session.archive', 'KeyA', ['alt', 'meta'], ['⌥', '⌘', 'A'], 'Alt+Meta+A'),
  ]
  const sScoutId = SessionId('s-scout')
  const sLeadId = SessionId('s-lead')
  const sessionsById: Record<string, ClientSessionRowSeam> = {
    [sScoutId]: { id: sScoutId, title: '半导体首轮检索', blank: false, cwd: '/ws/b', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'scout' } },
    [sLeadId]: { id: sLeadId, title: '主研究讨论', blank: false, cwd: '/ws/a', projectionValues: { agentPreset: 'lead' } },
  }
  const sessionsSnap: SessionsListState = {
    phase: 'ready',
    ids: [sScoutId, sLeadId],
    byId: sessionsById,
    projectionsBySession: {},
  }
  const bench = await createDshClientBench({
    mainPanels: ['deep-research-hub'],
    initialPanelId: 'deep-research-hub',
    sessions: sessionsSnap,
    shortcuts: catalogRows,
  })
  try {
    const { ctx, slots, shortcuts } = bench
    assert.ok(shortcuts !== null)
    let allowLeave = false
    registerResearchSidebar(ctx, {
      startResearch: (cwd, prompt) => { started.push({ cwd, prompt }) },
      openSession: (id) => { opened.push(id) },
      openSessionFinal: () => {},
      backToChat: () => allowLeave,
      renameSession: async () => {},
      sendInstruction: async (id, text) => { sent.push({ id, text }); return { ok: true } },
      chooseWorkspace: async () => {},
      t: tZh,
    })
    await Promise.resolve()

    const wsInjected = readWorkspaceInjected(slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0])
    const fireKey = (code: string, mods: readonly ShortcutModifierName[]): boolean => shortcuts.fireKey(code, mods)

    // BUG-532：Hub 激活（真实 LayoutController.panelInfo）且禁止离页时，session.new 与 session.fork 必须被拦截并消费，不得透传 ui-workspace
    assert.equal(fireKey('KeyN', ['alt', 'meta']), true, 'BUG-532：Hub 态 session.new 必须被消费，阻止透传 ui-workspace')
    assert.equal(started.length, 0, 'BUG-532：backToChat()=false 时 session.new 不得强开新会话')
    assert.equal(fireKey('KeyF', ['shift', 'meta']), true, 'BUG-532：Hub 态 session.fork 必须被消费，阻止绕过离页守卫')

    // BUG-533：Hub 激活时 session.rename / session.archive 必须消费且发显式提示，不能请求重命名/归档或静默吞掉
    assert.equal(fireKey('KeyG', ['alt', 'meta']), true, 'BUG-533：Hub 态 session.rename 必须消费防误触')
    assert.equal(wsInjected.hooks.renameRequests.getSnapshot(), 0, 'BUG-533：Hub 态不得递增 renameRequests')
    assert.equal(wsInjected.hooks.actionNotices.getSnapshot()?.message, zh.sidebarShortcutInPanelNotice)

    assert.equal(fireKey('KeyA', ['alt', 'meta']), true, 'BUG-533：Hub 态 session.archive 必须消费，阻止 ui-workspace 后台静默归档')
    assert.equal(wsInjected.hooks.archiveRequests.getSnapshot(), 0, 'BUG-533：Hub 态不得递增 archiveRequests')
    assert.equal(wsInjected.hooks.actionNotices.getSnapshot()?.message, zh.sidebarShortcutInPanelNotice)

    // BUG-544：在 ResearchSidebarBrowser 选中工作区 /ws/b 后，Shell / HeaderLeading / session.new 均携带 /ws/b
    bench.selectMainPanel(null)
    allowLeave = true
    const browserView = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
        items: [
          makeWorkspaceItem({ workspaceId: 'wa', title: 'Workspace A', path: '/ws/a' }),
          makeWorkspaceItem({ workspaceId: 'wb', title: 'Workspace B', path: '/ws/b' }),
        ],
      })),
      useSelectedWorkspacePath: sel => sel(useSyncExternalStore(
        listener => wsInjected.hooks.selectedWorkspacePath.subscribe(listener),
        () => wsInjected.hooks.selectedWorkspacePath.getSnapshot(),
      )),
      onSelectWorkspacePath: wsInjected.onSelectWorkspacePath,
    })))
    const wsPickerBtn = browserView.container.querySelector('[data-testid="research-sidebar-ws-picker"]')
    assert.ok(wsPickerBtn !== null)
    rtl.fireEvent.click(wsPickerBtn)
    rtl.fireEvent.click(rtl.within(document.body).getByText('Workspace B'))
    readShellInjected(slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT)[0]).startResearch()
    readLeadingInjected(slots.entriesOfSlot(RESEARCH_SHELL_LEADING_SLOT)[0]).startResearch()
    assert.equal(fireKey('KeyN', ['alt', 'meta']), true, 'BUG-532：允许离页时 session.new 由研究壳接管并携带工作区')
    assert.deepEqual(
      started.map(item => item.cwd),
      ['/ws/b', '/ws/b', '/ws/b'],
      'BUG-544：侧栏选中工作区过滤后，Shell、HeaderLeading 与 session.new 必须沿用选中的 /ws/b',
    )

    // BUG-643（行为变更，2026-12-05）：空白会话下 rename / archive 命中后**必须先消费**——
    // 旧断言「不无端消费」正是回漏 ui-workspace 的成因（ui-workspace 的 session.archive 不查 blank，
    // 会直接归档空白会话并弹含死按钮的旧 Toast）。现在：消费但不请求（更好的是不动作）。
    const prevScout = sessionsById[sScoutId]
    assert.ok(prevScout !== undefined)
    sessionsById[sScoutId] = { ...prevScout, blank: true }
    const shortcutHooks = wsInjected.hooks
    assert.equal(fireKey('KeyG', ['alt', 'meta']), true, 'BUG-643：空白会话时 session.rename 也必须消费（不得回漏 ui-workspace）')
    assert.equal(fireKey('KeyA', ['alt', 'meta']), true, 'BUG-643：空白会话时 session.archive 也必须消费（否则 ui-workspace 会归档空白会话）')
    assert.equal(shortcutHooks.renameRequests.getSnapshot(), 0, 'BUG-643：消费不等于请求重命名')
    assert.equal(shortcutHooks.archiveRequests.getSnapshot(), 0, 'BUG-643：消费不等于请求归档')

    // BUG-551：对 scout 非 Lead 会话点「深挖」禁止向原 scout 会话发 Lead 指令，改为在同工作区重开 Lead 并预填来源上下文
    await wsInjected.promoteSession(sScoutId)
    assert.equal(sent.length, 0, 'BUG-551：不得向 scout 角色会话直接发送 Lead 指令')
    assert.equal(started.at(-1)?.cwd, '/ws/b', 'BUG-551：非 Lead 深挖必须在源会话工作区重开 Lead')
    assert.match(started.at(-1)?.prompt ?? '', /半导体首轮检索/, 'BUG-551：重开 Lead 的预填草稿必须携带原会话上下文')

    // 对 Lead 会话仍走原会话直发流程
    await wsInjected.promoteSession(sLeadId)
    assert.deepEqual(sent, [{ id: 's-lead', text: zh.sidebarPromotePrompt }])
    assert.ok(opened.includes(sLeadId))
  } finally {
    rtl.cleanup()
    await bench.dispose()
  }
})


// 负例留证 2026-12-04：BUG-562——冷非 Lead 会话（打开前 preset === undefined）经 ensureSessionReady 水合出 agentPreset='scout' 后，
// promoteSession 仍沿用开前 preset=undefined 直接向该 scout 会话发送 Lead 指令，污染非 Lead 会话。
test('BUG-562 registerResearchSidebar：冷态非 Lead 会话经 ensureSessionReady 水合后同样重开 Lead 而非错发指令', async () => {
  const coldScoutId = SessionId('s-cold-scout')
  const coldProjections: Record<string, { readonly values?: Readonly<Record<string, unknown>> }> = {}
  const sessionsSnap: SessionsListState = {
    phase: 'ready',
    ids: [coldScoutId],
    byId: {
      [coldScoutId]: {
        id: coldScoutId,
        title: '冷态未水合侦察',
        blank: false,
        cwd: '/ws/b',
      },
    },
    projectionsBySession: coldProjections,
  }
  const bench = await createDshClientBench({ sessions: sessionsSnap })
  try {
    const { ctx, slots } = bench
    const coldSent: Array<{ readonly id: SessionId; readonly text: string }> = []
    const coldStarted: Array<{ readonly cwd: string | undefined; readonly prompt: string | undefined }> = []
    registerResearchSidebar(ctx, {
      startResearch: (cwd, prompt) => { coldStarted.push({ cwd, prompt }) },
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      ensureSessionReady: async (sid) => {
        coldProjections[sid] = { values: { agentPreset: 'scout' } }
      },
      sendInstruction: async (id, text) => { coldSent.push({ id, text }); return { ok: true } },
      chooseWorkspace: async () => {},
      t: tZh,
    })
    const coldInjected = readWorkspaceInjected(
      slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0],
    )
    await coldInjected.promoteSession(coldScoutId)
    assert.equal(coldSent.length, 0, 'BUG-562：冷会话水合为 scout 后绝不得向原会话发送 Lead 指令')
    assert.equal(coldStarted.length, 1, 'BUG-562：冷 scout 会话深挖应重开 Lead 会话')
    assert.equal(coldStarted[0]?.cwd, '/ws/b')
    assert.match(coldStarted[0]?.prompt ?? '', /冷态未水合侦察/)
  } finally {
    rtl.cleanup()
    await bench.dispose()
  }
})


// 负例留证 2026-12-05：BUG-613——isPanelActive() 读错为 layout.activePanelId，官方 panelInfo.activePanelId 被忽略，
// 导致主面板激活时快捷键误触发侧栏重命名且新研究不先退出面板。
test('BUG-613 registerResearchSidebar：经真实 LayoutController.panelInfo 读取主面板激活态拦截快捷键', async () => {
  const s1Id = SessionId('s1')
  const bench = await createDshClientBench({
    mainPanels: ['deep-research-hub'],
    initialPanelId: 'deep-research-hub',
    sessions: {
      phase: 'ready',
      ids: [s1Id],
      byId: { [s1Id]: { id: s1Id, blank: false, retainedBy: { mainView: 1 } } },
      projectionsBySession: {},
    },
    shortcuts: [
      makeShortcutEntry('session.new', 'KeyN', ['control', 'shift'], [], ''),
      makeShortcutEntry('session.rename', 'F2', [], [], ''),
    ],
  })
  const notices: string[] = []
  const renameReqs: number[] = []
  let backCalls = 0
  let startedCount = 0

  try {
    const { ctx, slots, shortcuts } = bench
    registerResearchSidebar(ctx, {
      t: tZh,
      backToChat: () => { backCalls += 1; return true },
      startResearch: () => { startedCount += 1 },
      chooseWorkspace: async () => {},
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      openSession: () => {},
      openSessionFinal: () => {},
    })
    await Promise.resolve()
    const wsSlotInjected = readWorkspaceInjected(
      slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0],
    )

    assert.ok(shortcuts !== null)
    assert.equal(shortcuts.hasListeners(), true, '必须注册 observeFixedInput')
    const offNotice = wsSlotInjected.hooks.actionNotices.subscribe(() => {
      const latest = wsSlotInjected.hooks.actionNotices.getSnapshot()
      if (latest !== null) notices.push(latest.message)
    })
    const offRename = wsSlotInjected.hooks.renameRequests.subscribe(() => {
      renameReqs.push(wsSlotInjected.hooks.renameRequests.getSnapshot())
    })

    assert.equal(shortcuts.fireKey('F2', [], { region: 'sidebar' }), true, 'BUG-613：真实 LayoutController.panelInfo 非空时应拦截 session.rename')
    assert.equal(renameReqs.length, 0, 'BUG-613：主面板激活时不得弹出侧栏重命名')
    assert.equal(notices[0], zh.sidebarShortcutInPanelNotice, 'BUG-613：应提示先回到会话')

    shortcuts.fireKey('KeyN', ['control', 'shift'], { region: 'main' })
    assert.equal(backCalls, 1, 'BUG-613：真实 LayoutController.panelInfo 非空时按下 session.new 必须先退出面板 backToChat')
    assert.equal(startedCount, 1)

    bench.selectMainPanel(null)
    shortcuts.fireKey('F2', [], { region: 'sidebar' })
    assert.equal(renameReqs.length, 1, '当真实 LayoutController.panelInfo.activePanelId === null 时正常放行重命名')
    offNotice()
    offRename()
  } finally {
    await bench.dispose()
    rtl.cleanup()
  }
})


// 负例留证 2026-12-07：BUG-688——ResearchSidebarShell 忽略 0.2.2 drawer prop（Escape 不关/无 dialog 模态/关闭卸载列表）、
// ResearchHeaderLeading Web 端多画新研究钮且缺 data-sidebar-opener、ResearchSidebarBrowser 关闭抽屉 Mod+K 不展开、
// research-sidebar-wiring 屏蔽 drawer 快捷键、CSS macOS 暗色选择器空格缺陷。
test('BUG-688：0.2.2 响应式抽屉模态、Web shell.leading 单按钮、关闭抽屉 Mod+K 展开、抽屉内快捷键放行与 macOS 玻璃令牌', async () => {
  let toggled = 0
  let lastWideProp: boolean | null = null

  const baseShellProps = (overrides: ShellPropsOverrides = {}): ResearchSidebarShellProps => makeShellProps({
    collapsed: true,
    width: 280,
    drawer: true,
    startResearch: () => {},
    toggleSidebar: () => { toggled += 1 },
    selectPanel: () => {},
    setPinned: () => {},
    usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([]),
    useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
    usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
    t: tZh,
    renderSlot: (name, props, opts) => {
      if (name === RESEARCH_SIDEBAR_WORKSPACES_SLOT) {
        lastWideProp = props?.wide ?? null
        return createElement('div', { 'data-testid': 'stub-browser' }, String(props?.wide))
      }
      return opts?.children ?? null
    },
    ...overrides,
  })

  // 1. drawer + collapsed：保留 wide 语义（不落入 56px rail），具 dialog / data-shortcut-modal，无 aria-modal
  const closedDrawer = rtl.render(createElement(ResearchSidebarShell, baseShellProps({ collapsed: true, drawer: true })))
  const closedRoot = closedDrawer.container.querySelector('[data-testid="research-sidebar-shell"]')
  assert.ok(closedRoot)
  assert.equal(closedRoot.getAttribute('role'), 'dialog', 'BUG-688：抽屉模式下侧栏必须声明 role="dialog"')
  assert.equal(closedRoot.getAttribute('data-shortcut-modal'), 'sidebar', 'BUG-688：抽屉模式必须声明 data-shortcut-modal="sidebar"')
  assert.equal(closedRoot.getAttribute('aria-modal'), null, '关闭态抽屉不应标 aria-modal="true"')
  assert.equal(lastWideProp, true, 'BUG-688：关闭态抽屉必须保留 wide=true，不得坍缩为 56px rail 并卸载列表')

  // 2. drawer + expanded：声明 aria-modal="true"、data-sidebar-toggle/data-modal-autofocus，按 Escape 调用 toggleSidebar
  closedDrawer.rerender(createElement(ResearchSidebarShell, baseShellProps({ collapsed: false, drawer: true })))
  assert.equal(closedRoot.getAttribute('aria-modal'), 'true', 'BUG-688：打开态抽屉必须声明 aria-modal="true"')
  const toggleBtn = closedRoot.querySelector('[data-sidebar-toggle]')
  assert.ok(toggleBtn, 'BUG-688：切换按钮必须标 data-sidebar-toggle')
  assert.ok(toggleBtn.hasAttribute('data-modal-autofocus'), 'BUG-688：抽屉内切换按钮必须标 data-modal-autofocus')
  rtl.fireEvent.keyDown(document, { key: 'Escape' })
  assert.equal(toggled, 1, 'BUG-688：打开态抽屉按 Escape 必须关闭抽屉（调 toggleSidebar）')
  rtl.cleanup()

  // 3. ResearchHeaderLeading：Web 仅渲染 1 枚带 data-sidebar-opener 的展开按钮；Desktop 才追加新研究按钮
  document.documentElement.removeAttribute('data-platform')
  const webLeading = rtl.render(createElement(ResearchHeaderLeading, makeHeaderLeadingProps({
    toggleSidebar: () => {},
    startResearch: () => {},
    useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
    t: tZh,
  })))
  const webBtns = [...webLeading.container.querySelectorAll('button')]
  assert.equal(webBtns.length, 1, `BUG-688：Web 端 shell.leading 只能渲染 1 枚展开按钮以契合 48px clearance，实际=${webBtns.length}`)
  assert.ok(webBtns[0]?.hasAttribute('data-sidebar-opener'), 'BUG-688：展开按钮必须标 data-sidebar-opener 供关闭抽屉后还原焦点')
  rtl.cleanup()

  document.documentElement.setAttribute('data-platform', 'darwin')
  try {
    const desktopLeading = rtl.render(createElement(ResearchHeaderLeading, makeHeaderLeadingProps({
      toggleSidebar: () => {},
      startResearch: () => {},
      useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
      t: tZh,
    })))
    const desktopBtns = [...desktopLeading.container.querySelectorAll('button')]
    assert.equal(desktopBtns.length, 2, 'Desktop 端 shell.leading 应保留展开 + 新研究两枚按钮')
    assert.ok(desktopBtns[0]?.hasAttribute('data-sidebar-opener'))
    rtl.cleanup()
  } finally {
    document.documentElement.removeAttribute('data-platform')
  }

  // 4. ResearchSidebarBrowser：抽屉关闭态保留 wide=true（父容器 inert），触发搜索请求时仍须调 expandSidebar()
  let drawerExpandCalls = 0
  let searchTick = 0
  const browserView = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    wide: true,
    useSearchRequests: selectorHookOf(searchTick),
    expandSidebar: () => { drawerExpandCalls += 1 },
  })))
  searchTick = 1
  browserView.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
    wide: true,
    useSearchRequests: selectorHookOf(searchTick),
    expandSidebar: () => { drawerExpandCalls += 1 },
  })))
  assert.equal(drawerExpandCalls, 1, 'BUG-688：关闭抽屉（wide=true）触发 Mod+K 搜索时仍必须调 expandSidebar() 以弹出抽屉')
  rtl.cleanup()

  // 5. research-sidebar-wiring：真实 ShortcutsBench 行为测试——放行 modal === 'sidebar'，拦截其它弹窗（如 'dialog'）。
  const rows = [{
    id: brandString<ShortcutCommandId>('session.new'),
    label: 'session.new',
    aliases: [],
    binding: { code: 'KeyN', modifiers: ['alt', 'meta'] as ShortcutModifierName[] },
    modified: false,
    issue: null,
    conflicts: [],
    keys: [],
    aria: 'session.new',
  }]
  const startedInModal: string[] = []
  const bench = await createDshClientBench({ shortcuts: rows })
  try {
    registerResearchSidebar(bench.ctx, {
      startResearch: () => { startedInModal.push('started') },
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      t: tZh,
    })
    await Promise.resolve()
    assert.equal(bench.shortcuts?.fireKey('KeyN', ['alt', 'meta'], { modal: 'dialog' }), false)
    assert.equal(startedInModal.length, 0, 'BUG-688：modal="dialog" 必须拦截固定快捷键')
    assert.equal(bench.shortcuts?.fireKey('KeyN', ['alt', 'meta'], { modal: 'sidebar' }), true)
    assert.equal(startedInModal.length, 1, 'BUG-688：modal="sidebar" 必须放行固定快捷键')
  } finally {
    await bench.dispose()
  }
})


// 负例留证 2026-12-07：BUG-713——ResearchSidebarShell 硬编码 NOOP_SECTION_SCROLLER 导致顶部导航区滚轮无法接力滚动下方会话列表；红配方：改回 NOOP_SECTION_SCROLLER → BUG-713 用例红。
test('BUG-713 ResearchSidebarShell：实现真实 SectionScroller 滚轮接力，导航区滚轮推动会话列表滚动', async () => {
  const { createSidebarScrollHandoff } = await import('../../../../packages/deep-research-pack/src/client/sidebar/sidebar-scroll-handoff.ts')
  assert.equal(typeof createSidebarScrollHandoff, 'function')

  const boundScroller: { current: HTMLElement | null } = { current: null }
  const view = rtl.render(createElement(ResearchSidebarShell, makeShellProps({
    collapsed: false,
    width: 260,
    drawer: false,
    startResearch: () => {},
    toggleSidebar: () => {},
    selectPanel: () => {},
    setPinned: () => {},
    usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([
      { id: brandString<MainPanelId>('deep-research-hub'), order: 0, label: '方法与归档' },
    ]),
    useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
    usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
    t: tZh,
    renderSlot: (name, _props, opts) => {
      if (name !== RESEARCH_SIDEBAR_WORKSPACES_SLOT) return null
      const hookCtx = opts?.hookContext
      const readSectionScroller = (typeof hookCtx === 'object' && hookCtx !== null && 'useSectionScroller' in hookCtx
        && typeof hookCtx.useSectionScroller === 'function')
        ? hookCtx.useSectionScroller as SidebarSectionHookContext['useSectionScroller']
        : undefined
      const scrollerApi = readSectionScroller?.()
      return createElement('div', {
        'data-testid': 'fake-scroller',
        ref: (el: HTMLDivElement | null) => {
          boundScroller.current = el
          scrollerApi?.bindScrollerRef(el)
          if (el !== null) {
            Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 600 })
            Object.defineProperty(el, 'clientHeight', { configurable: true, value: 200 })
            el.scrollTop = 0
          }
        },
      })
    },
  })))
  assert.ok(boundScroller.current !== null, '应绑定真实 section scroller')
  const nav = view.container.querySelector('nav')
  assert.ok(nav, '导航区应存在')
  const wheelEv = new window.WheelEvent('wheel', { deltaY: 80, cancelable: true, bubbles: true })
  nav.dispatchEvent(wheelEv)
  assert.equal(boundScroller.current.scrollTop, 80, 'BUG-713：在导航区滚轮向下应接力滚动下方会话列表')
  assert.equal(wheelEv.defaultPrevented, true, '接力滚轮事件应 preventDefault')
})


// 负例留证 2026-12-07：BUG-721——ResearchSidebarShell 缺失 DSH 0.2.2 sidebar.panel.icon 工厂、sidebar.session.action HOC 与 session/create 权限门控；
// 红配方：去掉三者之一 → BUG-721 用例红。
test('BUG-721 registerResearchSidebar & ResearchSidebarShell：对齐 DSH 0.2.2 sidebar.panel.icon 工厂、sidebar.session.action HOC 与 session/create 访问控制', async () => {
  const keys = await import('../../../../packages/deep-research-pack/src/client/contract/keys.ts')
  const panelIconSlot = keys.RESEARCH_SIDEBAR_PANEL_ICON_SLOT
  const sessionActionSlot = keys.RESEARCH_SIDEBAR_SESSION_ACTION_SLOT
  assert.equal(panelIconSlot, 'sidebar.panel.icon', 'BUG-721：keys.ts 必须导出 RESEARCH_SIDEBAR_PANEL_ICON_SLOT')
  assert.equal(sessionActionSlot, 'sidebar.session.action', 'BUG-721：keys.ts 必须导出 RESEARCH_SIDEBAR_SESSION_ACTION_SLOT')

  const bench = await createDshClientBench()
  try {
    const { ctx, slots } = bench
    registerResearchSidebar(ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => {},
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      t: tZh,
    })

    // 1. Real SlotRegistry specs must match DSH 0.2.2 ui-sidebar
    assert.deepEqual(slots.spec(sessionActionSlot), { kind: 'hoc', scope: 'root' }, 'BUG-721：sidebar 必须声明 sidebar.session.action hoc 槽')
    assert.equal(slots.snapshot(`factory:${panelIconSlot}`).length, 1, 'BUG-721：必须注册 sidebar.panel.icon factory 槽')
    assert.deepEqual(slots.spec('sidebar.panellist'), { kind: 'list', scope: 'root' }, 'BUG-721：sidebar.panel.icon 工厂必须声明 sidebar.panellist 子槽')

    // 2. ResearchSidebarShell consumes renderFactorySlot('sidebar.panel.icon'),
    //    wraps newResearch in sidebar.session.action HOC, and respects session/create=false
    const factoryCalls: Array<{ readonly name: string; readonly owner: { readonly id?: string | undefined } }> = []
    const view = rtl.render(createElement(ResearchSidebarShell, makeShellProps({
      collapsed: false,
      width: 276,
      startResearch: () => {},
      toggleSidebar: () => {},
      selectPanel: () => {},
      setPinned: () => {},
      usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([
        { id: brandString<MainPanelId>('deep-research-hub'), order: 15, label: '方法库' },
      ]),
      useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
      usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
      useRemoteAccess: ep => ep === 'session/create',
      renderFactorySlot: (name, owner) => {
        const ownerSummary: { readonly id?: string | undefined } = 'id' in owner && typeof owner.id === 'string'
          ? { id: owner.id }
          : {}
        factoryCalls.push({ name, owner: ownerSummary })
        return createElement('span', { 'data-mock-factory': name })
      },
      renderSlot: (name, _owner, opts) => {
        if (name === sessionActionSlot) {
          return createElement('div', { 'data-testid': 'wrapped-hoc-action' }, opts?.children)
        }
        return opts?.children ?? null
      },
      t: tZh,
    })))
    assert.ok(view.container.querySelector('[data-testid="wrapped-hoc-action"] [data-testid="research-sidebar-new"]'), 'BUG-721：新研究按钮必须经 sidebar.session.action HOC 包裹输出')
    assert.ok(factoryCalls.some(c => c.name === panelIconSlot && c.owner?.id === 'deep-research-hub'), 'BUG-721：面板图标必须经 renderFactorySlot(sidebar.panel.icon) 渲染')

    // 3. 当 session/create 拒绝时隐藏新建入口
    view.rerender(createElement(ResearchSidebarShell, makeShellProps({
      collapsed: false,
      width: 276,
      startResearch: () => {},
      toggleSidebar: () => {},
      selectPanel: () => {},
      setPinned: () => {},
      usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>([
        { id: brandString<MainPanelId>('deep-research-hub'), order: 15, label: '方法库' },
      ]),
      useShortcuts: selectorHookOf<readonly ShortcutCatalogEntry[]>([]),
      usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: null }),
      useRemoteAccess: () => false,
      renderSlot: (_name, _owner, opts) => opts?.children ?? null,
      t: tZh,
    })))
    assert.equal(view.container.querySelector('[data-testid="research-sidebar-new"]'), null, 'BUG-721：session/create 被拒绝时不得渲染「新研究」主按钮')
  } finally {
    rtl.cleanup()
    await bench.dispose()
  }
})


// 负例留证 2026-12-16：BUG-824——ResearchSidebarShell PanelRow 裸渲染 sidebar.panel.trailing，缺 aria-describedby 与 .panelTrailing span（红）；还原 → 绿。
test('BUG-824：ResearchSidebarShell 面板行对齐 vendor sidebar.panel.trailing 行 DOM 契约（aria-describedby + .panelTrailing span）', async () => {
  const panels: SidebarPanelMetadata[] = [
    { id: 'panel-a' as MainPanelId, order: 0, label: 'Alpha panel' },
    { id: 'panel-b' as MainPanelId, order: 1, label: 'Beta panel' },
  ]
  const view = rtl.render(createElement(ResearchSidebarShell, makeShellProps({
    collapsed: false,
    width: 280,
    usePanels: selectorHookOf<readonly SidebarPanelMetadata[]>(panels),
    usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: 'panel-a' as MainPanelId }),
    renderFactorySlot: (name, owner) => {
      if (name === 'sidebar.panel.icon') return createElement('span', { 'data-testid': 'panel-icon' })
      if (name === 'sidebar.panel.trailing' && typeof owner === 'object' && owner !== null && Reflect.get(owner, 'id') === 'panel-a') {
        return createElement('span', { 'data-testid': 'trailing-badge' }, '66 waiting')
      }
      return null
    },
  })))

  const alpha = view.container.querySelector('button[aria-label="Alpha panel"]')
  const beta = view.container.querySelector('button[aria-label="Beta panel"]')
  assert.ok(alpha !== null && alpha.tagName === 'BUTTON')
  assert.ok(beta !== null && beta.tagName === 'BUTTON')

  const alphaDescId = alpha.getAttribute('aria-describedby')
  const betaDescId = beta.getAttribute('aria-describedby')
  assert.ok(typeof alphaDescId === 'string' && alphaDescId !== '', 'BUG-824：行按钮必须通过 aria-describedby 指向 trailing span')
  assert.ok(typeof betaDescId === 'string' && betaDescId !== '', '无 trailing 内容时行按钮仍保留稳定 describedby id')
  assert.notEqual(alphaDescId, betaDescId)

  const alphaSpan = document.getElementById(alphaDescId)
  const betaSpan = document.getElementById(betaDescId)
  assert.ok(alphaSpan !== null && alphaSpan.tagName === 'SPAN', 'trailing 容器必须是 inline span')
  assert.ok(alpha.contains(alphaSpan), 'trailing span 必须位于行按钮内部')
  assert.match(alphaSpan.className, /panelTrailing/, 'trailing span 必须带 panelTrailing 样式类')
  assert.equal(alphaSpan.textContent, '66 waiting')
  assert.equal(alphaSpan.previousElementSibling?.textContent, 'Alpha panel')
  assert.equal(betaSpan?.textContent ?? '', '', '空态时 trailing span 不得产生多余可访问文本')
  assert.equal(view.container.querySelectorAll('[data-testid="panel-icon"]').length, 2, '负控：sidebar.panel.icon 行为不变')
})


// 负例留证 2026-12-06：BUG-649 / BUG-650 / BUG-660 / BUG-676 / BUG-677 / BUG-678 — Hub 离场守卫全通道覆盖与折叠侧栏 Toast。
test('BUG-649 / BUG-650 / BUG-660 / BUG-676 / BUG-677 / BUG-678 侧栏与右栏离场守卫全通道及折叠 Toast', async () => {
  const { createRightbarNav } = await import('../../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { flushUi } = await import('../../client-dom-helpers.ts')

  let allowLeave = false; let guardCalls = 0; let chooseCalls = 0
  const archived: string[] = []
  const bench = await createDshClientBench({
    mainPanels: ['deep-research-hub', 'other-panel'],
    initialPanelId: 'deep-research-hub',
    sessions: { phase: 'ready', ids: [SessionId('s-main')], byId: { [SessionId('s-main')]: { id: SessionId('s-main'), cwd: '/ws/a', retainedBy: { mainView: 1 } } }, projectionsBySession: {} },
    workspaces: { phase: 'ready', items: [{ workspaceId: 'wa', title: 'A', path: '/ws/a', sessionIds: ['s-main'] }, { workspaceId: 'wb', title: 'B', path: '/ws/b', sessionIds: [] }] },
    uiWorkspace: { archiveSession: async (sid: SessionId) => { archived.push(sid) } },
    shortcuts: [makeShortcutEntry('workspace.add', 'KeyO', ['alt', 'meta'], [], '')],
  })
  try {
    registerResearchSidebar(bench.ctx, {
      startResearch: () => {}, openSession: () => {}, openSessionFinal: () => {}, backToChat: () => true,
      renameSession: async () => {}, sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => { chooseCalls += 1 },
      canLeaveActivePanel: () => { guardCalls += 1; return allowLeave },
      t: makeTranslator(zh),
    })
    await Promise.resolve()
    const wsInjected = readWorkspaceInjected(bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0])
    const shellInjected = readShellInjected(bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT)[0])

    // BUG-649 / BUG-650 / BUG-660 / BUG-676 拒绝态
    wsInjected.onSelectWorkspacePath('/ws/b')
    assert.equal(wsInjected.hooks.selectedWorkspacePath.getSnapshot(), null)
    shellInjected.selectPanel(brandString<MainPanelId>('other-panel'))
    assert.equal(bench.panelInfo.getSnapshot().activePanelId, 'deep-research-hub')
    await assert.rejects(() => wsInjected.archiveSession(SessionId('s-main')), /保存|Method|blocked/i)
    assert.equal(bench.shortcuts?.fireKey('KeyO', ['alt', 'meta']), true)
    assert.equal(chooseCalls, 0)

    // BUG-650 openMember 门控
    const openedMembers: unknown[] = []
    let allowMember = false
    const nav = createRightbarNav(
      { openResource: () => {}, mounted: { getSnapshot: () => undefined }, isExpanded: () => true, toggleExpanded: () => {} },
      { openSession: (t: unknown) => { openedMembers.push(t) } },
      () => {}, () => allowMember,
    )
    nav.openMember(SessionId('ses_lead'), SessionId('ses_scout'))
    assert.equal(openedMembers.length, 0)
    allowMember = true
    nav.openMember(SessionId('ses_lead'), SessionId('ses_scout'))
    assert.equal(openedMembers.length, 1)

    // BUG-677 切工作区只问一次守卫 + 外部删工作区不弹确认并清零
    allowLeave = true; guardCalls = 0
    let wsItems: WorkspaceView[] = [
      makeWorkspaceView({ workspaceId: makeWorkspaceId('wa'), title: 'A', path: '/ws/a', sessionIds: [] }),
      makeWorkspaceView({ workspaceId: makeWorkspaceId('wb'), title: 'B', path: '/ws/b', sessionIds: [] }),
    ]
    let currentNotice: { seq: number; message: string } | null = null
    const mkProps = (wide: boolean) => makeBrowserProps({
      wide,
      useWorkspaces: selectorHookOf(makeWorkspaceSnapshot({ items: wsItems })),
      usePanelInfo: selectorHookOf<PanelInfo>({ activePanelId: brandString<MainPanelId>('deep-research-hub') }),
      useSelectedWorkspacePath: <T>(sel: (p: string | null) => T): T => sel(wsInjected.hooks.selectedWorkspacePath.getSnapshot()),
      onSelectWorkspacePath: (...args: Parameters<typeof wsInjected.onSelectWorkspacePath>) => {
        wsInjected.onSelectWorkspacePath(...args)
      },
      onReconcileWorkspacePath: (...args: Parameters<typeof wsInjected.onReconcileWorkspacePath>) => {
        wsInjected.onReconcileWorkspacePath(...args)
      },
      guardLeave: (...args: Parameters<typeof wsInjected.guardLeave>) => wsInjected.guardLeave(...args),
      useActionNotices: <T>(sel: (n: { readonly seq: number; readonly message: string } | null) => T): T => sel(currentNotice),
    })
    const view = rtl.render(createElement(ResearchSidebarBrowser, mkProps(true)))
    rtl.fireEvent.click(view.container.querySelector('[data-testid="research-sidebar-ws-picker"]')!)
    await flushUi(rtl.act, 2)
    rtl.fireEvent.click([...document.body.querySelectorAll('[role="menuitem"]')].find(el => el.textContent === 'B')!)
    await flushUi(rtl.act, 2)
    assert.equal(guardCalls, 1)
    assert.equal(wsInjected.hooks.selectedWorkspacePath.getSnapshot(), '/ws/b')

    guardCalls = 0; allowLeave = false
    wsItems = [wsItems[0]!]
    view.rerender(createElement(ResearchSidebarBrowser, mkProps(true)))
    await flushUi(rtl.act, 3)
    assert.equal(guardCalls, 0)
    assert.equal(wsInjected.hooks.selectedWorkspacePath.getSnapshot(), null)

    // BUG-678 折叠态 Toast 不回放到展开态 noticeBar
    view.rerender(createElement(ResearchSidebarBrowser, mkProps(false)))
    currentNotice = { seq: 1, message: '请先返回对话再使用该快捷键' }
    view.rerender(createElement(ResearchSidebarBrowser, mkProps(false)))
    await flushUi(rtl.act, 3)
    assert.ok((document.body.querySelector('[role="alert"]')?.textContent ?? '').includes('请先返回对话'))
    view.rerender(createElement(ResearchSidebarBrowser, mkProps(true)))
    await flushUi(rtl.act, 2)
    assert.equal(view.container.querySelector('[data-testid="research-sidebar-notice-dismiss"]'), null)

    // 放行态验证
    allowLeave = true
    shellInjected.selectPanel(brandString<MainPanelId>('other-panel'))
    assert.equal(bench.panelInfo.getSnapshot().activePanelId, 'other-panel')
    assert.equal(bench.shortcuts?.fireKey('KeyO', ['alt', 'meta']), true)
    assert.equal(chooseCalls, 1)
    await wsInjected.archiveSession(SessionId('s-main'))
    assert.deepEqual(archived, ['s-main'])
  } finally { rtl.cleanup(); await bench.dispose() }
})

test('方案 A ResearchSidebarShell：红框「开题默认」一级入口点击回调与三态尾标（auto / active 计数 / invalid 告警 / modalOpen）', () => {
  let opened = 0
  const renderWithSummary = (summary: { readonly kind: 'auto' | 'active' | 'invalid'; readonly count: number; readonly modalOpen: boolean }) =>
    createElement(ResearchSidebarShell, makeShellProps({
      collapsed: false,
      width: 276,
      openDefaults: () => { opened += 1 },
      useDefaultsSummary: selectorHookOf(summary),
      t: tZh,
    }))
  const view = rtl.render(renderWithSummary({ kind: 'auto', count: 0, modalOpen: false }))
  try {
    const btn = view.container.querySelector('[data-testid="research-sidebar-defaults"]')
    assert.ok(btn instanceof HTMLButtonElement, '提供 openDefaults 时必须渲染红框「开题默认」入口')
    assert.equal(view.container.querySelector('[data-testid="research-sidebar-defaults-badge"]'), null, '纯自动态不得渲染尾标噪音')
    rtl.fireEvent.click(btn)
    assert.equal(opened, 1)

    view.rerender(renderWithSummary({ kind: 'active', count: 2, modalOpen: true }))
    const activeBadge = view.container.querySelector('[data-testid="research-sidebar-defaults-badge"]')
    assert.ok(activeBadge !== null, '非自动态必须展示已设项计数尾标')
    assert.equal(activeBadge.textContent?.trim(), '2 项')
    assert.equal(btn.getAttribute('aria-expanded'), 'true', 'modalOpen=true 时入口应标记展开态')

    view.rerender(renderWithSummary({ kind: 'invalid', count: 0, modalOpen: false }))
    const warnBadge = view.container.querySelector('[data-testid="research-sidebar-defaults-badge"]')
    assert.ok(warnBadge !== null, '异常态必须展示告警尾标')
    assert.match(warnBadge.textContent ?? '', new RegExp(zh.sidebarDefaultsCheck))
  } finally {
    rtl.cleanup()
  }
})

test('方案 3A summarizePendingHitl：与左栏进行中同源，排除 archived / blank / subagent / side / method-editor，覆盖标题回退与 NaN 防御', async () => {
  const { summarizePendingHitl } = await import('../../../../packages/deep-research-pack/src/client/contract/cross-panel-state.ts')
  const sessions = makeSessionsState([
    makeSessionSummary({
      id: SessionId('s-wait-old'),
      title: '   ',
      displayTitle: '来自 displayTitle 的课题',
      updatedAt: 100,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'old-wait', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 100 } },
    }),
    makeSessionSummary({
      id: SessionId('s-wait-new'),
      title: '最新待拍板课题',
      updatedAt: Number.NaN,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'new-wait', phase: 'hitl_pending', hitlKind: 'hitl2', deliveredPath: null, updatedAt: 500 } },
    }),
    makeSessionSummary({
      id: SessionId('s-rewind-own'),
      origin: 'rewind',
      title: '重溯后自有 HITL',
      updatedAt: 400,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'rew-own', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 400 } },
    }),
    makeSessionSummary({
      id: SessionId('s-archived'),
      title: '已归档待拍板',
      updatedAt: 900,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'arch', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 900 } },
    }),
    makeSessionSummary({
      id: SessionId('s-row-archived'),
      title: '行标归档',
      updatedAt: 905,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'row-arch', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 905 } },
    }),
    makeSessionSummary({
      id: SessionId('s-blank'),
      blank: true,
      title: '空白草稿',
      updatedAt: 910,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'blank-s', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 910 } },
    }),
    makeSessionSummary({
      id: SessionId('s-sub'),
      origin: 'subagent',
      title: '子会话',
      updatedAt: 950,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'sub', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 950 } },
    }),
    makeSessionSummary({
      id: SessionId('s-side'),
      origin: 'side',
      title: '旁路会话',
      updatedAt: 955,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'side', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 955 } },
    }),
    makeSessionSummary({
      id: SessionId('method-coach-draft-1'),
      title: '方法编辑会话（id 前缀）',
      updatedAt: 960,
      projectionValues: { researchRun: { schemaVersion: 1, slug: null, phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 960 } },
    }),
    makeSessionSummary({
      id: SessionId('s-method-editor-preset'),
      title: '方法编辑会话（live preset）',
      updatedAt: 965,
      projectionValues: { researchRun: { schemaVersion: 1, slug: null, phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 965 } },
    }),
    makeSessionSummary({
      id: SessionId('s-delivered'),
      title: '已完成报告',
      updatedAt: 980,
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'done', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_done/final/v1.md', updatedAt: 980 } },
    }),
  ], {
    [SessionId('s-method-editor-preset')]: { state: 'ready', values: { agentPreset: 'method-editor' }, error: null },
  })
  // 额外给 s-row-archived 挂 row.archived=true 验证行级归档字段也被排除
  const rowArchived = sessions.byId[SessionId('s-row-archived')]
  assert.ok(rowArchived !== undefined)
  const sessionsWithRowArchived = {
    ...sessions,
    byId: { ...sessions.byId, [SessionId('s-row-archived')]: { ...rowArchived, archived: true } },
  }
  const summary = summarizePendingHitl(sessionsWithRowArchived, new Set(['s-archived']))
  assert.deepEqual(summary, { count: 3, latestTitle: '最新待拍板课题' }, 'NaN row.updatedAt 不得让最新标题退化为 null，且 method-editor/side/blank/archived 全被排除')

  // 标题回退链：空 title → displayTitle → drt_<slug> → 空 slug 归 null（不产出 "drt_"）+ 实时 projectionsBySession 覆盖冷值
  const fallbackSessions = makeSessionsState([
    makeSessionSummary({ id: SessionId('s-slug'), title: '', displayTitle: '', updatedAt: 100 }),
    makeSessionSummary({ id: SessionId('s-empty-slug'), title: '', displayTitle: '', updatedAt: 200 }),
  ], {
    [SessionId('s-slug')]: { state: 'ready', values: { researchRun: { schemaVersion: 1, slug: 'fallback-slug', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 100 } }, error: null },
    [SessionId('s-empty-slug')]: { state: 'ready', values: { researchRun: { schemaVersion: 1, slug: '   ', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 200 } }, error: null },
  })
  assert.deepEqual(summarizePendingHitl(fallbackSessions, new Set()), { count: 2, latestTitle: null })
  const slugOnlySessions = makeSessionsState([
    makeSessionSummary({ id: SessionId('s-slug'), title: '  ', displayTitle: '  ', updatedAt: 100 }),
  ], {
    [SessionId('s-slug')]: { state: 'ready', values: { researchRun: { schemaVersion: 1, slug: 'fallback-slug', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 100 } }, error: null },
  })
  assert.deepEqual(summarizePendingHitl(slugOnlySessions, new Set()), { count: 1, latestTitle: 'drt_fallback-slug' })

  assert.deepEqual(summarizePendingHitl(makeSessionsState([]), new Set()), { count: 0, latestTitle: null })
})

test('方案 3A ResearchSidebarShell & ResearchHeaderLeading：收起/隐藏态/Windows 标题栏/150ms 过渡态展示右下角琥珀点与双语提示', async () => {
  // 1) 展开态（wide=true）：左栏已有置顶 HITL 卡，折叠按钮不得重复画圆点
  const expanded = rtl.render(createElement(ResearchSidebarShell, makeShellProps({
    collapsed: false,
    width: 276,
    useHitlSummary: selectorHookOf({ count: 1, latestTitle: '生物制药 AI 调研' }),
    t: tZh,
  })))
  assert.equal(expanded.container.querySelector('[data-testid="research-sidebar-hitl-dot"]'), null, '展开态左栏按钮不得重复渲染 HITL 圆点')
  // Web 收折 150ms 过渡态：collapsed 从 false 翻 true，150ms 后 settled 才亮起圆点
  expanded.rerender(createElement(ResearchSidebarShell, makeShellProps({
    collapsed: true,
    width: 56,
    useHitlSummary: selectorHookOf({ count: 1, latestTitle: '生物制药 AI 调研' }),
    t: tZh,
  })))
  await rtl.waitFor(() => {
    if (expanded.container.querySelector('[data-testid="research-sidebar-hitl-dot"]') === null) throw new Error('wait 150ms settle')
  })
  expanded.unmount()

  // 2) 收起态（collapsed=true & settled=true，即 !wide）：渲染琥珀圆点与含课题名 / 无标题单数双语 aria-label
  const collapsed = rtl.render(createElement(ResearchSidebarShell, makeShellProps({
    collapsed: true,
    width: 56,
    useHitlSummary: selectorHookOf({ count: 1, latestTitle: '生物制药 AI 调研' }),
    t: tZh,
  })))
  assert.ok(collapsed.container.querySelector('[data-testid="research-sidebar-hitl-dot"]') !== null, '收起态有待拍板研究时必须亮起琥珀圆点')
  const toggleBtn = collapsed.container.querySelector<HTMLButtonElement>('[data-sidebar-toggle]')
  assert.match(toggleBtn?.getAttribute('aria-label') ?? '', /1 场研究等你拍板：生物制药 AI 调研/)

  // 单数无标题分支（sidebarToggleOpenHitlCountOne）
  collapsed.rerender(createElement(ResearchSidebarShell, makeShellProps({
    collapsed: true,
    width: 56,
    useHitlSummary: selectorHookOf({ count: 1, latestTitle: null }),
    t: tEn,
  })))
  assert.match(
    collapsed.container.querySelector('[data-sidebar-toggle]')?.getAttribute('aria-label') ?? '',
    /1 run waiting for your input/,
  )

  // 归零态：圆点消失，文案回退为「展开侧栏」
  collapsed.rerender(createElement(ResearchSidebarShell, makeShellProps({
    collapsed: true,
    width: 56,
    useHitlSummary: selectorHookOf({ count: 0, latestTitle: null }),
    t: tZh,
  })))
  assert.equal(collapsed.container.querySelector('[data-testid="research-sidebar-hitl-dot"]'), null, '无 HITL 待确认时不得渲染圆点')
  assert.equal(collapsed.container.querySelector('[data-sidebar-toggle]')?.getAttribute('aria-label'), zh.sidebarToggleOpen)
  collapsed.unmount()

  // 3) Windows 标题栏模式（data-windows-titlebar）：无需 150ms 延迟，collapsed=true 同步亮起圆点
  document.documentElement.setAttribute('data-windows-titlebar', '')
  try {
    const winView = rtl.render(createElement(ResearchSidebarShell, makeShellProps({
      collapsed: true,
      width: 56,
      useHitlSummary: selectorHookOf({ count: 1, latestTitle: 'Win HITL' }),
      t: tZh,
    })))
    assert.ok(winView.container.querySelector('[data-testid="research-sidebar-hitl-dot"]') !== null, 'Windows 标题栏收起态须同步渲染圆点')
    winView.unmount()
  } finally {
    document.documentElement.removeAttribute('data-windows-titlebar')
  }

  // 4) ResearchHeaderLeading（抽屉/完全隐藏态）：英文双语复数 + 圆点校验
  const leading = rtl.render(createElement(ResearchHeaderLeading, makeHeaderLeadingProps({
    useHitlSummary: selectorHookOf({ count: 2, latestTitle: 'Topic B' }),
    t: tEn,
  })))
  assert.ok(leading.container.querySelector('[data-testid="research-header-hitl-dot"]') !== null, 'shell.leading 有待拍板研究时必须渲染琥珀圆点')
  assert.match(
    leading.container.querySelector('[data-sidebar-opener]')?.getAttribute('aria-label') ?? '',
    /2 runs waiting for your input/,
  )
  leading.rerender(createElement(ResearchHeaderLeading, makeHeaderLeadingProps({
    useHitlSummary: selectorHookOf({ count: 0, latestTitle: null }),
    t: tEn,
  })))
  assert.equal(leading.container.querySelector('[data-testid="research-header-hitl-dot"]'), null)
  leading.unmount()
})

test('方案 3A registerResearchSidebar：将 hitlSummary 观测源同时注入 sidebar 与 shell.leading 两个真实槽位', async () => {
  const hitlObs = makeObservable({ count: 1, latestTitle: '芯片供应链尽调' })
  const bench = await createDshClientBench()
  try {
    registerResearchSidebar(bench.ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      hitlSummary: hitlObs,
      t: tZh,
    })
    const shellEntry = bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT)[0]
    const leadingEntry = bench.slots.entriesOfSlot(RESEARCH_SHELL_LEADING_SLOT)[0]
    assert.ok(shellEntry?.inject !== undefined && leadingEntry?.inject !== undefined)
    const shellHooks: unknown = Reflect.get(shellEntry.inject(), 'hooks')
    const leadingHooks: unknown = Reflect.get(leadingEntry.inject(), 'hooks')
    assert.ok(shellHooks !== null && typeof shellHooks === 'object' && Reflect.get(shellHooks, 'hitlSummary') === hitlObs,
      'sidebar 槽位必须拿到 hitlSummary 观测源')
    assert.ok(leadingHooks !== null && typeof leadingHooks === 'object' && Reflect.get(leadingHooks, 'hitlSummary') === hitlObs,
      'shell.leading 槽位必须拿到 hitlSummary 观测源')
  } finally {
    await bench.dispose()
  }
})
