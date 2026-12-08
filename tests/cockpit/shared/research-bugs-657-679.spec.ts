// research-bugs-657-679.spec.ts — BUG-657…679 批修复的类级守卫（每例测试名带卡号，`--test-name-pattern` 可单卡重放）。
//
// 负例留证 2026-12-05：本批 23 张卡的红证配方（逐条把该处改回旧实现 → 对应用例如实红）——
// BUG-657 把 styles.ts `:has(> * > [data-slot=...])` 改回 `:has(> [data-slot=...])`；
// BUG-658 把 coach.tsx / MethodLibraryView.tsx 的 t 重新放回 session-binding / watchCoach effect 依赖；
// BUG-659 把 MethodLibraryView leaveStatusRef 改回无条件检查 `pendingOperationRef.current !== null`；
// BUG-660 把 sidebar archiveSession / requestArchive / executeSweepStaleOther 的离场守卫删掉；
// BUG-661 把 RunsView `isLiveLocation = run.location === 'active'` 限定删掉；
// BUG-662 把 library.module.css `.workbenchMain` 改回 `overflow: hidden` 且移除 `.coachHost` min-height；
// BUG-663 把 ResearchHubPanel 扫描前清目录与 `mainMountedSessionId !== targetSessionId` 恢复旧分支；
// BUG-664 把 startResearch 改回直接调 patched `uiWs.startSession(undefined)` 且移除重入守卫；
// BUG-665 删掉 DirectoryBrowseDialog crumbs 面包屑与加载失败 retry/unavailable 分支；
// BUG-666 把 DefaultsPanel `controlsDisabled` 恢复包含 `state.pending`；
// BUG-667 删掉 defaults.module.css `.rowFlex` `flex-wrap: wrap` 与 `.audienceGroup`；
// BUG-668 把 FinalToolbar onOpenSplitStatus / onOpenProcess 改回裸 `tab.tab.actions.openTab`；
// BUG-669 把 prefillActionOf `copyText === prefilledCopy` 放回 `current === ''` 之前并恢复 `EMPTY_DRAFT_HOOK = () => ''`；
// BUG-670 把非全屏 `FinalToc` 放回 `.body` 滚动容器内部；
// BUG-671 删掉 deck-html.ts `@media print` 里的 `:root` 浅底深字变量覆盖；
// BUG-672 把 ResearchStatusTab / ResearchHeaderPill 的 openFinal/openEvidence 传参改回单参 `observedSessionId`
// （或 ResearchFinalTab 读 `props.sessionId`）；
// BUG-673 删掉 HITL 全屏/窄屏避让与 `status-hitl-back-to-chat` 按钮；
// BUG-674 把 useStatusFeed / ResearchHeaderPill 改回仅判断 `versionFace.state === 'rerun-in-progress'`；
// BUG-675 把 addTrackedMilestone 恢复为不排除 `failedCallIds`；
// BUG-676 把 `workspace.add` 快捷键与 `SidebarWorkspaceBar.onAdd` 的 `canLeave` 门控删掉；
// BUG-677 把 selectWorkspacePath 改回双调 `guardLeave` + `onSelectWorkspacePath` 且删除外部删除重置通道；
// BUG-678 把 `!wide` 期间的 `actionNotice` / `onNotice` 恢复只写进未渲染的 `noticeBar`；
// BUG-679 把 research-commands.ts `localizedDefaultsCandidate` 恢复为直接 `baseFn.call` 后再 `.map`。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionSnapshot, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceId, WorkspaceSnapshot, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { MainPanelId, PanelInfo } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ShortcutCatalogEntry, ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { CommandUiContract } from '@deepseek-ai/dsh-client-ui-commands/client'
import type { PaneId, SidebarRightTabActions, SidebarRightTabInfo, SidebarRightTabNavigation, TabId } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { HostObservable, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { flushUi, loadRtl, makeTranslator } from '../client-dom-helpers.ts'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import type { ClientSessionRowSeam } from '../../../packages/deep-research-pack/src/client/contract/dsh-seam.ts'
import type { DirectoryBrowseFace } from '../../../packages/deep-research-pack/src/client/contract/directory-browse.ts'
import type { SessionStartTarget } from '../../../packages/deep-research-pack/src/client/contract/session-start-ownership.ts'
import type { SidebarRightResourceHost, SidebarRightTabRecordLike } from '../../../packages/deep-research-pack/src/client/contract/startup.ts'
import type { WorkspaceNavLike } from '../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts'
import type { DirectoryBrowseDialogProps } from '../../../packages/deep-research-pack/src/client/start-and-chrome/DirectoryBrowseDialog.tsx'
import type { ResearchCommandsDeps } from '../../../packages/deep-research-pack/src/client/start-and-chrome/research-commands.ts'
import type { ResearchSidebarBrowserProps } from '../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx'
import type { MethodCoachPanelProps } from '../../../packages/deep-research-pack/src/client/method-library/coach.tsx'
import type { MethodLibraryInjected, MethodLibraryViewProps } from '../../../packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx'
import type { ResearchHubPanelProps } from '../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx'
import type { ResearchFinalTabProps } from '../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx'
import type { FollowTarget, JournalFrame, ResearchStatusTabProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx'
import type { ResearchHeaderPillProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import type { BriefDocument } from '../../../packages/deep-research-pack/src/lib/run/brief-schema.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CLIENT = join(ROOT, 'packages', 'deep-research-pack', 'src', 'client')

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

function wrapTranslator(table: Record<string, string>): TranslateNS<'deepResearchPack'> {
  const base = makeTranslator(table)
  return (key: string, params?: Record<string, unknown>): string => {
    if (params === undefined) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      narrowed[k] = typeof v === 'string' || typeof v === 'number' ? v : String(v)
    }
    return base(key, narrowed)
  }
}

const tZh = wrapTranslator(zh)
const tEn = wrapTranslator(en)

function readClient(name: string): string {
  return readFileSync(join(CLIENT, name), 'utf8')
}

function makeSessionsHook(state: Partial<SessionListState>): ResearchHubPanelProps['useSessions'] {
  const full: SessionListState = { phase: 'ready', ids: [], byId: {}, projectionsBySession: {}, ...state }
  return <T>(selector: (s: SessionListState) => T): T => selector(full)
}

function makeWorkspacesHook(state: Partial<WorkspaceSnapshot>): ResearchSidebarBrowserProps['useWorkspaces'] {
  const full: WorkspaceSnapshot = {
    phase: 'ready',
    state: 'idle',
    error: null,
    items: [],
    pinnedSessionIds: [],
    archivedSessionIds: [],
    ...state,
  }
  return <T>(selector: (s: WorkspaceSnapshot) => T): T => selector(full)
}

function makePanelInfoHook(activePanelId: MainPanelId | null): ResearchSidebarBrowserProps['usePanelInfo'] {
  const info: PanelInfo = { activePanelId }
  return <T>(selector: (s: PanelInfo) => T): T => selector(info)
}

function makeTabInfo(opts: {
  readonly address?: string
  readonly visible?: boolean
  readonly fullscreen?: boolean
  readonly openTab?: SidebarRightTabActions['openTab']
}): SidebarRightTabInfo {
  return stubAs<SidebarRightTabInfo>({
    sidebar: { expanded: true, fullscreen: opts.fullscreen ?? false },
    panel: { id: brandString<PaneId>('p1'), isFloating: false },
    tab: stubAs<SidebarRightTabInfo['tab']>({
      id: brandString<TabId>('tab-1'),
      kind: 'research-final',
      contentId: opts.address ?? '',
      title: 'Final',
      visible: opts.visible ?? true,
      navigation: stubAs<SidebarRightTabNavigation>({
        address: opts.address ?? '',
        revision: 1,
      }),
      actions: stubAs<SidebarRightTabActions>({
        openTab: opts.openTab ?? (() => {}),
        openResource: () => {},
        bindCommands: () => () => {},
        close: () => {},
      }),
    }),
  })
}

function makeFollowHistory(events: readonly unknown[]): (target: FollowTarget, signal: AbortSignal) => AsyncGenerator<JournalFrame> {
  return async function* () {
    yield { kind: 'history', events }
  }
}

interface SidebarWorkspacesSlotInjected {
  readonly archiveSession: (sessionId: SessionId, options?: { readonly stopActivity?: boolean }) => Promise<void>
  readonly onSelectWorkspacePath: (next: string | null) => void
  readonly onReconcileWorkspacePath: (next: string | null) => void
  readonly guardLeave: () => boolean
  readonly hooks: {
    readonly selectedWorkspacePath: HostObservable<string | null>
  }
}

function isSidebarWorkspacesInjected(value: unknown): value is SidebarWorkspacesSlotInjected {
  return typeof value === 'object' && value !== null
    && 'archiveSession' in value && typeof value.archiveSession === 'function'
    && 'hooks' in value && typeof value.hooks === 'object' && value.hooks !== null
}

// ── 簇 0：P0 主入口递归崩溃（BUG-664） ─────────────────────────────────────────────────

test('BUG-664 startResearch × installSessionNewOwnership：undefined 工作区零无限递归且保留 prompt', async () => {
  const { installSessionNewOwnership, startSessionUnwrapped } = await import(
    '../../../packages/deep-research-pack/src/client/contract/session-start-ownership.ts',
  )
  const originalCalls: Array<[string | undefined, unknown]> = []
  let startResearchCalls = 0
  const startSessionMock: SessionStartTarget['startSession'] = function (workspaceId?: string, options?: unknown): void {
    originalCalls.push([workspaceId, options])
  }
  const uiWs: SessionStartTarget = { startSession: startSessionMock }
  const runStartResearch = (prompt: string | undefined): void => {
    startResearchCalls += 1
    assert.ok(startResearchCalls <= 5, '不允许触发无限递归')
    startSessionUnwrapped(uiWs, undefined, prompt === undefined ? { agentPreset: 'lead' } : { agentPreset: 'lead', prompt })
  }
  const dispose = installSessionNewOwnership(uiWs, () => {
    runStartResearch(undefined)
  })
  try {
    // 1) 原生 session.new 裸调 startSession(undefined) -> 经研究侧最终落回原始 startSession(undefined, { agentPreset: 'lead' })
    uiWs.startSession()
    assert.equal(startResearchCalls, 1)
    assert.deepEqual(originalCalls, [[undefined, { agentPreset: 'lead' }]])

    // 2) 直接 startResearch('调研题') 且工作区解析为 undefined -> 不得递归回 onBareStart 丢掉 prompt
    runStartResearch('调研题')
    assert.equal(startResearchCalls, 2)
    assert.deepEqual(originalCalls.at(-1), [undefined, { agentPreset: 'lead', prompt: '调研题' }])

    // 3) 防御重入：即使外部闭包误调 patched uiWs.startSession(undefined)，也不得死循环
    let reentered = 0
    const startSessionMock2: SessionStartTarget['startSession'] = function (workspaceId?: string, options?: unknown): void {
      originalCalls.push([workspaceId, options])
    }
    const uiWs2: SessionStartTarget = { startSession: startSessionMock2 }
    const dispose2 = installSessionNewOwnership(uiWs2, () => {
      reentered += 1
      assert.ok(reentered <= 2, '重入守卫必须拦截二次回环')
      uiWs2.startSession(undefined, { agentPreset: 'lead' })
    })
    uiWs2.startSession()
    assert.equal(reentered, 1)
    dispose2()
  } finally {
    dispose()
  }

  // apply.ts 真实装配检查：startResearch 必须使用 startSessionUnwrapped
  const indexSrc = readClient('apply.ts')
  assert.match(indexSrc, /startSessionUnwrapped\(uiWs,\s*(?:pickStartWorkspaceId\(|targetWorkspaceId)/, 'apply.ts startResearch 必须走 startSessionUnwrapped')
})

test('installSessionNewOwnership：非 LIFO 卸载后不得再拦截后续原生 startSession(undefined)', async () => {
  const { installSessionNewOwnership } = await import(
    '../../../packages/deep-research-pack/src/client/contract/session-start-ownership.ts',
  )
  const originalCalls: Array<[string | undefined, unknown]> = []
  let bareStarts = 0
  const uiWs: SessionStartTarget = {
    startSession(workspaceId?: string, options?: unknown): void {
      originalCalls.push([workspaceId, options])
    },
  }
  const disposeOurs = installSessionNewOwnership(uiWs, () => { bareStarts += 1 })
  // 第二个插件 B 在其后继续包装 startSession
  const prevStart = uiWs.startSession.bind(uiWs)
  const pluginBCalls: Array<[string | undefined, unknown]> = []
  uiWs.startSession = function pluginBStart(workspaceId?: string, options?: unknown): void {
    pluginBCalls.push([workspaceId, options])
    prevStart(workspaceId, options)
  }
  // 非 LIFO：先卸载本包，pluginB 仍在链顶
  disposeOurs()
  uiWs.startSession(undefined, { source: 'plugin-b' })
  assert.equal(bareStarts, 0, '卸载本包后即使处于非 LIFO 包装链也不得再调用已销毁的 onBareStart')
  assert.deepEqual(pluginBCalls, [[undefined, { source: 'plugin-b' }]])
  assert.deepEqual(originalCalls, [[undefined, { source: 'plugin-b' }]])
})

// ── 簇 1：首屏、目录浏览与默认设置（657 / 665 / 666 / 667） ─────────────────────────────

test('BUG-657 styles.ts：Hero 控件行补丁精确命中 .heroWorkspaceRow（> * > [data-slot]）并保留桌面右对齐', () => {
  const styles = readClient('contract/styles.ts')
  assert.match(
    styles,
    /:has\(> \* > \[data-slot="\$\{RESEARCH_HERO_OPTIONS_SLOT\}"\]\)\{[^}]*flex-wrap:wrap/,
    '必须命中 .heroWorkspaceRow（slot 的祖父级），否则窄视口不换行',
  )
  assert.match(
    styles,
    /:has\(> \[data-slot="\$\{RESEARCH_HERO_OPTIONS_SLOT\}"\]\)\{[^}]*flex:0 1 auto/,
    '必须放开 .heroOptions 的 flex: none',
  )
  assert.doesNotMatch(
    styles,
    /:has\(> \[data-slot="\$\{RESEARCH_HERO_OPTIONS_SLOT\}"\]\)\{[^}]*margin-left:\s*0/,
    '不得无条件覆盖 .heroOptions margin-left: auto（否则破坏桌面右对齐）',
  )
})

test('BUG-665 DirectoryBrowseDialog：渲染 crumbs 面包屑脱离 $HOME，首载失败展示不可用与重试钮', async () => {
  const { createDirectoryBrowseStore } = await import(
    '../../../packages/deep-research-pack/src/client/contract/directory-browse.ts',
  )
  const { DirectoryBrowseDialog } = await import(
    '../../../packages/deep-research-pack/src/client/start-and-chrome/DirectoryBrowseDialog.tsx',
  )
  const rtl = await loadRtl()
  const store = createDirectoryBrowseStore()
  const calls: Array<string | undefined> = []
  let failNext = true
  const face: DirectoryBrowseFace = {
    async listDirectory(path?: string) {
      calls.push(path)
      if (failNext) throw new Error('network down')
      if (path === undefined || path === '/Users/dev') {
        return {
          path: '/Users/dev',
          home: '/Users/dev',
          crumbs: [
            { name: '/', path: '/', hidden: false },
            { name: 'Users', path: '/Users', hidden: false },
            { name: 'dev', path: '/Users/dev', hidden: false },
          ],
          entries: [{ name: 'projects', path: '/Users/dev/projects', hidden: false }],
          truncated: false,
        }
      }
      if (path === '/') {
        return {
          path: '/',
          home: '/Users/dev',
          crumbs: [{ name: '/', path: '/', hidden: false }],
          entries: [
            { name: 'Users', path: '/Users', hidden: false },
            { name: 'data', path: '/data', hidden: false },
          ],
          truncated: false,
        }
      }
      return {
        path: '/data',
        home: '/Users/dev',
        crumbs: [
          { name: '/', path: '/', hidden: false },
          { name: 'data', path: '/data', hidden: false },
        ],
        entries: [{ name: 'research', path: '/data/research', hidden: false }],
        truncated: false,
      }
    },
  }

  try {
    rtl.render(createElement(DirectoryBrowseDialog, stubAs<DirectoryBrowseDialogProps>({ store, face, t: tZh })))
    await rtl.act(async () => {
      void store.open()
    })
    await flushUi(rtl.act, 4)

    // 1) 首载失败：不得再显示「正在读取…」，必须有重试钮且点重试可恢复
    const dlg = document.body.querySelector('[data-testid="directory-browse-dialog"]')
    assert.ok(dlg !== null)
    assert.doesNotMatch(dlg.textContent ?? '', /正在读取…/, '首载失败后顶部路径栏不得继续卡在「正在读取…」')
    const retryBtn = document.body.querySelector('[data-testid="directory-browse-retry"]')
    assert.ok(retryBtn !== null, '首载失败必须提供重试按钮')

    failNext = false
    await rtl.act(async () => {
      rtl.fireEvent.click(retryBtn)
    })
    await flushUi(rtl.act, 4)

    // 2) 面包屑导航到 / 并进入 $HOME 之外的 /data
    const crumbs = [...document.body.querySelectorAll('[data-testid="directory-browse-crumb"]')]
    assert.ok(crumbs.length >= 3, '必须渲染 crumbs 面包屑按钮')
    const rootCrumb = crumbs.find(el => el.textContent === '/')
    assert.ok(rootCrumb !== undefined, '面包屑必须包含根目录 /')
    await rtl.act(async () => {
      rtl.fireEvent.click(rootCrumb)
    })
    await flushUi(rtl.act, 4)

    const dataRow = [...document.body.querySelectorAll('button')].find(b => b.textContent === 'data')
    assert.ok(dataRow !== undefined, '进入 / 后必须能看到 $HOME 之外的 data 目录')
    await rtl.act(async () => {
      rtl.fireEvent.click(dataRow)
    })
    await flushUi(rtl.act, 4)
    assert.equal(calls.at(-1), '/data', '必须能离开 $HOME 导航到 /data')
  } finally {
    store.cancel()
    rtl.cleanup()
  }
})

test('BUG-666 DefaultsPanel：目标读者 onBlur 写盘期间不禁用兄弟控件，连续点击信源 Pill 与清除按钮不吞事件', async () => {
  const { DefaultsPanel } = await import(
    '../../../packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx',
  )
  const { createDefaultsStore } = await import(
    '../../../packages/deep-research-pack/src/client/defaults/store.ts',
  )
  const rtl = await loadRtl()
  const commands: string[] = []
  let audienceState = ''
  let familiesState: string[] = []
  const pendingResolvers: Array<() => void> = []
  const store = createDefaultsStore({
    readText: async () => JSON.stringify({
      schema: 1,
      revision: commands.length + 1,
      ...(audienceState !== '' ? { output: { audience: audienceState } } : {}),
      ...(familiesState.length > 0 ? { source: { families: familiesState } } : {}),
    }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [],
    execute: (_sid, line) => new Promise((resolve) => {
      commands.push(line)
      if (line.includes('"audience":"高管"')) audienceState = '高管'
      if (line.includes('"academic"')) familiesState = ['academic']
      pendingResolvers.push(() => {
        resolve({ ok: true, value: { result: { kind: 'success', text: `ok revision=${commands.length + 1}` } } })
      })
    }),
  })
  try {
    const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: SessionId('s-666'), store, t: tZh }))
    await rtl.waitFor(() => {
      const btn = container.querySelector('[data-testid="defaults-depth"]')
      if (!(btn instanceof HTMLButtonElement) || btn.disabled) throw new Error('wait ready')
    })

    const input = container.querySelector('[data-testid="defaults-audience"]')
    const academicPill = container.querySelector('[data-testid="defaults-source-academic"]')
    assert.ok(input instanceof HTMLInputElement && academicPill instanceof HTMLButtonElement)

    // 1) 输入受众并触发 blur（进入 pending），在 execute 尚未 resolve 时检查兄弟控件保持可点
    rtl.fireEvent.focus(input)
    rtl.fireEvent.change(input, { target: { value: '高管' } })
    rtl.fireEvent.blur(input)
    await flushUi(rtl.act, 2)
    assert.equal(commands.length, 1, 'blur 必须发起受众写盘')
    assert.equal(academicPill.disabled, false, 'pending 期间不得禁用兄弟控件吞掉点击')

    // 2) 直接点击信源 Pill，入串行队列；依次放行两次写操作后两者均成功落盘
    rtl.fireEvent.click(academicPill)
    while (pendingResolvers.length > 0) {
      await rtl.act(async () => {
        pendingResolvers.shift()?.()
      })
      await flushUi(rtl.act, 3)
    }
    assert.equal(commands.length, 2, '受众与信源点击必须全部入队生效')
    assert.match(commands[0] ?? '', /"audience":"高管"/)
    assert.match(commands[1] ?? '', /"families":\["academic"\]/)
  } finally {
    rtl.cleanup()
  }
})

test('BUG-667 defaults.module.css：.rowFlex 允许换行且 .audienceGroup 包裹标签与输入框防压扁', () => {
  const cssText = readClient('defaults/defaults.module.css')
  const rowFlexBlock = /\.rowFlex\s*\{([\s\S]*?)\}/.exec(cssText)
  assert.ok(rowFlexBlock !== null, '缺少 .rowFlex')
  assert.match(rowFlexBlock[1] ?? '', /flex-wrap:\s*wrap/, '.rowFlex 必须允许换行')
  const groupBlock = /\.audienceGroup\s*\{([\s\S]*?)\}/.exec(cssText)
  assert.ok(groupBlock !== null, '缺少 .audienceGroup')
  const panelTsx = readClient('defaults/DefaultsPanel.tsx')
  assert.match(panelTsx, /className=\{css\.audienceGroup\}/, 'DefaultsPanel 必须用 audienceGroup 成组包裹读者标签与输入框')
})

// ── 簇 2：Hub 离场守卫漏口、折叠提示与 `/` 搜索（660 / 676 / 677 / 678 / 679） ───────────

test('BUG-660 侧栏归档与整理：Hub 方法库脏草稿/保存期间必须过离场守卫，拒绝时不调用 archiveSession 且不弹假成功 Toast', async () => {
  const { createDshClientBench } = await import('../dsh-client-bench-helpers.ts')
  const { registerResearchSidebar } = await import('../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts')
  const { ResearchSidebarBrowser } = await import('../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx')
  const { RESEARCH_SIDEBAR_WORKSPACES_SLOT } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')

  let allowLeave = false
  const archived: string[] = []
  const staleBenchRow: ClientSessionRowSeam & { readonly updatedAt?: number } = {
    id: SessionId('s-stale'),
    cwd: '/ws/a',
    title: 'Old Chat',
    updatedAt: 1,
    retainedBy: {},
  }
  const bench = await createDshClientBench({
    mainPanels: ['deep-research-hub'],
    initialPanelId: 'deep-research-hub',
    sessions: {
      phase: 'ready',
      ids: [SessionId('s-main'), SessionId('s-stale')],
      byId: {
        [SessionId('s-main')]: { id: SessionId('s-main'), cwd: '/ws/a', title: 'Main Run', retainedBy: { mainView: 1 } },
        [SessionId('s-stale')]: staleBenchRow,
      },
      projectionsBySession: {},
    },
    workspaces: { phase: 'ready', items: [{ workspaceId: 'wa', title: 'A', path: '/ws/a', sessionIds: ['s-main', 's-stale'] }] },
    uiWorkspace: {
      archiveSession: async (sid: SessionId): Promise<void> => { archived.push(sid) },
    },
  })

  try {
    registerResearchSidebar(bench.ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      canLeaveActivePanel: () => allowLeave,
      t: tZh,
    })
    await Promise.resolve()
    const wsInjected = bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0]?.inject?.()
    assert.ok(isSidebarWorkspacesInjected(wsInjected))

    // 1) 注入层直接防御：守卫拒绝时不得穿透到 uiWorkspace.archiveSession
    await assert.rejects(
      () => wsInjected.archiveSession(SessionId('s-main')),
      /保存|Method|blocked/i,
      '守卫拒绝时注入层 archiveSession 不得落盘或静默放行（否则会假成功弹已归档 Toast）',
    )
    assert.deepEqual(archived, [])

    // 2) UI 组件层：行菜单归档在 guardLeave()=false 时直接取消，既不调用 archiveSession 也不弹「已归档」Toast
    const rtl = await loadRtl()
    const sessionsSnap: Partial<SessionListState> = {
      phase: 'ready',
      ids: [SessionId('s-main')],
      byId: {
        [SessionId('s-main')]: stubAs<SessionSummary>({
          id: SessionId('s-main'),
          cwd: '/ws/a',
          title: 'Main Run',
          blank: false,
          updatedAt: Date.now(),
          projectionValues: {
            researchRun: { schemaVersion: 1, slug: 'main-run', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: Date.now() },
          },
        }),
      },
      projectionsBySession: {},
    }
    const wsSnap: Partial<WorkspaceSnapshot> = {
      phase: 'ready',
      items: [stubAs<WorkspaceView>({ workspaceId: brandString<WorkspaceId>('wa'), title: 'A', path: '/ws/a', sessionIds: [SessionId('s-main')] })],
      pinnedSessionIds: [],
      archivedSessionIds: [],
    }
    try {
      const { container } = rtl.render(createElement(ResearchSidebarBrowser, stubAs<ResearchSidebarBrowserProps>({
        wide: true,
        expandSidebar: () => {},
        useSessions: makeSessionsHook(sessionsSnap),
        useWorkspaces: makeWorkspacesHook(wsSnap),
        usePanelInfo: makePanelInfoHook(brandString<MainPanelId>('deep-research-hub')),
        openSession: () => {},
        openSessionFinal: () => {},
        backToChat: () => true,
        pinSession: async () => {},
        unpinSession: async () => {},
        archiveSession: wsInjected.archiveSession,
        renameSession: async () => {},
        promoteSession: async () => {},
        chooseWorkspace: async () => {},
        guardLeave: () => allowLeave,
        t: tZh,
      })))
      const moreBtn = container.querySelector('[aria-label="更多操作"]')
      assert.ok(moreBtn !== null)
      rtl.fireEvent.click(moreBtn)
      await flushUi(rtl.act, 2)
      const archiveItem = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => (el.textContent ?? '').includes('归档'))
      assert.ok(archiveItem !== undefined)
      await rtl.act(async () => {
        rtl.fireEvent.click(archiveItem)
      })
      await flushUi(rtl.act, 2)
      assert.deepEqual(archived, [], 'guardLeave()=false 时行菜单归档必须中止')
      assert.equal(document.body.querySelector('[role="alert"]'), null, '取消归档不得弹假成功 Toast 或假报错')

      // 放行后正常归档
      allowLeave = true
      rtl.fireEvent.click(moreBtn)
      await flushUi(rtl.act, 2)
      const archiveItem2 = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => (el.textContent ?? '').includes('归档'))
      assert.ok(archiveItem2 !== undefined)
      await rtl.act(async () => {
        rtl.fireEvent.click(archiveItem2)
      })
      await flushUi(rtl.act, 2)
      assert.deepEqual(archived, ['s-main'])
    } finally {
      rtl.cleanup()
    }
  } finally {
    await bench.dispose()
  }
})

