// research-sidebar.spec.mjs — 研究侧栏薄壳（sidebar + shell.leading）与三段式参谋台（sidebar.workspaces）行为回归。
//
// 验证面：
//   ① ResearchSidebarShell：渲染「新研究」主钮（非「新会话」）、双语切换、折叠态 rail 与面板导航；
//   ② ResearchSidebarBrowser：进行中（待确认置顶、零 HITL1 黑话） / 研究报告（单行书架点击直达 openSessionFinal，
//      缺 deliveredPath 安全回退 openSession） / 其他对话（默认折叠、自动展开、零弹窗一键深挖、7 天旧对话整理不碰正式研究）；
//   ③ 单工作区隐藏目录条，多工作区显示工作区切换器；
//   ④ DSH 真实 SlotRegistry 装配：sidebar 声明 8 子槽 + ui-workspace 并存时 sidebar.workspaces priority -1 零重复子槽报错。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { loadRtl, makeTranslator } from '../client-dom-helpers.mjs'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../../vendor/dsh/packages/client/locale/src/client/index.ts'
import { SlotRegistry } from '../../../vendor/dsh/packages/client/ui-renderer/src/client/index.ts'
import { zh, en } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { ResearchSidebarShell } from '../../../packages/deep-research-pack/src/client/ResearchSidebarShell.tsx'
import { ResearchSidebarBrowser } from '../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx'
import { matchesNormalizedBinding, registerResearchSidebar } from '../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts'
import {
  RESEARCH_SHELL_LEADING_SLOT,
  RESEARCH_SIDEBAR_SLOT,
  RESEARCH_SIDEBAR_WORKSPACES_SLOT,
} from '../../../packages/deep-research-pack/src/client/keys.ts'

const tZh = makeTranslator(zh)
const tEn = makeTranslator(en)

const NOW = Date.now()
const DAY = 24 * 60 * 60 * 1000

