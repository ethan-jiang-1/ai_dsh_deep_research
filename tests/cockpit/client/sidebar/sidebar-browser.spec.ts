// sidebar-browser.spec.ts — 研究侧栏三段式参谋台（ResearchSidebarBrowser / RowMenu / 分区 / 归档与搜索）行为回归。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, useSyncExternalStore } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { type SessionListState, type SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import { type WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { loadRtl } from '../../client-dom-helpers.ts'
import { createDshClientBench } from '../../dsh-client-bench-helpers.ts'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { ResearchSidebarBrowser, type ResearchSidebarBrowserProps } from '../../../../packages/deep-research-pack/src/client/sidebar/index.ts'
import { registerResearchSidebar } from '../../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts'
import { isActiveSessionRefusal } from '../../../../packages/deep-research-pack/src/client/sidebar/useSidebarSessionActions.ts'
import { makeSessionListState, makeSessionProjectionSnapshot } from '../../client-fixture-helpers.ts'
import { RESEARCH_SIDEBAR_WORKSPACES_SLOT } from '../../../../packages/deep-research-pack/src/client/contract/keys.ts'
import { readWorkspaceInjected, selectorHookOf, tZh, NOW, HOUR, DAY, makeSessionSummary, makeSessionsState, makeWorkspaceItem, makeWorkspacesSnapshot, makeBrowserProps } from './sidebar-test-helpers.ts'

const rtl = await loadRtl()
afterEach(() => {
  rtl.cleanup()
})


test('ResearchSidebarBrowser：三段隔离、去黑话、点击报告直达简报、零弹窗深挖与 7 天旧对话整理', async () => {
  const openedChats: SessionId[] = []
  const openedFinals: Array<[SessionId, string]> = []
  const promoted: SessionId[] = []
  const archived: SessionId[] = []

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
  assert.deepEqual(activeRows.map(el => el.getAttribute('data-row-key')), ['session:s-hitl', 'session:s-run', 'session:s-paused'])
  const [row0, row1, row2] = activeRows
  assert.ok(row0 !== undefined && row1 !== undefined && row2 !== undefined)
  assert.match(row0.textContent ?? '', /方案待确认/)
  assert.match(row1.textContent ?? '', /正在收集与核验资料/)
  assert.match(row2.textContent ?? '', /未完成 · 点此继续/, '未在运行的历史未交付会话不得谎称正在收集资料')

  // 第二区：研究报告（点有路径报告直达 openSessionFinal，缺路径安全回退 openSession）
  const repSec = container.querySelector('[data-sidebar-section="delivered"]')
  assert.ok(repSec)
  const rep1Row = repSec.querySelector('[data-row-key="session:s-rep-1"]')
  assert.ok(rep1Row !== null)
  rtl.fireEvent.click(rep1Row)
  assert.deepEqual(openedFinals, [['s-rep-1', 'drt_ind-auto/final/readable-v1.md']])
  const repNoPathRow = repSec.querySelector('[data-row-key="session:s-rep-nopath"]')
  assert.ok(repNoPathRow !== null)
  rtl.fireEvent.click(repNoPathRow)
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
  const sweepConfirmBtn = document.querySelector('[data-testid="research-sidebar-sweep-confirm"]')
  assert.ok(sweepConfirmBtn, '整理旧对话必须先弹确认弹窗')
  rtl.fireEvent.click(sweepConfirmBtn)
  await rtl.act(async () => {})
  assert.deepEqual(archived, ['s-other-old'], '整理旧对话只归档 7 天前的其他对话，绝不触碰正式研究')
})

test('ResearchSidebarBrowser：parent 回合结束但 worker 仍 running → 不得显示“未完成 · 点此继续”', async () => {
  const parent = SessionId('s-parent-workers')
  const child = SessionId('s-child-worker')
  const sessions = makeSessionsState(
    [
      makeSessionSummary({
        id: parent,
        title: '等待队员的研究',
        running: false,
        cwd: '/ws/a',
        updatedAt: NOW,
        projectionValues: {
          researchRun: {
            schemaVersion: 1,
            slug: 'waiting-workers',
            phase: 'running',
            hitlKind: null,
            deliveredPath: null,
            updatedAt: NOW,
          },
        },
      }),
      makeSessionSummary({ id: child, title: 'worker', running: true, cwd: '/ws/a', updatedAt: NOW }),
    ],
    {
      [parent]: makeSessionProjectionSnapshot({
        values: {
          subagentCatalog: [{ id: child, name: 'worker', label: 'worker', mode: 'continuable', createdAt: 1 }],
        },
      }),
    },
  )
  const { container } = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useSessions: selectorHookOf(sessions),
  })))
  const row = container.querySelector(`[data-row-key="session:${parent}"]`)
  assert.ok(row, '应渲染 parent 会话行')
  assert.match(row.textContent ?? '', new RegExp(zh.sidebarNoteResearching), 'worker 仍活跃时应显示研究推进中')
  assert.doesNotMatch(row.textContent ?? '', new RegExp(zh.sidebarNotePaused), '不得劝用户继续一场仍在跑的 run')
})


