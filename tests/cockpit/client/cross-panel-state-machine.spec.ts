// cross-panel-state-machine.spec.mjs — M3 ③ 侧栏 × ResearchHubPanel × 快捷键 跨面板工作区/归档/离页交错状态机属性测试。
//
// 装配真 `vendor/dsh` `LayoutController` + `SlotRegistry` + `LocaleRuntime`（dsh-client-bench-helpers.ts），
// 用 fast-check 交错执行：selectWorkspace / deleteWorkspace / openHub / setHubDirty / backToChat /
// 快捷键（session.new / session.fork / session.rename / session.archive）/ archiveCurrent / undoArchive。
//
// 验证不变量：
//   1. 删除当前选中工作区或退化为单工作区后，共享 selectedWorkspacePath 必须复位为 null（永不残留幽灵路径锁死 Hub，BUG-614）；
//   2. Hub 激活（真实 LayoutController.panelInfo）且离页守卫阻止时，全路径快捷键与 startResearch 绝不能绕过离页守卫（BUG-532/533/613）；
//   3. 归档当前会话触发安全落点回调且撤销后状态一致，无死屏残留（BUG-515）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, useSyncExternalStore } from 'react'
import fc from 'fast-check'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceId, WorkspaceSnapshot, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { ILayout, MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ShortcutCatalogEntry, ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import { loadRtl, makeTranslator } from '../client-dom-helpers.ts'
import { createDshClientBench } from '../dsh-client-bench-helpers.ts'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { registerResearchSidebar } from '../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts'
import { ResearchSidebarBrowser, type ResearchSidebarBrowserProps } from '../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx'
import { createHubNavControl } from '../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts'
import {
  archivedSessionSetOf,
  deliveredPathOf,
  normalizeWorkspacePath,
  resolveEffectiveWorkspacePath,
} from '../../../packages/deep-research-pack/src/client/contract/cross-panel-state.ts'
import { isLayoutPanelActive, reportClientSoftError } from '../../../packages/deep-research-pack/src/client/contract/dsh-seam.ts'
import {
  RESEARCH_HUB_PANEL_ID,
  RESEARCH_SIDEBAR_WORKSPACES_SLOT,
} from '../../../packages/deep-research-pack/src/client/contract/keys.ts'

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

function wrapTranslator(table: Readonly<Record<string, string>>): (key: string, params?: Record<string, unknown>) => string {
  const base = makeTranslator({ ...table })
  return (key: string, params?: Record<string, unknown>): string => {
    if (params === undefined) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      narrowed[k] = typeof v === 'string' || typeof v === 'number' ? v : String(v)
    }
    return base(key, narrowed)
  }
}

interface InjectedSidebarControls {
  readonly onSelectWorkspacePath: (next: string | null) => void
  readonly hooks: {
    readonly renameRequests: { readonly getSnapshot: () => number }
    readonly archiveRequests: { readonly getSnapshot: () => number }
  }
}

function isSnapshotGetter(value: unknown): value is { readonly getSnapshot: () => number } {
  return typeof value === 'object' && value !== null && 'getSnapshot' in value && typeof value.getSnapshot === 'function'
}

function isSelectPath(value: unknown): value is (next: string | null) => void {
  return typeof value === 'function'
}

function readInjectedControls(raw: Record<string, unknown> | undefined): InjectedSidebarControls {
  assert.ok(raw !== undefined)
  const onSelectWorkspacePath = raw['onSelectWorkspacePath']
  assert.ok(isSelectPath(onSelectWorkspacePath))
  const hooks = raw['hooks']
  assert.ok(typeof hooks === 'object' && hooks !== null && 'renameRequests' in hooks && 'archiveRequests' in hooks)
  const renameRequests = hooks.renameRequests
  const archiveRequests = hooks.archiveRequests
  assert.ok(isSnapshotGetter(renameRequests) && isSnapshotGetter(archiveRequests))
  return {
    onSelectWorkspacePath,
    hooks: { renameRequests, archiveRequests },
  }
}