function makeBrowserProps(overrides = {}) {
  const sessionsState = {
    ids: ['s-hitl', 's-run', 's-paused', 's-rep-1', 's-rep-nopath', 's-other-new', 's-other-old'],
    byId: {
      's-hitl': {
        id: 's-hitl', title: '国产算力芯片尽调', blank: false, updatedAt: NOW - 10 * 60 * 1000, cwd: '/ws/a',
        projectionValues: { researchRun: { schemaVersion: 1, slug: null, phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: NOW - 10 * 60 * 1000 } },
      },
      's-run': {
        id: 's-run', title: '具身智能灵巧手 BOM', blank: false, running: true, updatedAt: NOW - 30 * 60 * 1000, cwd: '/ws/a',
        projectionValues: { researchRun: { schemaVersion: 1, slug: 'hand-bom', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 30 * 60 * 1000 } },
      },
      's-paused': {
        id: 's-paused', title: '三天前暂停的调研', blank: false, running: false, updatedAt: NOW - 3 * DAY, cwd: '/ws/a',
        projectionValues: { researchRun: { schemaVersion: 1, slug: 'paused-run', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 3 * DAY } },
      },
      's-rep-1': {
        id: 's-rep-1', title: '工业自动化行业格局', blank: false, updatedAt: NOW - 2 * 60 * 60 * 1000, cwd: '/ws/a',
        retainedBy: { mainView: 1 },
        projectionValues: { researchRun: { schemaVersion: 1, slug: 'ind-auto', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_ind-auto/final/readable-v1.md', updatedAt: NOW - 2 * 60 * 60 * 1000 } },
      },
      's-rep-nopath': {
        id: 's-rep-nopath', title: '缺路径历史报告', blank: false, updatedAt: NOW - 3 * DAY, cwd: '/ws/a',
        projectionValues: { researchRun: { schemaVersion: 1, slug: 'old-rep', phase: 'delivered', hitlKind: null, deliveredPath: null, updatedAt: NOW - 3 * DAY } },
      },
      's-other-new': {
        id: 's-other-new', title: '头部显卡选购对比', blank: false, updatedAt: NOW - 1 * DAY, cwd: '/ws/a',
        projectionValues: { researchRun: { schemaVersion: 1, slug: null, phase: 'idle', hitlKind: null, deliveredPath: null, updatedAt: NOW - 1 * DAY } },
      },
      's-other-old': {
        id: 's-other-old', title: '十天前随手问答', blank: false, updatedAt: NOW - 10 * DAY, cwd: '/ws/a',
        projectionValues: undefined,
      },
    },
    projectionsBySession: {},
  }
  const workspacesState = {
    items: [{ workspaceId: 'ws-a', title: 'research-workspace', path: '/ws/a', sessionIds: [] }],
    archivedSessionIds: [],
    pinnedSessionIds: [],
    state: 'idle',
    phase: 'ready',
    error: null,
  }
  return {
    wide: true,
    expandSidebar: () => {},
    useSessions: (selector) => selector(sessionsState),
    useWorkspaces: (selector) => selector(workspacesState),
    usePanelInfo: (selector) => selector({ activePanelId: null }),
    openSession: () => {},
    openSessionFinal: () => {},
    backToChat: () => {},
    pinSession: async () => {},
    unpinSession: async () => {},
    archiveSession: async () => {},
    renameSession: async () => {},
    promoteSession: async () => {},
    chooseWorkspace: async () => {},
    t: tZh,
    ...overrides,
  }
}

test('ResearchSidebarShell：主入口渲染「新研究 / New Research」并触发 startResearch，无「新会话」字样', async () => {
  const rtl = await loadRtl()
  let started = 0
  let toggled = 0
  const selectedPanels = []
  const baseProps = {
    collapsed: false,
    width: 276,
    startResearch: () => { started += 1 },
    toggleSidebar: () => { toggled += 1 },
    selectPanel: (id) => { selectedPanels.push(id) },
    usePanels: (sel) => sel([{ id: 'deep-research-hub', order: 15, label: '方法与归档' }]),
    useShortcuts: (sel) => sel([]),
    usePanelInfo: (sel) => sel({ activePanelId: null }),
    renderSlot: (name) => createElement('span', { 'data-mock-slot': name }),
    t: tZh,
  }
  try {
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

    rtl.fireEvent.click(rZh.container.querySelector('button[aria-label="收起侧栏"]'))
    assert.equal(toggled, 1)
    rZh.unmount()

    const rEn = rtl.render(createElement(ResearchSidebarShell, { ...baseProps, t: tEn }))
    assert.match(rEn.container.querySelector('[data-testid="research-sidebar-new"]')?.textContent ?? '', /New Research/)
    rEn.unmount()
  } finally {
    rtl.cleanup()
  }
})

test('ResearchSidebarBrowser：三段隔离、去黑话、点击报告直达简报、零弹窗深挖与 7 天旧对话整理', async () => {
  const rtl = await loadRtl()
  const openedChats = []
  const openedFinals = []
  const promoted = []
  const archived = []

  try {
    const { container } = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      openSession: (id) => { openedChats.push(id) },
      openSessionFinal: (id, path) => { openedFinals.push([id, path]) },
      promoteSession: async (id) => { promoted.push(id) },
      archiveSession: async (id) => { archived.push(id) },
    })))

    // 单工作区不显示 research-workspace 文件夹噪音
    assert.doesNotMatch(container.textContent ?? '', /research-workspace/, '单工作区不应暴露英文目录名')
    assert.doesNotMatch(container.textContent ?? '', /HITL1|W2|drt_/, '表层不得暴露 HITL1 / W2 / drt_ 黑话')

    // 第一区：进行中（待确认置顶在调研中之前）
    const activeSec = container.querySelector('[data-sidebar-section="active"]')
    assert.ok(activeSec, '存在活跃课题时应渲染进行中分区')
    const activeRows = [...activeSec.querySelectorAll('[data-row-key^="session:"]')]
    assert.deepEqual(activeRows.map((el) => el.getAttribute('data-row-key')), ['session:s-hitl', 'session:s-run', 'session:s-paused'])
    assert.match(activeRows[0].textContent ?? '', /方案待确认/)
    assert.match(activeRows[1].textContent ?? '', /正在收集与核验资料/)
    assert.match(activeRows[2].textContent ?? '', /未完成 · 点此继续/, '未在运行的历史未交付会话不得谎称正在收集资料')

    // 第二区：研究报告（点有路径报告直达 openSessionFinal，缺路径安全回退 openSession）
    const repSec = container.querySelector('[data-sidebar-section="delivered"]')
    assert.ok(repSec)
    rtl.fireEvent.click(repSec.querySelector('[data-row-key="session:s-rep-1"]'))
    assert.deepEqual(openedFinals, [['s-rep-1', 'drt_ind-auto/final/readable-v1.md']])
    rtl.fireEvent.click(repSec.querySelector('[data-row-key="session:s-rep-nopath"]'))
    assert.deepEqual(openedChats, ['s-rep-nopath'])

    // 第三区：其他对话默认折叠
    const toggleBtn = container.querySelector('[data-row-key="overflow:other-chats"]')
    assert.ok(toggleBtn)
    assert.equal(toggleBtn.getAttribute('aria-expanded'), 'false', '其他对话默认应折叠收纳')
    assert.equal(container.querySelector('[data-row-key="session:s-other-new"]'), null)

    // 展开后可零弹窗一键深挖 & 一键整理 7 天前旧对话（不碰正式研究）
    rtl.fireEvent.click(toggleBtn)
    assert.equal(toggleBtn.getAttribute('aria-expanded'), 'true')
    const promoteBtn = container.querySelector('[data-testid="research-sidebar-promote-s-other-new"]')
    assert.ok(promoteBtn, '其他对话行应提供一键深挖按钮')
    rtl.fireEvent.click(promoteBtn)
    await rtl.act(async () => {})
    assert.deepEqual(promoted, ['s-other-new'], '零弹窗一键深挖应直接调用 promoteSession')

    const sweepBtn = container.querySelector('[data-testid="research-sidebar-sweep-other"]')
    assert.ok(sweepBtn, '存在超过 7 天的其他对话时应显示整理旧对话按钮')
    rtl.fireEvent.click(sweepBtn)
    await rtl.act(async () => {})
    assert.deepEqual(archived, ['s-other-old'], '整理旧对话只归档 7 天前的其他对话，绝不触碰正式研究')
  } finally {
    rtl.cleanup()
  }
})