test('BUG-676 workspace.add 快捷键与侧栏「添加研究目录…」受 Hub 离场守卫约束', async () => {
  const { createDshClientBench } = await import('../dsh-client-bench-helpers.ts')
  const { registerResearchSidebar } = await import('../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts')
  const { ResearchSidebarBrowser } = await import('../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx')

  let allowLeave = false
  let chooseCalls = 0
  const bench = await createDshClientBench({
    mainPanels: ['deep-research-hub'],
    initialPanelId: 'deep-research-hub',
    sessions: {
      phase: 'ready',
      ids: [SessionId('s-main')],
      byId: { [SessionId('s-main')]: { id: SessionId('s-main'), cwd: '/ws/a', retainedBy: { mainView: 1 } } },
      projectionsBySession: {},
    },
    workspaces: { phase: 'ready', items: [{ workspaceId: 'wa', title: 'A', path: '/ws/a', sessionIds: [] }] },
    shortcuts: [
      stubAs<ShortcutCatalogEntry>({
        id: brandString<ShortcutCommandId>('workspace.add'),
        binding: { code: 'KeyO', modifiers: ['alt', 'meta'] },
        issue: null,
        conflicts: [],
        keys: ['⌥', '⌘', 'O'],
        aria: 'Alt+Meta+O',
      }),
    ],
  })
  try {
    registerResearchSidebar(bench.ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => { chooseCalls += 1 },
      canLeaveActivePanel: () => allowLeave,
      t: tZh,
    })
    await Promise.resolve()

    assert.equal(bench.shortcuts?.fireKey('KeyO', ['alt', 'meta']), true)
    assert.equal(chooseCalls, 0, 'Hub 守卫拒绝时 workspace.add 快捷键不得调 chooseWorkspace')

    allowLeave = true
    assert.equal(bench.shortcuts?.fireKey('KeyO', ['alt', 'meta']), true)
    assert.equal(chooseCalls, 1, 'Hub 守卫放行后 workspace.add 快捷键必须调 chooseWorkspace')
  } finally {
    await bench.dispose()
  }

  // UI SidebarWorkspaceBar.onAdd
  const rtl = await loadRtl()
  allowLeave = false
  chooseCalls = 0
  const wsSnap: Partial<WorkspaceSnapshot> = {
    phase: 'ready',
    items: [
      stubAs<WorkspaceView>({ workspaceId: brandString<WorkspaceId>('wa'), title: 'A', path: '/ws/a', sessionIds: [] }),
      stubAs<WorkspaceView>({ workspaceId: brandString<WorkspaceId>('wb'), title: 'B', path: '/ws/b', sessionIds: [] }),
    ],
    pinnedSessionIds: [],
    archivedSessionIds: [],
  }
  try {
    const { container } = rtl.render(createElement(ResearchSidebarBrowser, stubAs<ResearchSidebarBrowserProps>({
      wide: true,
      expandSidebar: () => {},
      useSessions: makeSessionsHook({}),
      useWorkspaces: makeWorkspacesHook(wsSnap),
      usePanelInfo: makePanelInfoHook(brandString<MainPanelId>('deep-research-hub')),
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      pinSession: async () => {},
      unpinSession: async () => {},
      archiveSession: async () => {},
      renameSession: async () => {},
      promoteSession: async () => {},
      chooseWorkspace: async () => { chooseCalls += 1 },
      guardLeave: () => allowLeave,
      t: tZh,
    })))
    const picker = container.querySelector('[data-testid="research-sidebar-ws-picker"]')
    assert.ok(picker !== null)
    rtl.fireEvent.click(picker)
    await flushUi(rtl.act, 2)
    const addItem = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => (el.textContent ?? '').includes('添加研究目录'))
    assert.ok(addItem !== undefined)
    rtl.fireEvent.click(addItem)
    await flushUi(rtl.act, 2)
    assert.equal(chooseCalls, 0, 'guardLeave()=false 时点击「添加研究目录…」不得调 chooseWorkspace')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-677 多工作区切换只询问一次离场守卫，且外部删工作区不弹确认并同步清零', async () => {
  const { createDshClientBench } = await import('../dsh-client-bench-helpers.ts')
  const { registerResearchSidebar } = await import('../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts')
  const { ResearchSidebarBrowser } = await import('../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx')
  const { RESEARCH_SIDEBAR_WORKSPACES_SLOT } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')

  let guardCalls = 0
  let allowLeave = true
  const bench = await createDshClientBench({
    mainPanels: ['deep-research-hub'],
    initialPanelId: 'deep-research-hub',
    sessions: {
      phase: 'ready',
      ids: [SessionId('s-main')],
      byId: { [SessionId('s-main')]: { id: SessionId('s-main'), cwd: '/ws/a', retainedBy: { mainView: 1 } } },
      projectionsBySession: {},
    },
    workspaces: {
      phase: 'ready',
      items: [
        { workspaceId: 'wa', title: 'A', path: '/ws/a', sessionIds: [] },
        { workspaceId: 'wb', title: 'B', path: '/ws/b', sessionIds: [] },
      ],
    },
  })
  const rtl = await loadRtl()
  try {
    registerResearchSidebar(bench.ctx, {
      startResearch: () => {},
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      renameSession: async () => {},
      sendInstruction: async () => ({ ok: true }),
      chooseWorkspace: async () => {},
      canLeaveActivePanel: () => { guardCalls += 1; return allowLeave },
      t: tZh,
    })
    await Promise.resolve()
    const wsInjected = bench.slots.entriesOfSlot(RESEARCH_SIDEBAR_WORKSPACES_SLOT)[0]?.inject?.()
    assert.ok(isSidebarWorkspacesInjected(wsInjected))

    const useSelected: NonNullable<ResearchSidebarBrowserProps['useSelectedWorkspacePath']> =
      <T>(sel: (path: string | null) => T): T => sel(wsInjected.hooks.selectedWorkspacePath.getSnapshot())
    let wsItems: WorkspaceView[] = [
      stubAs<WorkspaceView>({ workspaceId: brandString<WorkspaceId>('wa'), title: 'A', path: '/ws/a', sessionIds: [] }),
      stubAs<WorkspaceView>({ workspaceId: brandString<WorkspaceId>('wb'), title: 'B', path: '/ws/b', sessionIds: [] }),
    ]
    const makeProps = (): ResearchSidebarBrowserProps => stubAs<ResearchSidebarBrowserProps>({
      wide: true,
      expandSidebar: () => {},
      useSessions: makeSessionsHook({}),
      useWorkspaces: makeWorkspacesHook({ items: wsItems }),
      usePanelInfo: makePanelInfoHook(brandString<MainPanelId>('deep-research-hub')),
      openSession: () => {},
      openSessionFinal: () => {},
      backToChat: () => true,
      pinSession: async () => {},
      unpinSession: async () => {},
      archiveSession: async () => {},
      renameSession: async () => {},
      promoteSession: async () => {},
      chooseWorkspace: async () => {},
      useSelectedWorkspacePath: useSelected,
      onSelectWorkspacePath: wsInjected.onSelectWorkspacePath,
      onReconcileWorkspacePath: wsInjected.onReconcileWorkspacePath,
      guardLeave: wsInjected.guardLeave,
      t: tZh,
    })

    const view = rtl.render(createElement(ResearchSidebarBrowser, makeProps()))
    const picker = view.container.querySelector('[data-testid="research-sidebar-ws-picker"]')
    assert.ok(picker !== null)
    rtl.fireEvent.click(picker)
    await flushUi(rtl.act, 2)
    const itemB = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => el.textContent === 'B')
    assert.ok(itemB !== undefined)
    rtl.fireEvent.click(itemB)
    await flushUi(rtl.act, 2)

    assert.equal(guardCalls, 1, '点选切换工作区只能调用一次离场守卫（不得双弹 window.confirm）')
    assert.equal(wsInjected.hooks.selectedWorkspacePath.getSnapshot(), '/ws/b')

    // 外部删除工作区 /ws/b 时，即使守卫当前会拦截（allowLeave=false），也不得自发触发守卫且必须清零死路径
    guardCalls = 0
    allowLeave = false
    wsItems = [stubAs<WorkspaceView>({ workspaceId: brandString<WorkspaceId>('wa'), title: 'A', path: '/ws/a', sessionIds: [] })]
    view.rerender(createElement(ResearchSidebarBrowser, makeProps()))
    await flushUi(rtl.act, 3)

    assert.equal(guardCalls, 0, '外部删除工作区和解效应绝不得自发弹离场确认')
    assert.equal(wsInjected.hooks.selectedWorkspacePath.getSnapshot(), null, '外部删除后选中路径必须清零为 null')
  } finally {
    rtl.cleanup()
    await bench.dispose()
  }
})