const tZh = wrapTranslator(zh)
const NOW = Date.now()

const SHORTCUTS_CATALOG: readonly ShortcutCatalogEntry[] = [
  { id: brandString<ShortcutCommandId>('session.new'), label: 'New', aliases: [], binding: { code: 'KeyN', modifiers: ['alt', 'meta'] }, issue: null, modified: false, conflicts: [], keys: ['⌥', '⌘', 'N'], aria: 'Alt+Meta+N' },
  { id: brandString<ShortcutCommandId>('session.fork'), label: 'Fork', aliases: [], binding: { code: 'KeyF', modifiers: ['shift', 'meta'] }, issue: null, modified: false, conflicts: [], keys: ['⇧', '⌘', 'F'], aria: 'Shift+Meta+F' },
  { id: brandString<ShortcutCommandId>('session.rename'), label: 'Rename', aliases: [], binding: { code: 'KeyG', modifiers: ['alt', 'meta'] }, issue: null, modified: false, conflicts: [], keys: ['⌥', '⌘', 'G'], aria: 'Alt+Meta+G' },
  { id: brandString<ShortcutCommandId>('session.archive'), label: 'Archive', aliases: [], binding: { code: 'KeyA', modifiers: ['alt', 'meta'] }, issue: null, modified: false, conflicts: [], keys: ['⌥', '⌘', 'A'], aria: 'Alt+Meta+A' },
]

type CrossAction =
  | 'selectWsA'
  | 'selectWsB'
  | 'selectAll'
  | 'deleteWsB'
  | 'restoreWsB'
  | 'openHub'
  | 'closeHub'
  | 'toggleDirty'
  | 'keyNew'
  | 'keyFork'
  | 'keyRename'
  | 'keyArchive'
  | 'archiveAndUndo'