// 负例留证 2026-12-04：BUG-520——直接触发 batchArchive 无弹窗、部分失败抛 uncaught 或 sweepBtn 缺少 sweeping 禁点。
// 红配方：去掉 SidebarSweepConfirmModal 或 partial error notice → 本例红。
test('ResearchSidebarBrowser：行级「…」菜单 aria-expanded、重命名弹窗往返、整理确认与部分归档失败隔离及快捷键唤起搜索（BUG-520）', async () => {
  const renamed: Array<[SessionId, string]> = []
  const archived: SessionId[] = []
  let searchTick = 0
  let expandCalls = 0
  const base = makeBrowserProps()
  const baseSessions = base.useSessions(s => s)
  const baseRep1 = baseSessions.byId[SessionId('s-rep-1')]
  assert.ok(baseRep1 !== undefined)
  const multiOldSessions = makeSessionsState([
    baseRep1,
    makeSessionSummary({ id: SessionId('s-old-fail'), title: '十天前会报错的闲聊', updatedAt: NOW - 10 * DAY, cwd: '/ws/a' }),
    makeSessionSummary({ id: SessionId('s-old-ok'), title: '十天前可归档的闲聊', updatedAt: NOW - 11 * DAY, cwd: '/ws/a' }),
    makeSessionSummary({ id: SessionId('method-coach-hidden'), title: '方法编辑', updatedAt: NOW - 1 * DAY, cwd: '/ws/a', projectionValues: { agentPreset: 'method-editor' } }),
  ])

  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useSessions: selectorHookOf(multiOldSessions),
    useSearchRequests: selectorHookOf(searchTick),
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
  const renameItem = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find(el => el.textContent?.includes('重命名'))
  assert.ok(renameItem, '菜单中应出现「重命名」项')
  rtl.fireEvent.click(renameItem)
  const dialog = document.querySelector('[role="dialog"]')
  assert.ok(dialog, '点击「重命名」后必须弹出原生 Modal 对话框')
  const input = dialog.querySelector('input')
  assert.ok(input)
  rtl.fireEvent.change(input, { target: { value: '工业自动化 2026 终版简报' } })
  const confirmBtn = [...dialog.querySelectorAll('button')].find(b => b.textContent?.includes('保存'))
  assert.ok(confirmBtn)
  rtl.fireEvent.click(confirmBtn)
  await rtl.act(async () => {})
  assert.deepEqual(renamed, [['s-rep-1', '工业自动化 2026 终版简报']])
  assert.equal(document.querySelector('[role="dialog"]'), null, '保存成功后弹窗应关闭')

  // 2. 内部 method-coach 会话不得漏进「其他对话」，且批量归档需弹出确认并隔离单条失败
  const otherToggle = view.container.querySelector('[data-row-key="overflow:other-chats"]')
  assert.ok(otherToggle !== null)
  rtl.fireEvent.click(otherToggle)
  assert.equal(view.container.querySelector('[data-row-key="session:method-coach-hidden"]'), null, '内部 method-coach 不得漏进其他对话')
  const sweepBtn = view.container.querySelector('[data-testid="research-sidebar-sweep-other"]')
  assert.ok(sweepBtn !== null)
  rtl.fireEvent.click(sweepBtn)
  const sweepDialog = document.querySelector('[role="dialog"]')
  assert.ok(sweepDialog, 'BUG-520：整理旧对话必须先弹确认弹窗预告数量')
  assert.match(sweepDialog.textContent ?? '', /2/, '确认弹窗须展示待归档数量')
  const sweepConfirmBtn = sweepDialog.querySelector('[data-testid="research-sidebar-sweep-confirm"]')
  assert.ok(sweepConfirmBtn)
  rtl.fireEvent.click(sweepConfirmBtn)
  await rtl.act(async () => {})
  assert.deepEqual(archived, ['s-old-ok'], '第一条归档失败后仍须继续归档其余旧对话')
  assert.match(view.container.querySelector('[role="alert"]')?.textContent ?? '', /session-locked/, '失败原因须诚实呈现到提示条')

  // 3. 搜索快捷键递增 searchRequest 时展开并打开搜索框，按 Escape 清空并收起
  searchTick = 1
  view.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
    wide: false,
    useSessions: selectorHookOf(multiOldSessions),
    useSearchRequests: selectorHookOf(searchTick),
    expandSidebar: () => { expandCalls += 1 },
  })))
  assert.equal(expandCalls, 1, '折叠态触发搜索快捷键应请求展开侧栏')
  view.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
    wide: true,
    useSessions: selectorHookOf(multiOldSessions),
    useSearchRequests: selectorHookOf(searchTick),
    expandSidebar: () => { expandCalls += 1 },
  })))
  const searchInput = view.container.querySelector('[data-testid="research-sidebar-search-input"]')
  assert.ok(searchInput, '触发搜索快捷键后应渲染搜索框')
  rtl.fireEvent.keyDown(searchInput, { key: 'Escape' })
  assert.equal(view.container.querySelector('[data-testid="research-sidebar-search-input"]'), null, '按 Escape 应清空并关闭搜索框')
})