test('BUG-678 折叠侧栏（!wide）即时通过 Toast 展示提示与错误，展开后不回放陈旧 noticeBar', async () => {
  const { ResearchSidebarBrowser } = await import('../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx')
  const rtl = await loadRtl()
  let currentNotice: { seq: number; message: string } | null = null
  const makeProps = (wide: boolean): ResearchSidebarBrowserProps => stubAs<ResearchSidebarBrowserProps>({
    wide,
    expandSidebar: () => {},
    useSessions: makeSessionsHook({}),
    useWorkspaces: makeWorkspacesHook({
      items: [stubAs<WorkspaceView>({ workspaceId: brandString<WorkspaceId>('wa'), title: 'A', path: '/ws/a', sessionIds: [] })],
    }),
    usePanelInfo: makePanelInfoHook(brandString<MainPanelId>('deep-research-hub')),
    openSession: () => {},
    openSessionFinal: () => {},
    backToChat: () => true,
    pinSession: async () => {},
    unpinSession: async () => {},
    archiveSession: async () => {},
    renameSession: async () => {},
    promoteSession: async () => {},
    chooseWorkspace: async () => {},
    useActionNotices: <T>(sel: (note: { readonly seq: number; readonly message: string } | null) => T): T => sel(currentNotice),
    t: tZh,
  })
  try {
    const view = rtl.render(createElement(ResearchSidebarBrowser, makeProps(false)))
    currentNotice = { seq: 1, message: '当前处于全屏工作台，请先返回对话再使用该快捷键' }
    view.rerender(createElement(ResearchSidebarBrowser, makeProps(false)))
    await flushUi(rtl.act, 3)

    const alertEl = document.body.querySelector('[role="alert"]')
    assert.ok(alertEl !== null && (alertEl.textContent ?? '').includes('请先返回对话'), '!wide 折叠态下发出提示必须立即可见（Toast role=alert）')

    // 展开侧栏后，不得把刚才已在 !wide 消费的提示重新插进 noticeBar
    view.rerender(createElement(ResearchSidebarBrowser, makeProps(true)))
    await flushUi(rtl.act, 2)
    assert.equal(view.container.querySelector('[data-testid="research-sidebar-notice-dismiss"]'), null, '展开侧栏不得回放折叠期陈旧 noticeBar')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-679 /research-defaults：非空查询按本地化显示标题（/研究、/默认、/project）与内部名均可检索命中', async () => {
  const { registerResearchCommands } = await import('../../../packages/deep-research-pack/src/client/start-and-chrome/research-commands.ts')
  const { rankByName } = await import('@deepseek-ai/dsh-client-ui-primitives')

  const cases: ReadonlyArray<readonly [TranslateNS<'deepResearchPack'>, string, readonly string[]]> = [
    [tZh, '研究默认值', ['研究', '默认', 'research-defaults']],
    [tEn, 'Project defaults', ['project', 'defaults', 'research-defaults']],
  ]
  for (const [localeT, expectedLabel, queries] of cases) {
    const disposers: Array<() => void> = []
    const catalog = [
      { name: 'compact', description: 'Compact history' },
      { name: 'research-defaults', description: 'Manage project defaults' },
    ]
    interface CommandCandidateRow {
      readonly name: string
      readonly label?: string
      readonly description?: string
      readonly section?: string
    }
    interface CommandUiStub extends CommandUiContract {
      candidates: (
        session: unknown,
        req: { readonly query?: string; readonly position?: string; readonly signal?: AbortSignal } | undefined,
      ) => Promise<readonly CommandCandidateRow[]>
    }
    const commandUi = stubAs<CommandUiStub>({
      decorate: () => () => {},
      register: () => () => {},
      async candidates(_session, req) {
        if (req?.query === '') {
          return catalog.map(c => ({ ...c, section: 'Commands' }))
        }
        return rankByName(catalog, req?.query ?? '')
      },
    })
    const fakeCtx: object = {
      inject: (_names: readonly string[], cb: (scoped: object) => void) => {
        cb({
          commandUi,
          effect: (fn: () => (() => void) | undefined) => {
            const d = fn()
            if (typeof d === 'function') disposers.push(d)
          },
        })
      },
    }
    registerResearchCommands(fakeCtx as ClientContext, {
      t: localeT,
      defaultsStore: stubAs<ResearchCommandsDeps['defaultsStore']>({}),
      readLibrary: async () => ({ state: 'absent' }),
      executeDefaultsCommand: async () => ({ ok: true }),
      openHubTab: () => {},
    })

    // 空查询保留 section 与本地化 label
    const emptyRows = await commandUi.candidates({}, { query: '', position: 'leading' })
    const defEmpty = emptyRows.find(r => r.name === 'research-defaults')
    assert.equal(defEmpty?.label, expectedLabel)
    assert.equal(defEmpty?.section, 'Commands')

    // 非空查询用本地化标题与原名均可命中，且不带 section 头
    for (const q of queries) {
      const hits = await commandUi.candidates({}, { query: q, position: 'leading' })
      const hit = hits.find(r => r.name === 'research-defaults')
      assert.ok(hit !== undefined, `查询 "${q}" 必须命中 research-defaults（当前只返回 ${JSON.stringify(hits)}）`)
      assert.equal(hit.label, expectedLabel)
      assert.equal(hit.section, undefined, '非空查询结果不应携带空查询分节头')
    }
    for (const d of disposers) d()
  }
})

// ── 簇 3：Research Hub 与方法库状态/布局（658 / 659 / 661 / 662 / 663） ────────────────

test('BUG-658 MethodCoachPanel & watchCoach：切换界面语言（t 引用变化）不隐藏正在进行的访谈且不重启流', async () => {
  const { MethodCoachPanel } = await import('../../../packages/deep-research-pack/src/client/method-library/coach.tsx')
  const { MethodLibraryView } = await import('../../../packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx')
  const rtl = await loadRtl()

  let ensureCalls = 0
  const ensure: MethodCoachPanelProps['ensure'] = async (_sid, draftKey) => {
    ensureCalls += 1
    return {
      id: SessionId(`method-coach-${draftKey}`),
      reference: { release: () => {}, ready: Promise.resolve(), binding: { session: { getSnapshot: () => ({ openState: 'open' }) } } },
    }
  }
  const tZhCopy: TranslateNS<'deepResearchPack'> = (k, p) => tZh(k, p)
  const tEnCopy: TranslateNS<'deepResearchPack'> = (k, p) => tEn(k, p)

  try {
    const view = rtl.render(createElement(MethodCoachPanel, {
      sessionId: SessionId('s-1'),
      draftKey: 'd-1',
      visible: true,
      ensure,
      onStartInterview: async () => ({ ok: true }),
      title: '方法编辑',
      startLabel: '开始访谈',
      readyLabel: '就绪',
      pendingLabel: '开始中',
      startedLabel: '访谈已开始',
      t: tZhCopy,
    }))
    await flushUi(rtl.act, 4)
    assert.equal(ensureCalls, 1)

    const startBtn = view.container.querySelector('[data-method-coach-start]')
    assert.ok(startBtn !== null)
    await rtl.act(async () => {
      rtl.fireEvent.click(startBtn)
    })
    await flushUi(rtl.act, 3)

    const host = view.container.querySelector('[data-method-coach-host]')
    assert.ok(host instanceof HTMLElement && host.style.display === 'flex', '启动访谈后对话宿主必须可见')

    // 模拟语言切换（t 函数引用变更）：访谈态不得被清零，ensure 不得重跑
    view.rerender(createElement(MethodCoachPanel, {
      sessionId: SessionId('s-1'),
      draftKey: 'd-1',
      visible: true,
      ensure,
      onStartInterview: async () => ({ ok: true }),
      title: 'Method Editor',
      startLabel: 'Start interview',
      readyLabel: 'Ready',
      pendingLabel: 'Starting',
      startedLabel: 'Interview started',
      t: tEnCopy,
    }))
    await flushUi(rtl.act, 4)

    assert.equal(ensureCalls, 1, '切换语言不得重新 ensureCoachSession')
    assert.equal(host.style.display, 'flex', '切换语言后访谈聊天框不得回退成 display: none')
    const btnAfter = view.container.querySelector('[data-method-coach-start]')
    assert.ok(btnAfter instanceof HTMLButtonElement)
    assert.equal(btnAfter.disabled, true)
    assert.equal(btnAfter.textContent, 'Interview started')

    // 负控：切到不同 draftKey 时必须正常重绑并复位 started
    view.rerender(createElement(MethodCoachPanel, {
      sessionId: SessionId('s-1'),
      draftKey: 'd-2',
      visible: true,
      ensure,
      onStartInterview: async () => ({ ok: true }),
      title: 'Method Editor',
      startLabel: 'Start interview',
      readyLabel: 'Ready',
      pendingLabel: 'Starting',
      startedLabel: 'Interview started',
      t: tEnCopy,
    }))
    await flushUi(rtl.act, 4)
    assert.equal(ensureCalls, 2)
    assert.equal(host.style.display, 'none')
    rtl.cleanup()

    // MethodLibraryView watchCoach 不随 t 引用变化重连
    let watchCalls = 0
    const watchCoach: MethodLibraryViewProps['watchCoach'] = (_cid, signal, _onEvent, onReady) => {
      watchCalls += 1
      onReady()
      return new Promise<void>((resolve) => {
        signal.addEventListener('abort', () =>{  resolve() }, { once: true })
      })
    }
    const libView = rtl.render(createElement(MethodLibraryView, {
      sessionId: SessionId('s-1'),
      t: tZhCopy,
      readLibrary: async () => ({ kind: 'ok' as const, text: '' }),
      ensureCoach: ensure,
      sendCoach: async () => ({ ok: true }),
      watchCoach,
      listDir: async () => [],
      readPreview: async () => ({ kind: 'absent' as const }),
    }))
    await flushUi(rtl.act, 3)
    const methodNewBtn = libView.container.querySelector('[data-method-new]')
    assert.ok(methodNewBtn !== null)
    rtl.fireEvent.click(methodNewBtn)
    await flushUi(rtl.act, 2)
    const blankBtn = [...libView.container.querySelectorAll('[data-method-source-selection] button')]
      .find(b => /从零开始/.test(b.textContent ?? ''))
    assert.ok(blankBtn !== undefined)
    await rtl.act(async () => { rtl.fireEvent.click(blankBtn) })
    await flushUi(rtl.act, 4)
    const beforeLocaleWatch = watchCalls
    assert.ok(beforeLocaleWatch >= 1)

    libView.rerender(createElement(MethodLibraryView, {
      sessionId: SessionId('s-1'),
      t: tEnCopy,
      readLibrary: async () => ({ kind: 'ok' as const, text: '' }),
      ensureCoach: ensure,
      sendCoach: async () => ({ ok: true }),
      watchCoach,
      listDir: async () => [],
      readPreview: async () => ({ kind: 'absent' as const }),
    }))
    await flushUi(rtl.act, 4)
    assert.equal(watchCalls, beforeLocaleWatch, '切换语言不得重启 watchCoach 流')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-659 MethodLibraryView operationUnknown：不永久锁死 Hub 离场门控，且提供显式解锁', async () => {
  const { ResearchHubPanel } = await import('../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx')
  const { MethodLibraryView } = await import('../../../packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx')
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()

  const run = makeMaliciousRunSource({ tree: {} })
  type SessionSummaryWithPreset = SessionSummary & { readonly agentPreset?: string }
  const sessionsState: Partial<SessionListState> = {
    ids: [SessionId('s-1')],
    byId: {
      [SessionId('s-1')]: stubAs<SessionSummaryWithPreset>({
        id: SessionId('s-1'),
        cwd: '/ws/a',
        blank: false,
        agentPreset: 'lead',
        retainedBy: { mainView: 1 },
      }),
    },
    projectionsBySession: {},
  }
  const origConfirm = window.confirm
  let confirmCalls = 0
  window.confirm = () => { confirmCalls += 1; return true }
  const methodLibrary: MethodLibraryInjected = {
    readLibrary: async () => ({
      kind: 'ok',
      text: '# Lib\n\n## Alpha\n- 找来源: src\n- 怎么核实: ver\n- 报告怎么写: rep\n- 不承诺: lim\n',
    }),
    ensureCoach: async (_sid, draftKey) => ({
      id: SessionId(`method-coach-${draftKey}`),
      reference: { release: () => {}, ready: Promise.resolve(), binding: { session: { getSnapshot: () => ({ openState: 'open' }) } } },
    }),
    sendCoach: async () => ({ ok: false, uncertain: true, detail: 'uncertain' }),
    watchCoach: (_cid, signal, _onEvent, onReady) => {
      onReady()
      return new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    listDir: async () => [],
    readPreview: async () => ({ kind: 'absent' }),
  }
  try {
    const view = rtl.render(createElement(ResearchHubPanel, stubAs<ResearchHubPanelProps>({
      t: tZh,
      useSessions: makeSessionsHook(sessionsState),
      runSource: () => run.source,
      renderMethodLibrary: ({ sessionId, t: slotT, registerLeaveGuard }) => createElement(
        MethodLibraryView,
        { sessionId, t: slotT, ...methodLibrary, registerLeaveGuard },
      ),
      openFinal: () => {},
      backToChat: () => {},
      startResearch: () => {},
      readStoredSessionId: () => 's-1',
    })))
    await flushUi(rtl.act, 4)
    const methodsTab = view.container.querySelector('#hub-tab-methods')
    assert.ok(methodsTab !== null)
    rtl.fireEvent.click(methodsTab)
    await flushUi(rtl.act, 4)

    // 触发「设为默认」使队列进入 operationUnknown（sendCoach 返回 uncertain）
    const setDefaultBtn = [...view.container.querySelectorAll('button')].find(b => (b.textContent ?? '').includes('设为默认'))
    assert.ok(setDefaultBtn !== undefined)
    await rtl.act(async () => { rtl.fireEvent.click(setDefaultBtn) })
    await flushUi(rtl.act, 5)
    assert.ok((view.container.textContent ?? '').includes(zh.operationUnknown.slice(0, 8)), '应进入 operationUnknown')

    // 提供显式解除未知锁按钮（不依赖刷新自动解锁）
    const unlockBtn = view.container.querySelector('[data-method-unlock-unknown]')
    assert.ok(unlockBtn !== null, 'operationUnknown 时必须提供显式解锁按钮')

    // 不点解锁直接切到 Runs 页签：必须允许确认离开，不得被 blocked-saving 死锁
    const runsTab = view.container.querySelector('#hub-tab-runs')
    assert.ok(runsTab !== null)
    rtl.fireEvent.click(runsTab)
    await flushUi(rtl.act, 3)
    assert.equal(confirmCalls, 1, 'operationUnknown 时离开 Methods 页签应弹出一次确认')
    assert.equal(view.container.querySelector('[data-testid="hub-leave-guard-notice"]'), null, '不得再被 blocked-saving 永久锁死')
    assert.ok(view.container.querySelector('#hub-panel-runs') !== null, '确认后必须成功切换到 Runs 页签')
  } finally {
    window.confirm = origConfirm
    rtl.cleanup()
  }
})

test('BUG-661 RunsView：archive/ 与 _abandoned/ 历史档案不被同 slug 活会话投影覆写为 hitl_pending 或升格进入会话', async () => {
  const { ResearchHubPanel } = await import('../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx')
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()

  const source = makeMaliciousRunSource({
    tree: {
      'drt_live-slug': { 'question.md': '# Q\n活研究\n' },
      archive: {
        'drt_shared-arch': {
          'question.md': '# Q\n已归档同 slug\n',
          final: { 'v1.md': '# Arch V1' },
        },
      },
      _abandoned: {
        'drt_shared-abnd': {
          'question.md': '# Q\n已废弃同 slug\n',
          final: { 'v1.md': '# Abnd V1' },
        },
      },
    },
  }).source

  const sessionsState: Partial<SessionListState> = {
    ids: [SessionId('s-live'), SessionId('s-arch'), SessionId('s-abnd')],
    byId: {
      [SessionId('s-live')]: stubAs<SessionSummary>({
        id: SessionId('s-live'), cwd: '/ws/research', updatedAt: 500,
        projectionValues: { researchRun: { schemaVersion: 1, slug: 'live-slug', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 500 } },
      }),
      [SessionId('s-arch')]: stubAs<SessionSummary>({
        id: SessionId('s-arch'), cwd: '/ws/research', updatedAt: 400,
        projectionValues: { researchRun: { schemaVersion: 1, slug: 'shared-arch', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 400 } },
      }),
      [SessionId('s-abnd')]: stubAs<SessionSummary>({
        id: SessionId('s-abnd'), cwd: '/ws/research', updatedAt: 300,
        projectionValues: { researchRun: { schemaVersion: 1, slug: 'shared-abnd', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 300 } },
      }),
    },
    projectionsBySession: {},
  }
  try {
    const { container } = rtl.render(createElement(ResearchHubPanel, stubAs<ResearchHubPanelProps>({
      t: tZh,
      useSessions: makeSessionsHook(sessionsState),
      runSource: () => source,
      openSession: () => {},
      openStatus: () => {},
      openFinal: () => {},
      backToChat: () => {},
      startResearch: () => {},
      readStoredSessionId: () => 's-live',
    })))
    await rtl.waitFor(() => {
      if (container.querySelector('[data-hub-run-slug="shared-arch"]') === null) throw new Error('wait runs')
    }, { timeout: 5000 })

    // 默认 all 筛选同时展示 active / archive / abandoned
    const archCard = container.querySelector('[data-hub-run-slug="shared-arch"]')
    const abndCard = container.querySelector('[data-hub-run-slug="shared-abnd"]')
    const liveCard = container.querySelector('[data-hub-run-slug="live-slug"]')
    assert.ok(archCard !== null && abndCard !== null && liveCard !== null)

    assert.doesNotMatch(archCard.textContent ?? '', /立项待拍板|待你拍板/, 'archive/ 卡片不得被覆写为 HITL 待拍板')
    assert.match(archCard.textContent ?? '', new RegExp(zh.hubStatusArchived))
    assert.equal(archCard.querySelector('[data-testid="hub-enter-session"]'), null, 'archive/ 卡片不得升格「进入研究会话」为主钮')
    assert.ok(archCard.querySelector('[data-testid="hub-open-final"]') !== null)

    assert.doesNotMatch(abndCard.textContent ?? '', /立项待拍板|待你拍板/, '_abandoned/ 卡片不得被覆写为活会话态')
    assert.match(abndCard.textContent ?? '', new RegExp(zh.hubStatusAbandoned))
    assert.equal(abndCard.querySelector('[data-testid="hub-enter-session"]'), null, '_abandoned/ 卡片不得升格「进入研究会话」为主钮')

    assert.match(liveCard.textContent ?? '', /立项待拍板/, '根目录 active 档案仍应正常显示待拍板')
    assert.ok(liveCard.querySelector('[data-testid="hub-enter-session"]') !== null)
  } finally {
    rtl.cleanup()
  }
})

test('BUG-662 library.module.css & MethodLibraryView：窄/矮视口下 .workbenchMain 可滚动且 .coachHost 保有可用最小高度', () => {
  const cssText = readClient('method-library/library.module.css')
  const mainBlock = /\.workbenchMain\s*\{([\s\S]*?)\}/.exec(cssText)
  assert.ok(mainBlock !== null)
  assert.match(mainBlock[1] ?? '', /overflow-y:\s*auto/, '.workbenchMain 在窄/矮视口下必须允许纵向滚动')
  const hostBlock = /\.coachHost\s*\{([\s\S]*?)\}/.exec(cssText)
  assert.ok(hostBlock !== null)
  assert.match(hostBlock[1] ?? '', /min-height:\s*(2[4-9]\d|[3-9]\d{2})px/, '.coachHost 必须保有 >= 240px 可用高度')
  const viewSrc = readClient('method-library/MethodLibraryView.tsx')
  assert.match(viewSrc, /workbenchInnerInterview/, '访谈 stage 必须走不压扁对话区的布局类')
})

test('BUG-663 ResearchHubPanel：切工作区立即清空旧目录并显示加载态，无 mainMountedSessionId 时打开孤立终稿仍先 openSession', async () => {
  const { ResearchHubPanel } = await import('../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx')
  const { createDeferred, makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()

  const sourceA = makeMaliciousRunSource({
    tree: { 'drt_ws-a-run': { 'question.md': '# Q\nWS-A\n' } },
  }).source
  const deferredB = createDeferred()
  const sourceB = makeMaliciousRunSource({
    tree: {
      archive: {
        'drt_orphan-b': { 'question.md': '# Q\nWS-B\n', final: { 'v1.md': '# V1' } },
      },
    },
    deferredPaths: { '.': deferredB },
  }).source
  const stableRunSource = (sid: SessionId): RunSource => (sid === 's-a' ? sourceA : sourceB)
  const trace: Array<readonly string[]> = []
  let activeWs = '/ws/a'
  const sessionsState: Partial<SessionListState> = {
    ids: [SessionId('s-a'), SessionId('s-b')],
    byId: {
      [SessionId('s-a')]: stubAs<SessionSummary>({ id: SessionId('s-a'), cwd: '/ws/a', updatedAt: 500, retainedBy: { mainView: 0 } }),
      [SessionId('s-b')]: stubAs<SessionSummary>({ id: SessionId('s-b'), cwd: '/ws/b', updatedAt: 400, retainedBy: { mainView: 0 } }),
    },
    projectionsBySession: {},
  }
  const useWsStable = makeWorkspacesHook({
    phase: 'ready',
    items: [
      stubAs<WorkspaceView>({ workspaceId: brandString<WorkspaceId>('wa'), title: 'A', path: '/ws/a', sessionIds: [SessionId('s-a')] }),
      stubAs<WorkspaceView>({ workspaceId: brandString<WorkspaceId>('wb'), title: 'B', path: '/ws/b', sessionIds: [SessionId('s-b')] }),
    ],
    archivedSessionIds: [],
  })
  const makeProps = (): ResearchHubPanelProps => stubAs<ResearchHubPanelProps>({
    t: tZh,
    useSessions: makeSessionsHook(sessionsState),
    useWorkspaces: useWsStable,
    selectedWorkspacePath: { getSnapshot: () => activeWs, subscribe: () => () => {} },
    runSource: stableRunSource,
    openSession: (sid: SessionId) => { trace.push(['openSession', sid]) },
    openStatus: () => {},
    openFinal: (sid: SessionId, p: string) => { trace.push(['openFinal', sid, p]) },
    backToChat: () => { trace.push(['backToChat']) },
    startResearch: () => {},
    // 场景 B：当前无 mainView 会话（例如刚归档清空主区）
    readStoredSessionId: () => null,
  })

  try {
    const view = rtl.render(createElement(ResearchHubPanel, makeProps()))
    await rtl.waitFor(() => {
      if (view.container.querySelector('[data-hub-run-slug="ws-a-run"]') === null) throw new Error('wait A')
    })

    // 切到工作区 B（B 扫描尚未返回）
    activeWs = '/ws/b'
    view.rerender(createElement(ResearchHubPanel, makeProps()))
    await flushUi(rtl.act, 2)

    assert.equal(view.container.querySelector('[data-hub-run-slug="ws-a-run"]'), null, '切工作区后不得继续显示旧工作区 A 的卡片')
    assert.ok((view.container.textContent ?? '').includes(zh.hubRunsLoading), 'B 扫描尚未返回期间必须立即显示加载态')

    // 放行 B 扫描
    await rtl.act(async () => { deferredB.resolve() })
    await rtl.waitFor(() => {
      if (view.container.querySelector('[data-hub-run-slug="orphan-b"]') === null) throw new Error('wait B')
    })
    const openBtn = view.container.querySelector('[data-hub-run-slug="orphan-b"] [data-testid="hub-open-final"]')
    assert.ok(openBtn !== null)
    rtl.fireEvent.click(openBtn)
    assert.deepEqual(trace, [
      ['openSession', 's-b'],
      ['backToChat'],
      ['openFinal', 's-b', 'archive/drt_orphan-b/final/v1.md'],
    ], 'mainMountedSessionId === null 时打开无主归档终稿必须先 openSession 激活右栏宿主')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-668 FinalToolbar 分屏看状态/过程：走跨窗格去重 revealStatusTab，不覆盖终稿窗格', async () => {
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { RESEARCH_STATUS_TAB_KIND } = await import('../../../packages/deep-research-pack/src/client/contract/keys.ts')
  const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()

  // 1) rightbarNav.revealStatusTab: 无既有状态页签且 preferNewPane=true → 透传 preferNewPane；有既有页签 → 直接 focus，不重开
  const openedTabs: Array<{ kind: string; opts: unknown }> = []
  const focused: string[] = []
  let existingTabs: SidebarRightTabRecordLike[] = []
  const sidebarRightHost: SidebarRightResourceHost = {
    openResource: () => {},
    openTab: (kind: string, opts?: unknown) => { openedTabs.push({ kind, opts }) },
    mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
    isExpanded: () => true,
    toggleExpanded: () => {},
    tabsIn: () => existingTabs,
    focus: (tabId: string) => { focused.push(tabId) },
  }
  const workspaceNavStub: WorkspaceNavLike = { openSession: () => {} }
  const nav = createRightbarNav(sidebarRightHost, workspaceNavStub, () => {})
  nav.revealStatusTab(SessionId('s1'), { preferNewPane: true })
  assert.equal(openedTabs.length, 1)
  assert.equal(openedTabs[0]?.kind, RESEARCH_STATUS_TAB_KIND)
  assert.deepEqual(openedTabs[0]?.opts, { preferNewPane: true })

  existingTabs = [{ id: 'pane2-status', kind: RESEARCH_STATUS_TAB_KIND }]
  nav.revealStatusTab(SessionId('s1'), { preferNewPane: true })
  assert.equal(openedTabs.length, 1, '另一分屏已有状态页签时不得重复 openTab')
  assert.deepEqual(focused, ['pane2-status'])
  nav.dispose()

  // 2) ResearchFinalTab：注入 openStatus 后，「分屏看状态」与「过程」必须走 openStatus 而非 raw tab.actions.openTab
  const { source } = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        'question.md': '# Q\n',
        final: { 'v1.md': '# V1\n正文' },
      },
    },
  })
  const openStatusCalls: Array<{ readonly preferNewPane?: boolean }> = []
  const rawOpenTabCalls: Array<{ kind: string; opts: unknown }> = []
  const tabProps = stubAs<ResearchFinalTabProps>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo({
      address: 'dsh-resource://file/session/s1/drt_demo/final/v1.md',
      visible: true,
      openTab: (kind, opts) => { rawOpenTabCalls.push({ kind, opts }) },
    }),
    runSource: () => source,
    openStatus: (opts) => { openStatusCalls.push(opts ?? {}) },
  })
  try {
    const view = rtl.render(createElement(ResearchFinalTab, tabProps))
    await rtl.waitFor(() => {
      const btn = [...view.container.querySelectorAll('button')].find(b => (b.textContent ?? '').includes(zh.finalProcess))
      if (btn === undefined) throw new Error('wait split/process btn')
    })
    const buttons = [...view.container.querySelectorAll('button')]
    const splitBtn = buttons.find(b => (b.textContent ?? '').includes(zh.finalSplitReview))
    const processBtn = buttons.find(b => (b.textContent ?? '').includes(zh.finalProcess))
    assert.ok(splitBtn !== undefined && processBtn !== undefined, '应存在分屏看状态与「过程 →」按钮')
    rtl.fireEvent.click(splitBtn)
    rtl.fireEvent.click(processBtn)
    assert.equal(rawOpenTabCalls.length, 0, '注入 openStatus 后不得绕过去重直接调 tab.actions.openTab')
    assert.deepEqual(openStatusCalls, [{ preferNewPane: true }, {}])
  } finally {
    rtl.cleanup()
  }
})