test('ResearchSidebarBrowser：行级「…」菜单 aria-expanded、重命名弹窗往返、部分归档失败隔离与快捷键唤起搜索', async () => {
  const rtl = await loadRtl()
  const renamed = []
  const archived = []
  let searchTick = 0
  let expandCalls = 0
  const base = makeBrowserProps()
  const multiOldSessions = {
    ...base.useSessions((s) => s),
    ids: ['s-rep-1', 's-old-fail', 's-old-ok', 'method-coach-hidden'],
    byId: {
      's-rep-1': base.useSessions((s) => s).byId['s-rep-1'],
      's-old-fail': { id: 's-old-fail', title: '十天前会报错的闲聊', blank: false, updatedAt: NOW - 10 * DAY, cwd: '/ws/a', projectionValues: undefined },
      's-old-ok': { id: 's-old-ok', title: '十天前可归档的闲聊', blank: false, updatedAt: NOW - 11 * DAY, cwd: '/ws/a', projectionValues: undefined },
      'method-coach-hidden': { id: 'method-coach-hidden', title: '方法编辑', blank: false, updatedAt: NOW - 1 * DAY, cwd: '/ws/a', projectionValues: { agentPreset: 'method-editor' } },
    },
  }

  try {
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
      useSessions: (sel) => sel(multiOldSessions),
      useSearchRequests: (sel) => sel(searchTick),
      expandSidebar: () => { expandCalls += 1 },
      renameSession: async (id, title) => { renamed.push([id, title]) },
      archiveSession: async (id) => {
        if (id === 's-old-fail') throw new Error('session-locked')
        archived.push(id)
      },
    })))

    // 1. 行级「…」菜单保持 aria-expanded=true 且点击「重命名」弹出原生 Modal 并提交 renameSession
    const moreBtn = view.container.querySelector('[data-row-key="session:s-rep-1"] button[aria-label="更多操作"]')
    assert.ok(moreBtn)
    assert.equal(moreBtn.getAttribute('aria-expanded'), 'false')
    rtl.fireEvent.click(moreBtn)
    assert.equal(moreBtn.getAttribute('aria-expanded'), 'true', '菜单展开时触发钮必须标明 aria-expanded=true 以锁住 rowActions 不塌缩')
    const renameItem = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((el) => el.textContent?.includes('重命名'))
    assert.ok(renameItem, '菜单中应出现「重命名」项')
    rtl.fireEvent.click(renameItem)
    const dialog = document.querySelector('[role="dialog"]')
    assert.ok(dialog, '点击「重命名」后必须弹出原生 Modal 对话框')
    const input = dialog.querySelector('input')
    assert.ok(input)
    rtl.fireEvent.change(input, { target: { value: '工业自动化 2026 终版简报' } })
    const confirmBtn = [...dialog.querySelectorAll('button')].find((b) => b.textContent?.includes('保存'))
    assert.ok(confirmBtn)
    rtl.fireEvent.click(confirmBtn)
    await rtl.act(async () => {})
    assert.deepEqual(renamed, [['s-rep-1', '工业自动化 2026 终版简报']])
    assert.equal(document.querySelector('[role="dialog"]'), null, '保存成功后弹窗应关闭')

    // 2. 内部 method-coach 会话不得漏进「其他对话」，且批量归档单条失败不阻断其余
    rtl.fireEvent.click(view.container.querySelector('[data-row-key="overflow:other-chats"]'))
    assert.equal(view.container.querySelector('[data-row-key="session:method-coach-hidden"]'), null, '内部 method-coach 不得漏进其他对话')
    rtl.fireEvent.click(view.container.querySelector('[data-testid="research-sidebar-sweep-other"]'))
    await rtl.act(async () => {})
    assert.deepEqual(archived, ['s-old-ok'], '第一条归档失败后仍须继续归档其余旧对话')
    assert.match(view.container.querySelector('[role="alert"]')?.textContent ?? '', /session-locked/, '失败原因须诚实呈现到提示条')

    // 3. 搜索快捷键递增 searchRequest 时展开并打开搜索框，按 Escape 清空并收起
    searchTick = 1
    view.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
      wide: false,
      useSessions: (sel) => sel(multiOldSessions),
      useSearchRequests: (sel) => sel(searchTick),
      expandSidebar: () => { expandCalls += 1 },
    })))
    assert.equal(expandCalls, 1, '折叠态触发搜索快捷键应请求展开侧栏')
    view.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
      wide: true,
      useSessions: (sel) => sel(multiOldSessions),
      useSearchRequests: (sel) => sel(searchTick),
      expandSidebar: () => { expandCalls += 1 },
    })))
    const searchInput = view.container.querySelector('[data-testid="research-sidebar-search-input"]')
    assert.ok(searchInput, '触发搜索快捷键后应渲染搜索框')
    rtl.fireEvent.keyDown(searchInput, { key: 'Escape' })
    assert.equal(view.container.querySelector('[data-testid="research-sidebar-search-input"]'), null, '按 Escape 应清空并关闭搜索框')
  } finally {
    rtl.cleanup()
  }
})