// 负例留证 2026-12-04：BUG-515——裸调 uiWorkspace.archiveSession 无确认/无撤销/无恢复且归档当前会话陷死空屏；
// 红配方：去掉 archiveConfirm / archiveToast / onArchivedCurrent 与 archived 恢复抽屉。
test('BUG-515：归档成功带撤销 Toast 与已归档恢复抽屉；在途会话弹停止确认；归档当前会话触发安全落点', async () => {
  const archivedCalls: Array<[SessionId, { readonly stopActivity?: boolean } | undefined]> = []
  const unarchivedCalls: SessionId[] = []
  let landedCwd: string | undefined | null = null
  type ArchiveErrorStub = Error & {
    readonly name: string
    readonly rpcError: { readonly code: string; readonly details: { readonly activity: ReadonlyArray<{ readonly kind: string }> } }
  }
  let archiveErrOnce: ArchiveErrorStub | null = Object.assign(new Error('session active'), {
    name: 'WorkspaceArchiveError',
    rpcError: { code: 'workspace/session-active', details: { activity: [{ kind: 'turn' }] } },
  })
  const sessionsState = makeSessionsState([
    makeSessionSummary({
      id: SessionId('s-run'),
      title: '在途研究',
      running: true,
      updatedAt: NOW,
      cwd: '/ws/a',
      retainedBy: { mainView: 1 },
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'run-1', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW } },
    }),
    makeSessionSummary({
      id: SessionId('s-rep-1'),
      title: '已归档历史简报',
      updatedAt: NOW - HOUR,
      cwd: '/ws/a',
      projectionValues: { researchRun: { schemaVersion: 1, slug: 'rep-1', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_rep-1/final.md', updatedAt: NOW - HOUR } },
    }),
  ])
  const workspacesState = makeWorkspacesSnapshot({
    items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'ws-a', path: '/ws/a', sessionIds: [SessionId('s-run'), SessionId('s-rep-1')] })],
    archivedSessionIds: [SessionId('s-rep-1')],
    pinnedSessionIds: [],
  })

  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useSessions: selectorHookOf(sessionsState),
    useWorkspaces: selectorHookOf(workspacesState),
    archiveSession: async (id, opts) => {
      archivedCalls.push([id, opts])
      if (archiveErrOnce !== null && opts?.stopActivity !== true) {
        const err = archiveErrOnce
        archiveErrOnce = null
        throw err
      }
    },
    unarchiveSession: async (id) => { unarchivedCalls.push(id) },
    onArchivedCurrent: (cwd) => { landedCwd = cwd },
  })))

  // 1. 已归档抽屉可见并支持还原
  const archToggle = view.container.querySelector('[data-row-key="overflow:archived-chats"]')
  assert.ok(archToggle, '存在已归档会话时应提供可展开的已归档恢复入口')
  rtl.fireEvent.click(archToggle)
  const restoreBtn = view.container.querySelector('[data-testid="research-sidebar-restore-s-rep-1"]')
  assert.ok(restoreBtn)
  rtl.fireEvent.click(restoreBtn)
  await rtl.act(async () => {})
  assert.deepEqual(unarchivedCalls, ['s-rep-1'])

  // 2. 归档在途当前会话：先弹停止确认，确认后传 stopActivity: true、触发 Toast 撤销与安全落点
  const moreBtn = view.container.querySelector('[data-row-key="session:s-run"] button[aria-label="更多操作"]')
  assert.ok(moreBtn !== null)
  rtl.fireEvent.click(moreBtn)
  const archItem = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find(el => el.textContent?.includes('归档'))
  assert.ok(archItem !== undefined)
  rtl.fireEvent.click(archItem)
  await rtl.act(async () => {})
  const confirmModal = document.querySelector('[role="dialog"]')
  assert.ok(confirmModal, '在途会话归档拒绝时必须弹出停止并归档确认弹窗')
  const stopConfirmBtn = confirmModal.querySelector('[data-testid="research-sidebar-archive-confirm"]')
  assert.ok(stopConfirmBtn)
  rtl.fireEvent.click(stopConfirmBtn)
  await rtl.act(async () => {})
  assert.deepEqual(archivedCalls.at(-1), ['s-run', { stopActivity: true }])
  assert.equal(landedCwd, '/ws/a', '归档当前打开会话后须触发工作区空白新研究落点回调')
  const undoBtn = [...document.querySelectorAll('button')].find(b => b.textContent === zh.sidebarArchiveToastUndo)
  assert.ok(undoBtn, '归档成功后必须呈现可点击「撤销」Toast')
  rtl.fireEvent.click(undoBtn)
  await rtl.act(async () => {})
  assert.deepEqual(unarchivedCalls.at(-1), 's-run')

  // 3. 收起态（!wide）经快捷键请求重命名仍能渲染 Portal 弹窗
  let renameReq = 0
  const collapsed = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    wide: false,
    useSessions: selectorHookOf(sessionsState),
    useWorkspaces: selectorHookOf(workspacesState),
    useRenameRequests: selectorHookOf(renameReq),
  })))
  renameReq = 1
  collapsed.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
    wide: false,
    useSessions: selectorHookOf(sessionsState),
    useWorkspaces: selectorHookOf(workspacesState),
    useRenameRequests: selectorHookOf(renameReq),
  })))
  await rtl.act(async () => {})
  assert.ok(document.querySelector('[role="dialog"]'), '侧栏收起态 (!wide) 经快捷键唤醒重命名时仍须渲染弹窗')

  assert.equal(isActiveSessionRefusal(Object.assign(new Error('active'), { name: 'WorkspaceArchiveError', rpcError: { code: 'workspace/session-active' } })), true)
  assert.equal(isActiveSessionRefusal(Object.assign(new Error('other'), { name: 'WorkspaceArchiveError', rpcError: { code: 'workspace/not-found' } })), false)
  assert.equal(isActiveSessionRefusal(new Error('plain')), false)
})