test('BUG-669 填入草稿：空框时忽略陈旧 prefilledCopy 重新 replace，skip 时不退全屏，无 useInput 返回 null 走 append', async () => {
  const { prefillActionOf, useDraftPrefill } = await import('../../../packages/deep-research-pack/src/client/contract/prefill.ts')
  const { FinalFollowupFooter } = await import('../../../packages/deep-research-pack/src/client/research-final/FinalFollowupFooter.tsx')
  const rtl = await loadRtl()

  const COPY_A = '请围绕以下下一版优先项补充研究：A'
  // 1) 空框即便 prefilledCopy === copyText 也必须重新 replace（而非死锁为 skip）
  assert.equal(prefillActionOf({ currentDraft: '', prefilledCopy: COPY_A, copyText: COPY_A }), 'replace')
  assert.equal(prefillActionOf({ currentDraft: '   \n', prefilledCopy: COPY_A, copyText: COPY_A }), 'replace')

  // 2) 未传 useInput 时 EMPTY_DRAFT_HOOK 必须返回 null → 走 append 而非 replace
  const insertedWithoutHook: string[] = []
  const replacedWithoutHook: string[] = []
  function NoHookHarness() {
    const { prefillDraft } = useDraftPrefill({
      inputActions: {
        captureInsertion: () => ({}),
        insertText: (text) => { insertedWithoutHook.push(text); return true },
        setDraft: (text) => { replacedWithoutHook.push(text) },
      },
      useInput: undefined,
      isFullscreen: false,
      toggleFullscreen: undefined,
    })
    return createElement('button', { type: 'button', 'data-testid': 'no-hook-btn', onClick: () =>{  prefillDraft(COPY_A) } }, 'go')
  }
  try {
    const h1 = rtl.render(createElement(NoHookHarness))
    const noHookBtn = h1.container.querySelector('[data-testid="no-hook-btn"]')
    assert.ok(noHookBtn !== null)
    rtl.fireEvent.click(noHookBtn)
    assert.deepEqual(insertedWithoutHook, [COPY_A], '无 useInput 时必须走 append（insertText）而非整框替换')
    assert.deepEqual(replacedWithoutHook, [])
  } finally {
    rtl.cleanup()
  }

  // 3) 完整组件状态：填入 → 全屏点击 skip 不退全屏 → 发送清空后按钮恢复可填且点击再次填入
  let draftState = ''
  let toggleFullscreenCalls = 0
  let setDraftCalls = 0
  function StatefulHarness({ isFullscreen = false }: { readonly isFullscreen?: boolean }) {
    const { prefilledCopy, prefillDraft } = useDraftPrefill({
      inputActions: {
        captureInsertion: () => ({}),
        insertText: () => false,
        setDraft: (text) => { setDraftCalls += 1; draftState = text },
      },
      useInput: sel => sel({ draft: draftState }),
      isFullscreen,
      toggleFullscreen: () => { toggleFullscreenCalls += 1 },
    })
    return createElement(FinalFollowupFooter, {
      priorities: ['A'],
      triageRows: [],
      canPrefill: true,
      prefilledCopy,
      onPrefill: prefillDraft,
      t: tZh,
    })
  }
  try {
    const h2 = rtl.render(createElement(StatefulHarness, { isFullscreen: true }))
    const btn = (): HTMLButtonElement => {
      const el = h2.container.querySelector('[data-testid="final-next-priorities"] button')
      assert.ok(el instanceof HTMLButtonElement)
      return el
    }
    assert.equal(btn().textContent, zh.finalTriagePrefill)

    // 首次点击：填入并退出全屏
    rtl.fireEvent.click(btn())
    assert.equal(setDraftCalls, 1)
    assert.equal(toggleFullscreenCalls, 1)
    h2.rerender(createElement(StatefulHarness, { isFullscreen: true }))
    assert.equal(btn().textContent, zh.finalTriagePrefilled)

    // 当前草稿仍等于 COPY_A 时全屏再点：skip，不得误退全屏
    rtl.fireEvent.click(btn())
    assert.equal(setDraftCalls, 1)
    assert.equal(toggleFullscreenCalls, 1, 'skip 时不得调用 toggleFullscreen 空手退全屏')

    // 模拟用户发送消息或清空草稿
    draftState = ''
    h2.rerender(createElement(StatefulHarness, { isFullscreen: false }))
    assert.equal(btn().textContent, zh.finalTriagePrefill, '输入框清空后按钮不得继续撒谎显示「已填入」')

    // 再次点击必须成功重新填入
    rtl.fireEvent.click(btn())
    assert.equal(setDraftCalls, 2)
    assert.equal(draftState, tZh('finalNextPriorityPrefill', { item: 'A' }))
  } finally {
    rtl.cleanup()
  }
})