test('M3 ③ 跨面板状态机：真实 LayoutController 下工作区增删、Hub 离页守卫与快捷键交错恒定守住三条不变量', async () => {
  const rtl = await loadRtl()
  const actionArb = fc.constantFrom<CrossAction>(
    'selectWsA',
    'selectWsB',
    'selectAll',
    'deleteWsB',
    'restoreWsB',
    'openHub',
    'closeHub',
    'toggleDirty',
    'keyNew',
    'keyFork',
    'keyRename',
    'keyArchive',
    'archiveAndUndo',
  )

  let realArchiveCount = 0
  let realCurrentArchiveCount = 0
  let realRestoreCount = 0
  const sA = SessionId('s-a')
  const sB = SessionId('s-b')
  const hubPanelId = brandString<MainPanelId>(RESEARCH_HUB_PANEL_ID)

  try {
    await fc.assert(
      fc.asyncProperty(fc.array(actionArb, { minLength: 8, maxLength: 20 }), async (actions) => {
        const wsA = { workspaceId: 'ws-a', title: 'SpaceA', path: '/ws/a', sessionIds: [sA] }
        const wsB = { workspaceId: 'ws-b', title: 'SpaceB', path: '/ws/b', sessionIds: [sB] }
        let hasWsB = true
        let hubDirty = false
        const started: Array<{ readonly cwd: string | undefined }> = []
        const archivedIds: string[] = []
        const landedCwds: string[] = []

        const bench = await createDshClientBench({
          mainPanels: [RESEARCH_HUB_PANEL_ID],
          initialPanelId: null,
          sessions: {
            phase: 'ready',
            ids: [sA, sB],
            byId: {
              [sA]: { id: sA, title: '研究A', blank: false, cwd: '/ws/a', retainedBy: { mainView: 1 } },
              [sB]: { id: sB, title: '研究B', blank: false, cwd: '/ws/b' },
            },
            projectionsBySession: {},
          },
          workspaces: {
            items: [wsA, wsB],
            archivedSessionIds: [],
            pinnedSessionIds: [],
            phase: 'ready',
            state: 'idle',
            error: null,
          },
          shortcuts: SHORTCUTS_CATALOG,
        })

        const hubNav = createHubNavControl(bench.layout, hubPanelId)
        hubNav.registerHubLeaveGuard(() => !hubDirty)

        const wiring = registerResearchSidebar(bench.ctx, {
          startResearch: (cwd) => { started.push({ cwd }) },
          openSession: () => {},
          openSessionFinal: () => {},
          backToChat: hubNav.backToChat,
          renameSession: async () => {},
          sendInstruction: async () => ({ ok: true }),
          chooseWorkspace: async () => {},
          t: tZh,
        })
        await Promise.resolve()

        const wsSlotEntry = bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0]
        const wsInjected = readInjectedControls(wsSlotEntry?.inject?.())
        assert.ok(bench.workspacesState !== null && bench.shortcuts !== null)
        const shortcuts = bench.shortcuts

        const wsStateObs = bench.workspacesState
        let cachedWsRaw: ReturnType<typeof wsStateObs.getSnapshot> | null = null
        let cachedWsSnap: WorkspaceSnapshot | null = null
        const getWorkspaceSnapshot = (): WorkspaceSnapshot => {
          const raw = wsStateObs.getSnapshot()
          if (raw === cachedWsRaw && cachedWsSnap !== null) return cachedWsSnap
          cachedWsRaw = raw
          const items: readonly WorkspaceView[] = raw.items.map(item => stubAs<WorkspaceView>({
            workspaceId: brandString<WorkspaceId>(item.workspaceId ?? ''),
            title: item.title ?? '',
            path: item.path,
            sessionIds: (item.sessionIds ?? []).map(id => SessionId(id)),
          }))
          cachedWsSnap = stubAs<WorkspaceSnapshot>({
            items,
            archivedSessionIds: (raw.archivedSessionIds ?? []).map(id => SessionId(id)),
            pinnedSessionIds: (raw.pinnedSessionIds ?? []).map(id => SessionId(id)),
            phase: raw.phase ?? 'ready',
            state: 'idle',
            error: null,
          })
          return cachedWsSnap
        }
        const subscribeWs = (listener: () => void) => wsStateObs.subscribe(listener)
        const useWorkspaces: ResearchSidebarBrowserProps['useWorkspaces'] = sel =>
          sel(useSyncExternalStore(subscribeWs, getWorkspaceSnapshot))
        const subscribeSelectedPath = (listener: () => void) => wiring.selectedWorkspacePath.subscribe(listener)
        const getSelectedPathSnapshot = () => wiring.selectedWorkspacePath.getSnapshot()
        const useSelectedWorkspacePath: NonNullable<ResearchSidebarBrowserProps['useSelectedWorkspacePath']> = sel =>
          sel(useSyncExternalStore(subscribeSelectedPath, getSelectedPathSnapshot))
        const subscribePanelInfo = (listener: () => void) => bench.panelInfo.subscribe(listener)
        const getPanelInfoSnapshot = () => bench.panelInfo.getSnapshot()
        const sessionsViewState = stubAs<SessionListState>({
          ids: [sA, sB],
          byId: {
            [sA]: stubAs<SessionSummary>({
              id: sA, title: '研究A', blank: false, updatedAt: NOW - 1000, cwd: '/ws/a', retainedBy: { mainView: 1 },
              projectionValues: { researchRun: { schemaVersion: 1, slug: 'a', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 1000 } },
            }),
            [sB]: stubAs<SessionSummary>({
              id: sB, title: '研究B', blank: false, updatedAt: NOW - 2000, cwd: '/ws/b',
              projectionValues: { researchRun: { schemaVersion: 1, slug: 'b', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: NOW - 2000 } },
            }),
          },
          projectionsBySession: {},
        })

        const browserView = rtl.render(createElement(ResearchSidebarBrowser, stubAs<ResearchSidebarBrowserProps>({
          wide: true,
          expandSidebar: () => {},
          useSessions: sel => sel(sessionsViewState),
          useWorkspaces,
          usePanelInfo: sel => sel(
            useSyncExternalStore(subscribePanelInfo, getPanelInfoSnapshot),
          ),
          useSelectedWorkspacePath,
          onSelectWorkspacePath: wsInjected.onSelectWorkspacePath,
          openSession: () => {},
          openSessionFinal: () => {},
          backToChat: hubNav.backToChat,
          pinSession: async () => {},
          unpinSession: async () => {},
          archiveSession: async (id) => {
            if (!archivedIds.includes(id)) archivedIds.push(id)
            wsStateObs.set({ ...wsStateObs.getSnapshot(), archivedSessionIds: [...archivedIds] })
          },
          unarchiveSession: async (id) => {
            const idx = archivedIds.indexOf(id)
            if (idx >= 0) archivedIds.splice(idx, 1)
            wsStateObs.set({ ...wsStateObs.getSnapshot(), archivedSessionIds: [...archivedIds] })
          },
          onArchivedCurrent: (cwd) => { landedCwds.push(cwd ?? '') },
          renameSession: async () => {},
          promoteSession: async () => {},
          chooseWorkspace: async () => {},
          t: tZh,
        })))

        try {
          for (const action of actions) {
            const hubActiveBefore = bench.layout.panelInfo.getSnapshot().activePanelId === RESEARCH_HUB_PANEL_ID
            const startedBefore = started.length
            const renameBefore = wsInjected.hooks.renameRequests.getSnapshot()
            const archiveBefore = wsInjected.hooks.archiveRequests.getSnapshot()

            if (action === 'selectWsA') {
              await rtl.act(async () => { wsInjected.onSelectWorkspacePath('/ws/a') })
            } else if (action === 'selectWsB') {
              if (hasWsB) await rtl.act(async () => { wsInjected.onSelectWorkspacePath('/ws/b') })
            } else if (action === 'selectAll') {
              await rtl.act(async () => { wsInjected.onSelectWorkspacePath(null) })
            } else if (action === 'deleteWsB') {
              hasWsB = false
              await rtl.act(async () => {
                wsStateObs.set({ ...wsStateObs.getSnapshot(), items: [wsA] })
              })
            } else if (action === 'restoreWsB') {
              hasWsB = true
              await rtl.act(async () => {
                wsStateObs.set({ ...wsStateObs.getSnapshot(), items: [wsA, wsB] })
              })
            } else if (action === 'openHub') {
              await rtl.act(async () => { hubNav.openHubTab('methods') })
            } else if (action === 'closeHub') {
              await rtl.act(async () => { hubNav.backToChat() })
              if (hubActiveBefore && hubDirty) {
                assert.equal(bench.layout.panelInfo.getSnapshot().activePanelId, RESEARCH_HUB_PANEL_ID, 'Hub 脏态下 backToChat 绝不得绕过离页守卫')
              }
            } else if (action === 'toggleDirty') {
              hubDirty = !hubDirty
            } else if (action === 'keyNew') {
              let consumed = false
              await rtl.act(async () => { consumed = shortcuts.fireKey('KeyN', ['alt', 'meta']) })
              assert.equal(consumed, true, 'session.new 快捷键必须由研究壳接管消费')
              if (hubActiveBefore && hubDirty) {
                assert.equal(started.length, startedBefore, 'Hub 脏态下 session.new 绝不得绕过离页守卫强开新研究')
                assert.equal(bench.layout.panelInfo.getSnapshot().activePanelId, RESEARCH_HUB_PANEL_ID)
              } else {
                assert.equal(started.length, startedBefore + 1, '允许离页时 session.new 必须启动新研究')
                assert.equal(bench.layout.panelInfo.getSnapshot().activePanelId, null)
                const selected = wiring.selectedWorkspacePath.getSnapshot()
                if (selected !== null) {
                  assert.equal(started.at(-1)?.cwd, selected, '启动新研究必须携带共享 selectedWorkspacePath')
                }
              }
            } else if (action === 'keyFork') {
              let consumed = false
              await rtl.act(async () => { consumed = shortcuts.fireKey('KeyF', ['shift', 'meta']) })
              if (hubActiveBefore && hubDirty) {
                assert.equal(consumed, true, 'Hub 脏态下 session.fork 必须被拦截消费')
                assert.equal(bench.layout.panelInfo.getSnapshot().activePanelId, RESEARCH_HUB_PANEL_ID)
              }
            } else if (action === 'keyRename') {
              let consumed = false
              await rtl.act(async () => { consumed = shortcuts.fireKey('KeyG', ['alt', 'meta']) })
              assert.equal(consumed, true)
              if (hubActiveBefore) {
                assert.equal(wsInjected.hooks.renameRequests.getSnapshot(), renameBefore, 'Hub 激活时 session.rename 绝不得弹窗重命名')
              }
            } else if (action === 'keyArchive') {
              let consumed = false
              await rtl.act(async () => { consumed = shortcuts.fireKey('KeyA', ['alt', 'meta']) })
              assert.equal(consumed, true)
              if (hubActiveBefore) {
                assert.equal(wsInjected.hooks.archiveRequests.getSnapshot(), archiveBefore, 'Hub 激活时 session.archive 绝不得后台归档')
              }
            } else if (action === 'archiveAndUndo') {
              if (!archivedIds.includes('s-a')) {
                const moreBtn = browserView.container.querySelector('[data-row-key="session:s-a"] button[aria-label="更多操作"]')
                if (moreBtn !== null) {
                  const landedBefore = landedCwds.length
                  await rtl.act(async () => { rtl.fireEvent.click(moreBtn) })
                  const archItem = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')]
                    .find(el => el.textContent?.includes('归档'))
                  assert.ok(archItem !== undefined, '会话行更多操作菜单必须提供「归档」动作')
                  await rtl.act(async () => {
                    rtl.fireEvent.click(archItem)
                    await Promise.resolve()
                    await Promise.resolve()
                  })
                  assert.ok(archivedIds.includes('s-a'), '真实点击侧栏归档菜单必须调用 archiveSession 并归档 s-a')
                  if (hubActiveBefore) {
                    assert.equal(landedCwds.length, landedBefore, 'Hub 激活时后台归档 s-a 绝不得把用户强拉离 Hub')
                  } else {
                    assert.equal(landedCwds.length, landedBefore + 1, '归档当前活跃会话 s-a 必须经产品路径触发 onArchivedCurrent')
                    assert.equal(landedCwds.at(-1), '/ws/a', '归档当前会话落点必须携带 s-a 所属工作区 /ws/a')
                    realCurrentArchiveCount += 1
                  }
                  realArchiveCount += 1
                }
              } else {
                const archToggle = browserView.container.querySelector('[data-row-key="overflow:archived-chats"]')
                if (archToggle !== null) {
                  let restoreBtn = browserView.container.querySelector('[data-testid="research-sidebar-restore-s-a"]')
                  if (restoreBtn === null) {
                    await rtl.act(async () => { rtl.fireEvent.click(archToggle) })
                    restoreBtn = browserView.container.querySelector('[data-testid="research-sidebar-restore-s-a"]')
                  }
                  if (restoreBtn !== null) {
                    await rtl.act(async () => {
                      rtl.fireEvent.click(restoreBtn)
                      await Promise.resolve()
                      await Promise.resolve()
                    })
                    assert.equal(archivedIds.includes('s-a'), false, '真实点击已归档抽屉还原按钮必须调用 unarchiveSession 恢复 s-a')
                    realRestoreCount += 1
                  }
                }
              }
            }

            // 全局跨面板不变量：工作区集合收缩（删除 /ws/b 退化为单工作区）时，selectedWorkspacePath 绝不卡死在已删路径
            const livePaths = wsStateObs.getSnapshot().items.map(item => item.path)
            const currentSelected = wiring.selectedWorkspacePath.getSnapshot()
            if (livePaths.length <= 1) {
              assert.equal(currentSelected, null, '单工作区态共享 selectedWorkspacePath 必须收敛为 null（BUG-614）')
            } else if (currentSelected !== null) {
              assert.ok(livePaths.includes(currentSelected), `selectedWorkspacePath (${currentSelected}) 绝不得指向已删除工作区`)
            }
          }
          assert.ok(landedCwds.every(c => c === '/ws/a'))
        } finally {
          browserView.unmount()
          await bench.dispose()
        }
      }),
      { numRuns: 24, seed: 20261211 },
    )
    assert.ok(realArchiveCount > 0, '随机状态机必须至少真实通过侧栏 DOM 完成一次归档（禁止空转）')
    assert.ok(realCurrentArchiveCount > 0, '随机状态机必须至少在非 Hub 态真实归档当前活跃会话并触发 onArchivedCurrent')
    assert.ok(realRestoreCount > 0, '随机状态机必须至少真实通过侧栏已归档抽屉完成一次还原（禁止空转）')
  } finally {
    rtl.cleanup()
  }
})