// 负例留证 2026-12-04：BUG-517 / BUG-518 / BUG-519 / BUG-521 / BUG-525 / BUG-526 / BUG-528 / BUG-531——
// 红配方：去掉 target===currentTarget 守卫、edge-triggered 展开、IME/内显报错、全形态 pinGlyph、
// 回焦/关闭钮、promotingId 锁、总命中过滤或工作区存在性收敛。
test('BUG-517 / BUG-518 / BUG-519 / BUG-521 / BUG-525 / BUG-526 / BUG-528 / BUG-531：键盘隔离、折叠抽屉、IME/报错、图钉、搜索空态、深挖失败与幽灵工作区收敛', async () => {
  const openedChats: SessionId[] = []
  const promoted: SessionId[] = []
  let resolvePromote: (() => void) | null = null
  const base = makeBrowserProps()
  const multiWs: WorkspaceView[] = [
    makeWorkspaceItem({ workspaceId: 'ws-a', title: 'SpaceA', path: '/ws/a' }),
    makeWorkspaceItem({ workspaceId: 'ws-b', title: 'SpaceB', path: '/ws/b' }),
  ]
  const baseSessions = base.useSessions(s => s)
  const baseHitl = baseSessions.byId[SessionId('s-hitl')]
  const baseRep1 = baseSessions.byId[SessionId('s-rep-1')]
  const baseOtherNew = baseSessions.byId[SessionId('s-other-new')]
  assert.ok(baseHitl !== undefined && baseRep1 !== undefined && baseOtherNew !== undefined)
  const pinnedWorkspaces = makeWorkspacesSnapshot({
    items: multiWs,
    archivedSessionIds: [],
    pinnedSessionIds: [SessionId('s-run'), SessionId('s-other-new')],
  })

  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useSessions: selectorHookOf<SessionListState>({
      ...baseSessions,
      byId: {
        ...baseSessions.byId,
        [SessionId('s-hitl')]: { ...baseHitl, retainedBy: {} },
        [SessionId('s-rep-1')]: { ...baseRep1, retainedBy: {} },
        [SessionId('s-other-new')]: { ...baseOtherNew, retainedBy: { mainView: 1 } },
      },
    }),
    useWorkspaces: selectorHookOf(pinnedWorkspaces),
    openSession: (id) => { openedChats.push(id) },
    renameSession: async () => { throw new Error('rename-rpc-denied') },
    promoteSession: async (id) => {
      promoted.push(id)
      if (resolvePromote !== null) await new Promise<void>((r) => { resolvePromote = r })
      throw new Error('session not ready')
    },
  })))

  // BUG-518：选中「其他对话」内部会话时自动展开，但用户点击标题按钮仍可手动折叠
  const otherToggle = view.container.querySelector('[data-row-key="overflow:other-chats"]')
  assert.ok(otherToggle !== null)
  assert.equal(otherToggle.getAttribute('aria-expanded'), 'true', '进入其他对话应自动展开')
  assert.equal(view.container.querySelector('[data-row-key="session:s-other-new"]')?.getAttribute('aria-selected'), 'true', '当前选中行必须标 aria-selected=true 对齐原生 web-ui-nav 定位契约')
  assert.equal(view.container.querySelector('[data-row-key="session:s-run"]')?.getAttribute('aria-selected'), 'false')
  rtl.fireEvent.click(otherToggle)
  assert.equal(otherToggle.getAttribute('aria-expanded'), 'false', 'BUG-518：手动点击后必须能折叠收起')
  rtl.fireEvent.click(otherToggle)
  assert.equal(otherToggle.getAttribute('aria-expanded'), 'true')

  // BUG-521：「进行中」与「其他对话」置顶行也必须显示图钉图标
  assert.ok(view.container.querySelector('[data-row-key="session:s-run"] [data-testid="research-sidebar-pin-glyph"]'), '进行中置顶行须显示图钉')
  assert.ok(view.container.querySelector('[data-row-key="session:s-other-new"] [data-testid="research-sidebar-pin-glyph"]'), '其他对话置顶行须显示图钉')

  // BUG-517：子按钮（… / 深挖）与菜单项按 Enter/Space 绝不触发父行 openChat
  const activeMore = view.container.querySelector('[data-row-key="session:s-hitl"] button[aria-label="更多操作"]')
  assert.ok(activeMore !== null)
  rtl.fireEvent.keyDown(activeMore, { key: 'Enter' })
  assert.deepEqual(openedChats, [], 'BUG-517：在 … 按钮按 Enter 不得触发父行打开会话')

  // BUG-519：重命名 IME isComposing Enter 不误提交；提交失败时错误显现在 Modal 内部
  rtl.fireEvent.click(activeMore)
  const renameMenuItem = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find(el => el.textContent?.includes('重命名'))
  assert.ok(renameMenuItem !== undefined)
  rtl.fireEvent.click(renameMenuItem)
  const dialog = document.querySelector('[role="dialog"]')
  assert.ok(dialog !== null)
  const renameInput = dialog.querySelector('input')
  assert.ok(renameInput !== null)
  rtl.fireEvent.change(renameInput, { target: { value: '中文草稿' } })
  rtl.fireEvent.keyDown(renameInput, { key: 'Enter', isComposing: true })
  assert.ok(document.querySelector('[role="dialog"]'), 'BUG-519：IME 组合态按 Enter 不得提交关闭弹窗')
  rtl.fireEvent.keyDown(renameInput, { key: 'Enter', isComposing: false, keyCode: 13 })
  await rtl.act(async () => {})
  assert.match(document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? '', /rename-rpc-denied/, 'BUG-519：失败报错必须在弹窗内可见')
  const cancelBtn = document.querySelector('[role="dialog"] button')
  assert.ok(cancelBtn !== null)
  rtl.fireEvent.click(cancelBtn) // cancel/close

  // BUG-526：「深挖」发送失败显性报错，且在途防重入
  resolvePromote = () => {}
  const promoteBtn = view.container.querySelector('[data-testid="research-sidebar-promote-s-other-new"]')
  assert.ok(promoteBtn !== null)
  rtl.fireEvent.click(promoteBtn)
  rtl.fireEvent.click(promoteBtn)
  assert.equal(promoted.length, 1, 'BUG-526：在途期间重复点击不得重入调用 promoteSession')
  resolvePromote()
  await rtl.act(async () => {})
  const noticeAlert = view.container.querySelector('[role="alert"]')
  assert.match(noticeAlert?.textContent ?? '', /session not ready/, 'BUG-526：深挖失败必须显性报错')

  // BUG-525：noticeBar 可手动关闭，且搜索清空回焦
  const dismissNotice = view.container.querySelector('[data-testid="research-sidebar-notice-dismiss"]')
  assert.ok(dismissNotice, 'BUG-525：报错条必须有可点击关闭按钮')
  rtl.fireEvent.click(dismissNotice)
  assert.equal(view.container.querySelector('[role="alert"]'), null)

  // BUG-528：搜索命中进行中但研究报告 0 条时，不得出现「没有匹配的研究或对话」；全零命中才统一显示一次
  const searchToggleBtn = view.container.querySelector('[data-testid="research-sidebar-search-toggle"]')
  assert.ok(searchToggleBtn !== null)
  rtl.fireEvent.click(searchToggleBtn)
  const searchInput = view.container.querySelector('[data-testid="research-sidebar-search-input"]')
  assert.ok(searchInput !== null)
  rtl.fireEvent.change(searchInput, { target: { value: '具身智能' } })
  assert.doesNotMatch(view.container.textContent ?? '', new RegExp(zh.sidebarNoMatches), 'BUG-528：有分区命中时不得显示全局无匹配文案')
  rtl.fireEvent.change(searchInput, { target: { value: '不存在的关键词xyz' } })
  assert.ok(view.container.querySelector('[data-testid="research-sidebar-no-matches"]'), '全区无命中时应展示统一无匹配空态')
  const clearBtn = view.container.querySelector(`button[aria-label="${zh.sidebarSearchClear}"]`)
  assert.ok(clearBtn !== null)
  rtl.fireEvent.click(clearBtn)
  assert.equal(document.activeElement, searchInput, 'BUG-525：清空搜索后焦点必须回到搜索输入框')
  rtl.fireEvent.keyDown(searchInput, { key: 'Escape' })

  // BUG-531：多工作区选定 SpaceB 后删除 SpaceB，筛选自动回落「全部空间」不露原始路径
  const wsPicker = view.container.querySelector('[data-testid="research-sidebar-ws-picker"]')
  assert.ok(wsPicker !== null)
  rtl.fireEvent.click(wsPicker)
  const wsBItem = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find(el => el.textContent?.includes('SpaceB'))
  assert.ok(wsBItem !== undefined)
  rtl.fireEvent.click(wsBItem)
  assert.match(view.container.querySelector('[data-testid="research-sidebar-ws-picker"]')?.textContent ?? '', /SpaceB/)
  view.rerender(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useSessions: selectorHookOf(baseSessions),
    useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
      items: [
        makeWorkspaceItem({ workspaceId: 'ws-a', title: 'SpaceA', path: '/ws/a' }),
        makeWorkspaceItem({ workspaceId: 'ws-c', title: 'SpaceC', path: '/ws/c' }),
      ],
    })),
  })))
  assert.match(view.container.querySelector('[data-testid="research-sidebar-ws-picker"]')?.textContent ?? '', new RegExp(zh.sidebarWorkspaceAll), 'BUG-531：删除当前筛选工作区后必须回落全部空间')
})