test('BUG-670 ResearchFinalTab 非全屏 TOC 锚定在 FinalToolbar 下方、滚动体之上，不在 .body 内部', async () => {
  const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()

  const { source } = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        'question.md': '# Q\n',
        final: { 'v1.md': '# 第一章\n内容一\n\n## 第二章\n内容二\n\n## 第三章\n内容三' },
      },
    },
  })
  const tabProps = stubAs<ResearchFinalTabProps>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo({
      address: 'dsh-resource://file/session/s1/drt_demo/final/v1.md',
      visible: true,
    }),
    runSource: () => source,
  })
  try {
    const { container } = rtl.render(createElement(ResearchFinalTab, tabProps))
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid="final-toc-toggle"]') === null) throw new Error('wait toc toggle')
    })

    const allDetails = [...container.querySelectorAll('details')]
    const tocDetails = allDetails.find(d => (d.querySelector('summary')?.textContent ?? '').includes('章节目录'))
    assert.ok(tocDetails !== undefined, '应渲染章节目录 details')

    // TOC details 不得嵌在可滚动 .body 内（否则 scrollTop > 0 时点击工具栏会在视口外展开）
    // triageDetails 始终位于 .body 底部；若 TOC 也与 triageDetails 共用 .body 祖先，说明它还在滚动容器里
    const triageDetails = allDetails.find(d => d !== tocDetails)
    assert.ok(triageDetails !== undefined, '应渲染三种改法 details')
    const scrollBody = triageDetails.parentElement
    assert.ok(scrollBody !== null)
    assert.equal(scrollBody.contains(tocDetails), false, '可折叠 TOC 不得位于可滚动 .body 正文容器内部')
    assert.equal(tocDetails.nextElementSibling, scrollBody, '可折叠 TOC 必须直接锚定在 FinalToolbar 与 .body 之间')

    const toggleBtn = container.querySelector('[data-testid="final-toc-toggle"]')
    assert.ok(toggleBtn !== null)
    rtl.fireEvent.click(toggleBtn)
    assert.equal(tocDetails.open, true, '点击工具栏 TOC 切换钮必须打开固定位置的目录抽屉')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-671 deck-html.ts：@media print 强制覆盖 :root 为白底深字高对比度颜色令牌', async () => {
  const { renderDeckHtml } = await import('../../../packages/deep-research-pack/src/lib/run/deck-html.ts')
  const briefDoc: BriefDocument = {
    schemaVersion: 1,
    title: '深色打印回归测试',
    subtitle: '副标题',
    thesis: { stance: 'positive', headline: '核心判断', verdict: '通过' },
    kpis: [],
    tensions: [],
    comparisons: [],
    decisions: [],
    boundaries: { verifiedCount: 1, blindspots: [] },
  }
  const html = renderDeckHtml(briefDoc)
  const printIdx = html.indexOf('@media print')
  assert.notEqual(printIdx, -1, '导出 HTML 必须含 @media print 样式块')
  const printBlock = html.slice(printIdx)
  assert.match(printBlock, /--text:\s*#0f172a/i, '@media print 必须覆盖 --text 为深色文字')
  assert.match(printBlock, /--bg:\s*#ffffff/i, '@media print 必须覆盖 --bg 为白底')
  assert.match(printBlock, /--muted:\s*#[0-9a-f]{3,6}/i, '@media print 必须覆盖 --muted 为可读深灰')
})

test('BUG-672 队员子会话打开终稿/证据卡/顶栏胶囊：分离 resourceSessionId 与 expectedSessionId，且 ResearchFinalTab 读地址 sessionId', async () => {
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { ResearchStatusTab } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx')
  const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx')
  const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()

  // 1) createRightbarNav: mounted === 'member-1' 时带 expectedSessionId='member-1' 立即打开 lead 资源；无 expectedSessionId 仍等待目标会话挂载
  const openedResources: string[] = []
  const errs: string[] = []
  const origErr = console.error
  console.error = (...args: unknown[]) => { errs.push(args.map(String).join(' ')) }
  const sidebarRightHost: SidebarRightResourceHost = {
    openResource: (addr: string) => { openedResources.push(addr) },
    openTab: () => {},
    mounted: { getSnapshot: () => 'member-1', subscribe: () => () => {} },
    isExpanded: () => true,
    toggleExpanded: () => {},
  }
  const workspaceNavStub: WorkspaceNavLike = { openSession: () => {} }
  const nav = createRightbarNav(sidebarRightHost, workspaceNavStub, () => {})
  try {
    nav.openFinal(SessionId('lead-1'), 'drt_demo/final/v1.md', SessionId('member-1'))
    nav.openEvidence(SessionId('lead-1'), 'drt_demo', 'evidence/e1.md', SessionId('member-1'))
    assert.deepEqual(openedResources, [
      'dsh-resource://file/session/lead-1/drt_demo/final/v1.md',
      'dsh-resource://file/session/lead-1/drt_demo/evidence/e1.md',
    ], '传 expectedSessionId=member-1 时不得等待 lead-1 挂载而超时')
    assert.equal(errs.length, 0)

    // 负控：跨会话 openFinal('lead-2', ...) 不传第 3 参时必须继续等待 lead-2 挂载（不得串台在 member-1 上硬开）
    nav.openFinal(SessionId('lead-2'), 'drt_demo/final/v1.md')
    assert.equal(openedResources.length, 2, '跨会话未切会话挂载时不得提前误开')
  } finally {
    nav.dispose()
    console.error = origErr
  }

  // 2) ResearchStatusTab / ResearchHeaderPill 在队员会话传入 observedSessionId 为资源方、ownSessionId 为 expectedSessionId
  const { source } = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        'question.md': '# Q\n真实课题\n',
        'plan.md': '# Plan\n方案\n',
        final: { 'v1.md': '# V1\n正文' },
      },
    },
  })
  const leadEvents = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, data: { callId: 'c1', name: 'write', arguments: { path: 'drt_demo/question.md' } } },
    { type: 'deliverables/presented', seq: 3, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_demo/final/v1.md' }] } },
    { type: 'turn/end', seq: 4, data: { turn: 1 } },
  ]
  const memberSnapshot = stubAs<SessionSnapshot>({
    subagent: {
      address: {
        parentSessionId: SessionId('lead-1'),
        childSessionId: SessionId('member-1'),
        mode: 'continuable',
      },
    },
  })
  const memberSessionHook: ResearchStatusTabProps['useSession'] = <T>(sel: (s: SessionSnapshot) => T): T => sel(memberSnapshot)
  const statusOpenFinalArgs: Array<Parameters<ResearchStatusTabProps['openFinal']>> = []
  const pillOpenFinalArgs: Array<Parameters<ResearchHeaderPillProps['openFinal']>> = []
  try {
    const statusView = rtl.render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
      sessionId: SessionId('member-1'),
      t: tZh,
      useSession: memberSessionHook,
      useSessions: makeSessionsHook({}),
      follow: makeFollowHistory(leadEvents),
      runSource: () => source,
      revealStatusTab: () => {},
      openFinal: (...args) => { statusOpenFinalArgs.push(args) },
    })))
    await rtl.waitFor(() => {
      if (statusView.container.querySelector('[data-testid="status-hero-open-final"]') === null) throw new Error('wait hero open final')
    })
    const heroOpenBtn = statusView.container.querySelector('[data-testid="status-hero-open-final"]')
    assert.ok(heroOpenBtn !== null)
    rtl.fireEvent.click(heroOpenBtn)
    assert.deepEqual(statusOpenFinalArgs, [['lead-1', 'drt_demo/final/v1.md', 'member-1']])
    rtl.cleanup()

    const pillView = rtl.render(createElement(ResearchHeaderPill, stubAs<ResearchHeaderPillProps>({
      sessionId: SessionId('member-1'),
      t: tZh,
      useSession: memberSessionHook,
      follow: makeFollowHistory(leadEvents),
      openStatus: () => {},
      openFinal: (...args) => { pillOpenFinalArgs.push(args) },
      runSource: () => source,
    })))
    await rtl.waitFor(() => {
      const btn = pillView.container.querySelector('[data-testid="research-header-pill"]')
      if (btn === null || !(btn.textContent ?? '').includes(zh.pillDelivered)) throw new Error('wait delivered pill')
    })
    const pillBtn = pillView.container.querySelector('[data-testid="research-header-pill"]')
    assert.ok(pillBtn !== null)
    rtl.fireEvent.click(pillBtn)
    assert.deepEqual(pillOpenFinalArgs, [['lead-1', 'drt_demo/final/v1.md', 'member-1']])
    rtl.cleanup()

    // 3) ResearchFinalTab 读取资源地址自带的 lead-1，而非 props.sessionId='member-1'
    const finalRunSourceCalls: string[] = []
    const finalView = rtl.render(createElement(ResearchFinalTab, stubAs<ResearchFinalTabProps>({
      sessionId: SessionId('member-1'),
      t: tZh,
      useTabInfo: () => makeTabInfo({
        address: 'dsh-resource://file/session/lead-1/drt_demo/final/v1.md',
        visible: true,
      }),
      runSource: (sid: SessionId) => { finalRunSourceCalls.push(sid); return source },
    })))
    await rtl.waitFor(() => {
      if (!(finalView.container.textContent ?? '').includes('正文')) throw new Error('wait final body')
    })
    assert.ok(finalRunSourceCalls.every(sid => sid === 'lead-1'), 'ResearchFinalTab 必须优先用地址中的 lead-1 调用 runSource')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-673 HITL 全屏与窄视口防遮挡：退出全屏 / 窄收起态不强盖 / 状态横幅提供前往对话按钮', async () => {
  const { createRightbarNav } = await import('../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const { ResearchStatusTab } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx')
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()

  // 1) narrow (<768px) collapsed: avoidFullscreenOcclusion 不触发 toggleExpanded
  const origWidth = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
  let expandedCalls = 0
  let openTabCalls = 0
  let toggleFullscreenCalls = 0
  const focusedIds: string[] = []
  const fsEl = document.createElement('div')
  const narrowHost: SidebarRightResourceHost = {
    openResource: () => {},
    openTab: () => { openTabCalls += 1 },
    mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
    isExpanded: () => false,
    toggleExpanded: () => { expandedCalls += 1 },
    tabsIn: () => [{ id: 'tab-st', kind: 'research-status' }],
    focus: (id: string) => { focusedIds.push(id) },
  }
  const narrowNoTabHost: SidebarRightResourceHost = {
    openResource: () => {},
    openTab: () => { openTabCalls += 1 },
    mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
    isExpanded: () => false,
    toggleExpanded: () => { expandedCalls += 1 },
    tabsIn: () => [],
  }
  const workspaceNavStub: WorkspaceNavLike = { openSession: () => {} }
  const navNarrow = createRightbarNav(narrowHost, workspaceNavStub, () => {})
  const navNarrowNoTab = createRightbarNav(narrowNoTabHost, workspaceNavStub, () => {})
  try {
    navNarrow.revealStatusTab(undefined, { avoidFullscreenOcclusion: true })
    assert.equal(expandedCalls, 0, '<768px 原已收起时 HITL 到来不得展开 100vw 右栏压盖 QuestionComposer')

    // 即使尚无 research-status 页签，窄屏收起态也绝不调 vendor openTab（因 openTab 内核无条件 expanded=true）
    navNarrowNoTab.revealStatusTab(undefined, { avoidFullscreenOcclusion: true })
    assert.equal(openTabCalls, 0, '<768px 收起态且无状态页签时不得调 openTab 强弹 100vw 右栏')
    assert.equal(expandedCalls, 0)
    navNarrowNoTab.dispose()

    // 2) desktop (>=768px) 显式 fullscreen: avoidFullscreenOcclusion 退出全屏回到分栏态，让 QuestionComposer 同屏可见
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
    fsEl.setAttribute('data-sidebar-right-panel', 'fullscreen')
    document.body.appendChild(fsEl)
    interface SidebarRightResourceHostWithFullscreen extends SidebarRightResourceHost {
      commandTarget?: (el: Element | null) => unknown
      toggleFullscreen?: (target: unknown) => void
    }
    const fsHost: SidebarRightResourceHostWithFullscreen = {
      openResource: () => {},
      openTab: () => {},
      mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
      isExpanded: () => true,
      toggleExpanded: () => { expandedCalls += 1 },
      commandTarget: () => ({ paneId: 'p1' }),
      toggleFullscreen: () => { toggleFullscreenCalls += 1 },
      tabsIn: () => [{ id: 'tab-st', kind: 'research-status' }],
      focus: (id: string) => { focusedIds.push(id) },
    }
    const navFs = createRightbarNav(fsHost, workspaceNavStub, () => {})
    navFs.revealStatusTab(undefined, { avoidFullscreenOcclusion: true })
    assert.equal(toggleFullscreenCalls, 1, '显式全屏态触发 HITL 必须退出全屏回到分栏态')
    navFs.dispose()

    // 负控：常规桌面宽屏分栏（非 fullscreen），collapsed 仍应正常展开
    fsEl.remove()
    expandedCalls = 0
    navNarrow.revealStatusTab(undefined, { avoidFullscreenOcclusion: true })
    assert.equal(expandedCalls, 1, '常规桌面分栏下 HITL 到来仍应自动展开')
  } finally {
    navNarrow.dispose()
    fsEl.remove()
    Object.defineProperty(window, 'innerWidth', { value: origWidth, configurable: true })
  }

  // 3) ResearchStatusTab 全屏 HITL 横幅必须提供显式「前往对话回答」按钮触发 toggleFullscreen
  const { source } = makeMaliciousRunSource({
    tree: {
      drt_demo: { 'question.md': '# Q\n题' },
    },
  })
  const hitlEvents = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, data: { callId: 'w1', name: 'write', arguments: { path: 'drt_demo/question.md' } } },
    { type: 'tool/call', seq: 3, data: { callId: 'q1', name: 'ask_user_question', arguments: { questions: [{ header: '选题' }] } } },
  ]
  let bannerExitCalls = 0
  try {
    const view = rtl.render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
      sessionId: SessionId('s1'),
      t: tZh,
      useSessions: makeSessionsHook({}),
      useTabInfo: () => makeTabInfo({ fullscreen: true }),
      follow: makeFollowHistory(hitlEvents),
      runSource: () => source,
      revealStatusTab: () => {},
      openFinal: () => {},
      toggleFullscreen: () => { bannerExitCalls += 1 },
    })))
    await rtl.waitFor(() => {
      if (view.container.querySelector('[data-testid="status-hitl-back-to-chat"]') === null) {
        throw new Error('wait back-to-chat button')
      }
    })
    const backBtn = view.container.querySelector('[data-testid="status-hitl-back-to-chat"]')
    assert.ok(backBtn !== null)
    rtl.fireEvent.click(backBtn)
    assert.equal(bannerExitCalls, 1)
  } finally {
    rtl.cleanup()
  }
})