test('M3.2 跨面板共享态单一所有者（cross-panel-state）：工作区路径归一/收敛、归档集合与交付路径一致', () => {
  assert.equal(normalizeWorkspacePath('  C:\\work\\proj\\\\ '), 'C:/work/proj')
  assert.equal(normalizeWorkspacePath('   '), null)
  const items = [{ path: '/ws/a' }, { path: '/ws/b' }]
  assert.equal(resolveEffectiveWorkspacePath('/ws/b/', items, 'ready'), '/ws/b')
  assert.equal(resolveEffectiveWorkspacePath('/ws/deleted', items, 'ready'), null)
  assert.equal(resolveEffectiveWorkspacePath('/ws/a', [{ path: '/ws/a' }], 'ready'), null)
  assert.equal(resolveEffectiveWorkspacePath('/ws/b', [{ path: '/ws/a' }], 'pending'), '/ws/b')
  assert.deepEqual([...archivedSessionSetOf({ archivedSessionIds: ['s1', 's2'] })], ['s1', 's2'])
  assert.equal(archivedSessionSetOf(undefined).size, 0)
  assert.equal(deliveredPathOf({ deliveredPath: ' drt_x/final/v1.md ' }, 'fallback.md'), 'drt_x/final/v1.md')
  assert.equal(deliveredPathOf({ deliveredPath: '   ' }, 'drt_x/final/v2.md'), 'drt_x/final/v2.md')
  assert.equal(deliveredPathOf(null, '   '), null)
  assert.equal(isLayoutPanelActive(stubAs<ILayout>({
    panelInfo: {
      getSnapshot: () => ({ activePanelId: brandString<MainPanelId>('deep-research-hub') }),
      subscribe: () => () => {},
    },
  })), true)
  assert.equal(isLayoutPanelActive(stubAs<ILayout>({
    panelInfo: {
      getSnapshot: () => ({ activePanelId: null }),
      subscribe: () => () => {},
    },
  })), false)
})

test('reportClientSoftError：非 AbortError 记录诊断且永不抛错，AbortError 静默跳过', () => {
  const calls: unknown[][] = []
  const origDebug = console.debug
  console.debug = (...args: unknown[]) => { calls.push(args) }
  try {
    reportClientSoftError('coach-sessions.test', new Error('boom'))
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0], ['[deep-research-pack]', 'coach-sessions.test', 'boom'])

    const abortErr = new Error('cancelled')
    abortErr.name = 'AbortError'
    reportClientSoftError('header-pill.test', abortErr)
    assert.equal(calls.length, 1, 'AbortError 不应产生调试噪声')

    reportClientSoftError('triggers.test', 'plain-string')
    assert.equal(calls.length, 2)
    assert.deepEqual(calls[1], ['[deep-research-pack]', 'triggers.test', 'plain-string'])
  } finally {
    console.debug = origDebug
  }
})