// 负例留证 2026-12-04：BUG-534——SidebarBrowserSections 缺 role="tree" 祖先容器且重命名框无 aria-label；红配方：移除 role="tree" 或 aria-label → BUG-534 用例红。
// 负例留证 2026-12-04：BUG-547——单工作区搜索仅命中已归档时未自动展开且搜索切换钮消失；红配方：移除 searchTogglePlacedInArchived 或 archivedExpanded 自动展开 → BUG-547 用例红。
// 负例留证 2026-12-04：BUG-552——persistedTitle 混用回退显示标题导致不改字保存被跳过；红配方：改回比较 renameTarget.title → BUG-552 用例红。
test('BUG-534 & BUG-547 & BUG-552：侧栏 ARIA tree/输入框无障碍命名、单工作区搜已归档直达与回退标题可持久化重命名', async () => {
  const renamed: Array<{ readonly id: SessionId; readonly title: string }> = []
  const baseProps = makeBrowserProps({
    renameSession: async (id, title) => { renamed.push({ id, title }) },
    useSessions: selectorHookOf(makeSessionsState([
      makeSessionSummary({
        id: SessionId('s-fallback'),
        updatedAt: NOW - 1000,
        cwd: '/ws/a',
        projectionValues: { researchRun: { schemaVersion: 1, slug: 'alpha', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 1000 } },
      }),
      makeSessionSummary({
        id: SessionId('s-rep-1'),
        title: '工业自动化行业格局',
        updatedAt: NOW - 2000,
        cwd: '/ws/a',
        projectionValues: { researchRun: { schemaVersion: 1, slug: 'ind-auto', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_ind-auto/final/readable-v1.md', updatedAt: NOW - 2000 } },
      }),
      makeSessionSummary({
        id: SessionId('s-archived'),
        title: 'secret-archived-note',
        updatedAt: NOW - 5000,
        cwd: '/ws/a',
      }),
    ])),
    useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
      items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'ws-a', path: '/ws/a' })],
      archivedSessionIds: [SessionId('s-archived')],
    })),
  })

  const view = rtl.render(createElement(ResearchSidebarBrowser, baseProps))

  // BUG-534：每个 role="treeitem" 必须拥有 role="tree" 祖先容器
  const items = view.container.querySelectorAll('[role="treeitem"]')
  assert.ok(items.length > 0)
  for (const item of items) {
    assert.ok(item.closest('[role="tree"]'), `BUG-534：treeitem (${item.getAttribute('data-row-key')}) 缺少 role="tree" 祖先容器`)
  }

  // BUG-552：raw.title 缺失时回退展示 drt_alpha，用户不改动直接点保存仍必须调用 renameSession 持久化
  const fallbackMenuBtn = view.container.querySelector('[data-row-key="session:s-fallback"] button[aria-label="更多操作"]')
  assert.ok(fallbackMenuBtn !== null)
  rtl.fireEvent.click(fallbackMenuBtn)
  rtl.fireEvent.click(rtl.within(document.body).getByText(zh.sidebarMenuRename))
  const renameInput = document.querySelector('input[data-modal-autofocus]')
  assert.ok(renameInput, '必须打开重命名输入框')
  assert.equal(renameInput.getAttribute('aria-label'), zh.sidebarRenameInputAria, 'BUG-534：重命名输入框必须声明 aria-label')
  rtl.fireEvent.click(rtl.within(document.body).getByRole('button', { name: zh.sidebarRenameConfirm }))
  await Promise.resolve()
  assert.deepEqual(renamed, [{ id: 's-fallback', title: 'drt_alpha' }], 'BUG-552：回退标题 drt_alpha 尚未持久化，不改字保存必须调用 renameSession')

  // BUG-547：单工作区搜索仅命中已归档条目时，自动展开已归档抽屉并保留搜索触发钮
  const searchToggle = view.container.querySelector('[data-testid="research-sidebar-search-toggle"]')
  assert.ok(searchToggle)
  rtl.fireEvent.click(searchToggle)
  const searchInput = view.container.querySelector('[data-testid="research-sidebar-search-input"]')
  assert.ok(searchInput !== null)
  assert.equal(searchInput.getAttribute('aria-label'), zh.sidebarSearchPlaceholder, 'BUG-534：搜索框应带 aria-label')
  rtl.fireEvent.change(searchInput, { target: { value: 'secret-archived-note' } })
  assert.equal(
    view.container.querySelector('[data-row-key="overflow:archived-chats"]')?.getAttribute('aria-expanded'),
    'true',
    'BUG-547：搜索仅命中已归档会话时，已归档抽屉必须自动展开',
  )
  assert.ok(view.container.querySelector('[data-row-key="archived:s-archived"]'), 'BUG-547：命中的已归档会话必须立即可见')
  assert.ok(
    view.container.querySelector('[data-testid="research-sidebar-search-toggle"]'),
    'BUG-547：单工作区仅命中已归档时，搜索切换按钮不得消失',
  )
})