test('BUG-674 v2 rerun：运行期与 HITL2 待审期，顶栏胶囊与状态页均不得亮出陈旧 v1 已交付绿标', async () => {
  const { isRerunPendingDelivery } = await import('../../../packages/deep-research-pack/src/lib/run/run-version.ts')
  const { ResearchStatusTab } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx')
  const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx')
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.ts')
  const rtl = await loadRtl()

  assert.equal(isRerunPendingDelivery('> rerun: v2 · evidence-expansion · 2026-12-05\n', 1), true)
  assert.equal(isRerunPendingDelivery('> rerun: v2 · evidence-expansion · 2026-12-05\n', 2), false)

  const { source } = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        'question.md': '> rerun: v2 · evidence-expansion · 2026-12-05\n\n# Q\n课题\n',
        'plan.md': '# 调研计划 v1\n目标',
        final: { 'v1.md': '# V1' },
      },
    },
  })
  // v1 在同一会话曾 delivered，当前正进入 v2 HITL2 待审（ask_user_question pending）
  const hitl2Events = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, data: { callId: 'c1', name: 'write', arguments: { path: 'drt_demo/question.md' } } },
    { type: 'deliverables/presented', seq: 3, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_demo/final/v1.md' }] } },
    { type: 'tool/call', seq: 4, data: { callId: 'q2', name: 'ask_user_question', arguments: { questions: [{ id: 'hitl2_delivery', header: '审阅' }] } } },
  ]
  try {
    const statusView = rtl.render(createElement(ResearchStatusTab, stubAs<ResearchStatusTabProps>({
      sessionId: SessionId('s1'),
      t: tZh,
      useSessions: makeSessionsHook({}),
      follow: makeFollowHistory(hitl2Events),
      runSource: () => source,
      revealStatusTab: () => {},
      openFinal: () => {},
    })))
    await rtl.waitFor(() => {
      const bound = statusView.container.querySelector('[data-research-face="bound"]')
      const hero = statusView.container.querySelector('[data-testid="research-focus-hero"]')
      if (bound === null || hero === null || hero.getAttribute('data-focus-phase') === 'idle') throw new Error('wait hero bound hitl2')
    })
    const hero = statusView.container.querySelector('[data-testid="research-focus-hero"]')
    assert.ok(hero !== null)
    assert.equal(hero.getAttribute('data-focus-phase'), 'hitl2', 'v2 HITL2 期状态焦点必须是 hitl2 而非 delivered')
    assert.equal(statusView.container.querySelector('[data-testid="status-delivered-badge"]'), null, 'v2 HITL2 期不得展示旧 v1 已交付徽章')
    rtl.cleanup()

    // 推进期（无 HITL pending 但有 turn/start 且 rerun: v2 未交付）：胶囊不得亮「报告已就绪」
    const runningV2Events = [
      { type: 'turn/start', seq: 1, data: { turn: 1 } },
      { type: 'tool/call', seq: 2, data: { callId: 'c1', name: 'write', arguments: { path: 'drt_demo/question.md' } } },
      { type: 'deliverables/presented', seq: 3, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_demo/final/v1.md' }] } },
      { type: 'turn/end', seq: 4, data: { turn: 1 } },
      { type: 'turn/start', seq: 5, data: { turn: 2 } },
    ]
    const pillView = rtl.render(createElement(ResearchHeaderPill, stubAs<ResearchHeaderPillProps>({
      sessionId: SessionId('s1'),
      t: tZh,
      follow: makeFollowHistory(runningV2Events),
      openStatus: () => {},
      openFinal: () => {},
      runSource: () => source,
    })))
    await rtl.waitFor(() => {
      const btn = pillView.container.querySelector('[data-testid="research-header-pill"]')
      if (btn === null || !(btn.textContent ?? '').includes(zh.pillResearching)) {
        throw new Error('wait pill rerun researching state')
      }
    })
    assert.doesNotMatch(pillView.container.textContent ?? '', new RegExp(zh.pillDelivered))
  } finally {
    rtl.cleanup()
  }
})