test('matchesNormalizedBinding：精确匹配物理键与修饰键组合', () => {
  const webMacSearch = { code: 'KeyK', modifiers: ['alt', 'meta'] }
  assert.equal(matchesNormalizedBinding({ code: 'KeyK', control: false, alt: true, shift: false, meta: true }, webMacSearch), true)
  assert.equal(matchesNormalizedBinding({ code: 'KeyK', control: false, alt: false, shift: false, meta: true }, webMacSearch), false)
  assert.equal(matchesNormalizedBinding({ code: 'KeyJ', control: false, alt: true, shift: false, meta: true }, webMacSearch), false)
  assert.equal(matchesNormalizedBinding({ code: 'KeyK', control: false, alt: true, shift: true, meta: true }, webMacSearch), false)
})

test('registerResearchSidebar 真实 SlotRegistry 装配：sidebar+shell.leading 声明 8 子槽且与 ui-workspace 并存零冲突', async () => {
  const ctx = new Context()
  try {
    const locale = new LocaleRuntime(ctx)
    ctx.provide('locale', locale)
    ctx.provide('layout', { toggleSidebar: () => {}, selectPanel: () => {} })
    ctx.provide('uiWorkspace', {
      pinSession: async () => {},
      unpinSession: async () => {},
      archiveSession: async () => {},
    })
    await ctx.plugin(SlotRegistry).await()
    const slots = ctx.get('slots')
    const dRoot = slots.register({
      name: 'root',
      children: {
        [RESEARCH_SIDEBAR_SLOT]: { kind: 'single', scope: 'root' },
        [RESEARCH_SHELL_LEADING_SLOT]: { kind: 'single', scope: 'root' },
      },
    }, () => null)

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
        'sidebar.workspaces.session.menu.item': { kind: 'list', scope: 'root' },
        'sidebar.workspaces.session.row.action': { kind: 'list', scope: 'root' },
        'sidebar.session.row.leading': { kind: 'list', scope: 'root' },
        'sidebar.session.row.hover': { kind: 'list', scope: 'root' },
      },
    }, () => 'upstream')

    assert.equal(slots.entriesOfSlot(RESEARCH_SIDEBAR_SLOT).length, 1, 'sidebar 薄壳必须挂载')
    assert.equal(slots.entriesOfSlot(RESEARCH_SHELL_LEADING_SLOT).length, 1, 'shell.leading 折叠顶栏必须挂载')
    const entries = slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)
    assert.equal(entries.length, 1, 'single 槽仅返回唯一胜出 occupant')
    assert.equal(entries[0].options.priority, -1, '本包参谋台必须以 priority -1 胜出')

    dUpstreamWs()
    dRoot()
  } finally {
    await ctx.fiber.dispose()
  }
})