// 负例留证 2026-12-07：BUG-704——多工作区切换器同名目录只显示裸 title，无法分辨；红配方：去掉 SidebarWorkspaceBar 路径消歧后缀 → BUG-704 用例红。
test('BUG-704 SidebarWorkspaceBar：同名工作区在菜单与触发器均展示最短区分路径后缀，唯一标题保持简洁', async () => {
  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
      items: [
        makeWorkspaceItem({ workspaceId: 'ws-a', path: '/Users/dev/alpha/research-workspace', title: 'research-workspace' }),
        makeWorkspaceItem({ workspaceId: 'ws-b', path: '/Users/dev/beta/research-workspace', title: 'research-workspace' }),
        makeWorkspaceItem({ workspaceId: 'ws-c', path: '/Users/dev/unique-lab', title: 'unique-lab' }),
      ],
    })),
  })))
  const picker = view.container.querySelector('[data-testid="research-sidebar-ws-picker"]')
  assert.ok(picker, '多工作区应渲染切换按钮')
  rtl.fireEvent.click(picker)
  const menuItems = [...document.querySelectorAll('[role="menuitem"]')].map(el => el.textContent?.trim() ?? '')
  assert.ok(menuItems.some(txt => txt.includes('alpha/research-workspace')), `同名工作区 A 须带区分后缀，实际：${JSON.stringify(menuItems)}`)
  assert.ok(menuItems.some(txt => txt.includes('beta/research-workspace')), `同名工作区 B 须带区分后缀，实际：${JSON.stringify(menuItems)}`)
  const uniqueItem = menuItems.find(txt => txt.includes('unique-lab'))
  assert.equal(uniqueItem, 'unique-lab', '唯一标题工作区不附加多余路径后缀')

  // 选中第一个同名工作区后，触发器文本本身也要可区分
  const alphaItem = [...document.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.includes('alpha/research-workspace'))
  assert.ok(alphaItem)
  rtl.fireEvent.click(alphaItem)
  assert.match(picker.textContent ?? '', /alpha\/research-workspace/, '已选同名工作区在触发器上同样须展示区分后缀')
})


// 负例留证 2026-12-07：BUG-705——侧栏搜索仅匹配 title/slug，搜 Session ID 返回空；红配方：matchesQuery 删掉 item.id → BUG-705 用例红。
test('BUG-705 partitionSidebarSessions：左侧栏搜索支持按完整或前缀 Session ID 命中会话', async () => {
  const { partitionSidebarSessions } = await import('../../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts')
  const res = partitionSidebarSessions([
    {
      id: 'session-2473b678-dead-beef',
      title: 'GPU 架构调研',
      blank: false,
      updatedAt: 200,
      projection: { schemaVersion: 1, updatedAt: 200, slug: 'gpu-arch', phase: 'delivered', deliveredPath: 'drt_gpu-arch/final.md', hitlKind: null },
    },
    {
      id: 'session-9999aaaa-cafe-babe',
      title: '新能源估值',
      blank: false,
      updatedAt: 100,
      projection: { schemaVersion: 1, updatedAt: 100, slug: 'ev-val', phase: 'running', deliveredPath: null, hitlKind: null },
    },
  ], { query: 'SESSION-2473' })
  assert.equal(res.delivered.length, 1, 'BUG-705：按大小写不敏感 Session ID 前缀应命中对应已交付报告')
  assert.equal(res.delivered[0]?.id, 'session-2473b678-dead-beef')
  assert.equal(res.active.length, 0)
})


// 负例留证 2026-12-07：BUG-706——会话行右键不弹上下文菜单且缺「复制会话 ID」；红配方：去掉 onContextMenu 或 copy-id 菜单项 → BUG-706 用例红。
test('BUG-706 ResearchSidebarBrowser：会话行右键弹出上下文菜单并支持复制会话 ID', async () => {
  let copiedText: string | null = null
  const origClipboard = navigator.clipboard
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string): Promise<void> => { copiedText = text } },
  })
  try {
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps()))
    const row = view.container.querySelector('[data-row-key="session:s-rep-1"]')
    assert.ok(row)
    const prevented = !rtl.fireEvent.contextMenu(row)
    assert.equal(prevented, true, 'BUG-706：右键会话行必须拦截浏览器原生右键菜单')
    const menuItems = [...document.querySelectorAll('[role="menuitem"]')]
    assert.ok(menuItems.length > 0, 'BUG-706：右键会话行必须弹出研究操作菜单')
    const copyItem = menuItems.find(el => /复制会话 ID|Copy session ID/i.test(el.textContent ?? ''))
    assert.ok(copyItem, `BUG-706：菜单必须包含「复制会话 ID」，实际：${JSON.stringify(menuItems.map(el => el.textContent?.trim()))}`)
    rtl.fireEvent.click(copyItem)
    await rtl.act(async () => {})
    assert.equal(copiedText, 's-rep-1', '点击「复制会话 ID」应写入完整 sessionId')
  } finally {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: origClipboard })
    rtl.cleanup()
  }
})