test('BUG-675 research-turn：同一回合先 write protocol.json / review.md 失败后，重试同一路径仍正常显示里程碑', async () => {
  const { researchTurnDefinition } = await import('../../../packages/deep-research-pack/src/client/research-status/research-turn.ts')
  type TurnMatchEvent = Parameters<typeof researchTurnDefinition.match>[0]
  type StartCtx = Parameters<typeof researchTurnDefinition.start>[0]
  type StartMatch = Parameters<typeof researchTurnDefinition.start>[1]
  type StartReader = Parameters<typeof researchTurnDefinition.start>[2]
  type UpdateCtx = Parameters<typeof researchTurnDefinition.update>[0]
  type UpdateMatch = Parameters<typeof researchTurnDefinition.update>[1]
  interface WireEventFixture {
    readonly type: string
    readonly seq: number
    readonly data: object
  }
  const sessionLoc: StartMatch['location'] = { kind: 'session' }
  const emptyReader: StartReader = { previous: () => undefined }
  const replay = (rawEvents: readonly WireEventFixture[]) => {
    const events: readonly TurnMatchEvent[] = rawEvents.map(ev => ev as TurnMatchEvent)
    const first = events[0]
    assert.ok(first !== undefined)
    const startMatch = researchTurnDefinition.match(first)
    assert.ok(startMatch !== null && startMatch.role === 'start')
    let state = researchTurnDefinition.start(
      stubAs<StartCtx>({}),
      { event: first, role: 'start', location: sessionLoc },
      emptyReader,
    )
    for (const ev of events.slice(1)) {
      const m = researchTurnDefinition.match(ev)
      if (m === null) continue
      const updateMatch: UpdateMatch = m.role === 'start'
        ? { event: ev, role: 'start', location: sessionLoc }
        : { event: ev, role: 'update', location: sessionLoc }
      state = researchTurnDefinition.update(
        stubAs<UpdateCtx>({ state }),
        updateMatch,
      )
    }
    return state
  }

  // protocol.json 先 fail 后 retry 成功 → 保留重试成功的里程碑
  const protoRetry = replay([
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, data: { turn: 1, callId: 'c1', name: 'write', arguments: { path: 'drt_x/protocol.json' } } },
    { type: 'tool/result', seq: 3, data: { turn: 1, callId: 'c1', isError: true } },
    { type: 'tool/call', seq: 4, data: { turn: 1, callId: 'c2', name: 'write', arguments: { path: 'drt_x/protocol.json' } } },
    { type: 'tool/result', seq: 5, data: { turn: 1, callId: 'c2', isError: false } },
  ])
  assert.equal(protoRetry.milestones.length, 1, 'protocol.json 失败后同回合重试成功不得丢失里程碑')
  assert.equal(protoRetry.milestones[0]?.kind, 'protocol')
  assert.equal(protoRetry.milestones[0]?.seq, 4)

  // review.md 先 fail 后 retry 成功
  const reviewRetry = replay([
    { type: 'turn/start', seq: 10, data: { turn: 2 } },
    { type: 'tool/call', seq: 11, data: { turn: 2, callId: 'r1', name: 'write', arguments: { path: 'drt_x/review.md' } } },
    { type: 'tool/result', seq: 12, data: { turn: 2, callId: 'r1', isError: true } },
    { type: 'tool/call', seq: 13, data: { turn: 2, callId: 'r2', name: 'write', arguments: { path: 'drt_x/review.md' } } },
    { type: 'tool/result', seq: 14, data: { turn: 2, callId: 'r2', isError: false } },
  ])
  assert.equal(reviewRetry.milestones.length, 1)
  assert.equal(reviewRetry.milestones[0]?.kind, 'review')

  // 负控：同回合两次都未失败仍去重为 1 条
  const nonFailedDup = replay([
    { type: 'turn/start', seq: 20, data: { turn: 3 } },
    { type: 'tool/call', seq: 21, data: { turn: 3, callId: 'ok1', name: 'write', arguments: { path: 'drt_x/protocol.json' } } },
    { type: 'tool/call', seq: 22, data: { turn: 3, callId: 'ok2', name: 'edit', arguments: { path: 'drt_x/protocol.json' } } },
  ])
  assert.equal(nonFailedDup.milestones.length, 1)
})