// 负例留证 2026-12-07：BUG-708——单工作区隐藏切换条导致侧栏完全找不到「添加研究目录」入口；红配方：去掉单工作区添加按钮 → BUG-708 用例红。
test('BUG-708 ResearchSidebarBrowser：单工作区默认态仍提供可见的「添加研究目录」按钮并遵守离场守卫', async () => {
  let chooseCalls = 0
  let allowLeave = false
  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
      items: [makeWorkspaceItem({ workspaceId: 'ws-only', path: '/ws/only', title: 'only' })],
    })),
    chooseWorkspace: async () => { chooseCalls += 1 },
    guardLeave: () => allowLeave,
  })))
  const addBtn = view.container.querySelector('[data-testid="research-sidebar-add-workspace"]')
  assert.ok(addBtn, 'BUG-708：单工作区默认态必须提供可见的添加研究目录按钮')
  rtl.fireEvent.click(addBtn)
  await rtl.act(async () => {})
  assert.equal(chooseCalls, 0, '离场守卫拒绝时不得打开目录选择')
  allowLeave = true
  rtl.fireEvent.click(addBtn)
  await rtl.act(async () => {})
  assert.equal(chooseCalls, 1, '离场守卫放行后应调用 chooseWorkspace')
})


// 负例留证 2026-12-07：BUG-718——SidebarRowMenu 缺失 autoFocus 与 cursor anchorPoint/contextual，且已归档行缺 role="treeitem"；
// 红配方：去掉 autoFocus/anchorPoint/contextual 或归档行 role="treeitem" → BUG-718 用例红。
test('BUG-718 ResearchSidebarBrowser & SidebarRowMenu：右键菜单按光标坐标弹出并自动聚焦支持 ArrowDown，归档行具 treeitem 语义', async () => {
  const { SidebarRowMenu } = await import('../../../../packages/deep-research-pack/src/client/sidebar/index.ts')
  assert.equal(typeof SidebarRowMenu, 'function')

  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
      items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'research-workspace', path: '/ws/a' })],
      archivedSessionIds: [SessionId('s-other-old')],
    })),
  })))

  // 1. 展开归档分组，校验归档行具 WAI-ARIA role="treeitem" + tabIndex=0
  const archToggle = view.container.querySelector('[data-row-key="overflow:archived-chats"]')
  assert.ok(archToggle, '存在已归档会话时应显示归档分组开关')
  rtl.fireEvent.click(archToggle)
  const archRow = view.container.querySelector('[data-row-key="archived:s-other-old"]')
  assert.ok(archRow, '展开后应渲染已归档行')
  assert.equal(archRow.getAttribute('role'), 'treeitem', 'BUG-718：role="tree" 内的已归档行必须声明 role="treeitem"')
  assert.equal(archRow.getAttribute('tabindex'), '0', 'BUG-718：已归档行必须可键盘聚焦（tabIndex=0）')

  // 2. 在未悬停行上右键点击，菜单必须 autoFocus 进 [role="menu"] 且支持 ArrowDown 键盘移动
  const row = view.container.querySelector('[data-row-key="session:s-rep-1"]')
  assert.ok(row)
  rtl.fireEvent.contextMenu(row, { clientX: 46, clientY: 223 })
  await rtl.act(async () => {})
  const menu = document.querySelector('[role="menu"]')
  assert.ok(menu, '右键必须弹出上下文菜单')
  assert.equal(menu.hasAttribute('data-context-menu'), true, 'BUG-718：右键菜单必须声明 contextual / anchorPoint 模式（data-context-menu）')
  assert.equal(
    menu.contains(document.activeElement),
    true,
    `BUG-718：右键打开的 SidebarRowMenu 必须自动将焦点移入 [role="menu"]，当前焦点：${document.activeElement?.tagName}:${document.activeElement?.getAttribute('role')}`,
  )
  const firstFocused = document.activeElement
  assert.ok(firstFocused instanceof Element)
  rtl.fireEvent.keyDown(firstFocused, { key: 'ArrowDown' })
  await rtl.act(async () => {})
  assert.notEqual(document.activeElement, firstFocused, 'BUG-718：聚焦进入菜单后按 ArrowDown 必须移动到下一菜单项')
  assert.equal(menu.contains(document.activeElement), true, 'ArrowDown 移动后焦点仍应留在 [role="menu"] 内')
})


test('方案 A ResearchSidebarBrowser：移除「全部档案 ›」并由 registerResearchSidebar 接线绿框研究档案与 focusArchives', async () => {
  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({})))
  const deliveredSection = view.container.querySelector('[data-sidebar-section="delivered"]')
  assert.ok(deliveredSection !== null)
  assert.equal(deliveredSection.querySelector('[data-testid="sidebar-all-archives-link"]'), null, '方案 A 已将研究档案下沉左栏底部，不再在研究报告标题渲染冗余全部档案链接')

  const bench = await createDshClientBench()
  let defaultsOpened = 0
  try {
    const { ctx, slots } = bench
    const wired = registerResearchSidebar(ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      openDefaults: () => { defaultsOpened += 1 },
      t: tZh,
    })
    const entry = slots.entries(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0]
    const injected = readWorkspaceInjected(entry)
    assert.equal(typeof wired.focusArchives, 'function')
    assert.equal(typeof injected.hooks.focusArchivesRequests?.getSnapshot, 'function')
    const before = injected.hooks.focusArchivesRequests?.getSnapshot() ?? 0
    wired.focusArchives()
    assert.equal(injected.hooks.focusArchivesRequests?.getSnapshot(), before + 1)
    assert.equal(defaultsOpened, 0)
  } finally {
    await bench.dispose()
  }
})


// 负例留证 2026-12-09：BUG-736 / BUG-743 — 侧栏行标题保留 title 全文且无投影 lead 会话归入 pending 分组。
test('BUG-736 / BUG-743 SidebarBrowserSections：行标题含 title 且无投影 lead 归入待识别分组', async () => {
  const { partitionSidebarSessions } = await import('../../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts')
  const partitioned = partitionSidebarSessions([
    { id: 's1', title: 'delivered report', blank: false, updatedAt: 1, agentPreset: 'lead', projection: null },
    { id: 's2', title: 'plain chat', blank: false, updatedAt: 1, agentPreset: 'analyst', projection: null },
  ])
  assert.deepEqual(partitioned.pending.map(x => x.id), ['s1'])
  assert.deepEqual(partitioned.other.map(x => x.id), ['s2'])

  const mkRow = (p: Partial<SessionSummary> & { readonly id: SessionId }): SessionSummary => ({
    displayTitle: p.title ?? '', running: false, retainedBy: {}, blank: false, updatedAt: 1, ...p,
  })
  const rows: readonly SessionSummary[] = [
    mkRow({ id: SessionId('s-pend'), title: '超长待识别研究标题', cwd: '/ws/a', projectionValues: { agentPreset: 'lead' } }),
    mkRow({ id: SessionId('s-chat'), title: '普通对话标题', cwd: '/ws/a', projectionValues: { agentPreset: 'analyst' } }),
  ]
  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useSessions: selectorHookOf(makeSessionListState({
      ids: rows.map(r => r.id),
      byId: { [SessionId('s-pend')]: rows[0]!, [SessionId('s-chat')]: rows[1]! },
    })),
  })))
  const pendingRow = view.container.querySelector('[data-sidebar-section="pending"] [data-row-key="session:s-pend"]')
  assert.ok(pendingRow !== null, 'BUG-743：无投影 lead 必须渲染进 pending 分组')
  assert.ok(pendingRow.querySelector('[title="超长待识别研究标题"]') !== null, 'BUG-736：侧栏行标题必须带 title 属性')
})


test('ResearchSidebarBrowser：点击 pending 回填为 idle 跌入 other 不炸开抽屉，F5 异步水合 other 仍展开，且单工作区隔离外部会话', async () => {
  const targetId = SessionId('s-pend-click')
  const makeSnap = (withIdleProj: boolean): SessionListState => makeSessionListState({
    ids: [targetId, SessionId('s-ext-smoke')],
    byId: {
      [targetId]: {
        id: targetId,
        title: '待识别变成普通对话',
        displayTitle: '待识别变成普通对话',
        running: false,
        blank: false,
        updatedAt: NOW - 1000,
        cwd: '/ws/a',
        retainedBy: { mainView: 1 },
        projectionValues: { agentPreset: 'lead' },
      },
      [SessionId('s-ext-smoke')]: {
        id: SessionId('s-ext-smoke'),
        title: '外部 smoke 会话',
        displayTitle: '外部 smoke 会话',
        running: false,
        blank: false,
        updatedAt: NOW - 500,
        cwd: '/ws/smoke-ext',
        retainedBy: {},
        projectionValues: { agentPreset: 'lead' },
      },
    },
    projectionsBySession: withIdleProj
      ? {
        [targetId]: makeSessionProjectionSnapshot({
          values: {
            researchRun: {
              schemaVersion: 1,
              slug: null,
              phase: 'idle',
              hitlKind: null,
              deliveredPath: null,
              updatedAt: NOW,
            },
          },
        }),
      }
      : {},
  })

  let currentSnap = makeSnap(false)
  const listeners = new Set<() => void>()
  const useSessions: ResearchSidebarBrowserProps['useSessions'] = (sel) => {
    const snap = useSyncExternalStore(
      (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
      () => currentSnap,
    )
    return sel(snap)
  }
  const singleWs = makeWorkspacesSnapshot({
    items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'WS-A', path: '/ws/a', sessionIds: [targetId] })],
  })

  const view = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useSessions,
    useWorkspaces: selectorHookOf(singleWs),
  })))
  assert.equal(view.container.querySelector('[data-row-key="session:s-ext-smoke"]'), null, '单工作区必须隐藏未登记外部目录会话')
  assert.ok(view.container.querySelector('[data-sidebar-section="pending"] [data-row-key="session:s-pend-click"]') !== null)

  // 模拟点击后投影到达，将当前已选中会话从 pending 重分类为 other
  rtl.act(() => {
    currentSnap = makeSnap(true)
    for (const fn of listeners) fn()
  })
  assert.ok(view.container.querySelector('[data-sidebar-section="other"]') !== null)
  const otherToggle = view.container.querySelector('[data-row-key="overflow:other-chats"]')
  assert.equal(otherToggle?.getAttribute('aria-expanded'), 'false', '当前已选会话因重分类跌入 other 时不得突然炸开折叠抽屉')

  // F5 异步水合：首帧 sessions 为空（pending），随后加载且主视图选中 other 会话（retainedBy.mainView=1）→ 仍自动展开（守 BUG-518）
  const f5Id = SessionId('s-other-f5')
  let f5Snap: SessionListState = makeSessionListState({ phase: 'pending' })
  const f5Listeners = new Set<() => void>()
  const useF5Sessions: ResearchSidebarBrowserProps['useSessions'] = (sel) => {
    const snap = useSyncExternalStore(
      (fn) => { f5Listeners.add(fn); return () => { f5Listeners.delete(fn) } },
      () => f5Snap,
    )
    return sel(snap)
  }
  const f5View = rtl.render(createElement(ResearchSidebarBrowser, makeBrowserProps({
    useSessions: useF5Sessions,
    useWorkspaces: selectorHookOf(makeWorkspacesSnapshot({
      items: [makeWorkspaceItem({ workspaceId: 'ws-a', title: 'WS-A', path: '/ws/a', sessionIds: [f5Id] })],
    })),
  })))
  rtl.act(() => {
    f5Snap = makeSessionListState({
      ids: [f5Id],
      byId: {
        [f5Id]: {
          id: f5Id,
          title: 'F5 恢复的普通对话',
          displayTitle: 'F5 恢复的普通对话',
          running: false,
          blank: false,
          updatedAt: NOW - 1000,
          cwd: '/ws/a',
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'analyst' },
        },
      },
    })
    for (const fn of f5Listeners) fn()
  })
  const f5Toggle = f5View.container.querySelector('[data-row-key="overflow:other-chats"]')
  assert.equal(f5Toggle?.getAttribute('aria-expanded'), 'true', 'F5 异步加载恢复选中 other 会话仍应自动展开抽屉（BUG-518）')
})
