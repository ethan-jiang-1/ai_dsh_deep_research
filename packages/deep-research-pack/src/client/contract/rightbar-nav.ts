/**
 * rightbar-nav.ts — 右栏跨会话资源/页签导航闭包工厂（BUG-459 / BUG-471 / BUG-479）。
 *
 * 把挂起取消器与 expectedSessionId 等待逻辑收进单一工厂，避免 `client/index.ts` 膨胀。
 */
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { finalAddressOf } from '../../lib/run/bundle.ts'
import { evidenceAddressOf } from '../../lib/run/evidence-card.ts'
import { DSH_FILES_TAB_KIND, RESEARCH_STATUS_TAB_KIND } from './keys.ts'
import type { HubTab } from './hub-types.ts'
import type { RequestedStatusViewStore, StatusViewRequest } from './status-types.ts'
import {
  buildMemberSessionTarget,
  invokeSidebarOpenTab,
  openResourceWhenMounted,
  openTabWhenMounted,
  type SidebarRightResourceHost,
  type SidebarRightTabRecordLike,
} from './startup.ts'

/** Close one tab on `sidebarRight` while preserving `this === sidebarRight` without branded `as never` casts. */
export function closeSidebarTab(sidebarRight: object, tabId: string): void {
  const fn: unknown = Reflect.get(sidebarRight, 'close')
  if (typeof fn === 'function') fn.call(sidebarRight, tabId)
}

function focusSidebarTab(sidebarRight: object, tabId: string): void {
  const fn: unknown = Reflect.get(sidebarRight, 'focus')
  if (typeof fn === 'function') fn.call(sidebarRight, tabId)
}

function readSidebarTabsIn(sidebarRight: object, sessionId: string): readonly SidebarRightTabRecordLike[] | undefined {
  const fn: unknown = Reflect.get(sidebarRight, 'tabsIn')
  if (typeof fn !== 'function') return undefined
  const raw: unknown = fn.call(sidebarRight, sessionId)
  if (!Array.isArray(raw)) return undefined
  const out: SidebarRightTabRecordLike[] = []
  for (const item of raw) {
    if (typeof item === 'object' && item !== null) {
      const id: unknown = Reflect.get(item, 'id')
      const kind: unknown = Reflect.get(item, 'kind')
      if (typeof id === 'string' && typeof kind === 'string') {
        const contentId: unknown = Reflect.get(item, 'contentId')
        const title: unknown = Reflect.get(item, 'title')
        out.push({
          id,
          kind,
          ...(typeof contentId === 'string' ? { contentId } : {}),
          ...(typeof title === 'string' ? { title } : {}),
        })
      }
    }
  }
  return out
}

export interface HubLayoutLike {
  selectPanel(panelId: MainPanelId | null): void
  readonly panelInfo?: { getSnapshot(): { readonly activePanelId: MainPanelId | null } }
}

export interface RequestedHubTabStore {
  get(): HubTab | null
  clear(): void
  subscribe(listener: () => void): () => void
}

export function createHubNavControl(
  layout: HubLayoutLike,
  hubPanelId: MainPanelId,
  opts?: { readonly onBackToChat?: () => void },
) {
  let hubLeaveGuard: (() => boolean) | null = null
  const registerHubLeaveGuard = (guard: (() => boolean) | null): void => {
    hubLeaveGuard = guard
  }
  const isHubActive = (): boolean => layout.panelInfo?.getSnapshot().activePanelId === hubPanelId
  const canLeaveActivePanel = (): boolean => {
    if (layout.panelInfo !== undefined && !isHubActive()) return true
    return hubLeaveGuard?.() ?? true
  }
  const backToChat = (): boolean => {
    if (!canLeaveActivePanel()) return false
    layout.selectPanel(null)
    opts?.onBackToChat?.()
    return true
  }

  let pendingHubTab: HubTab | null = null
  const hubTabListeners = new Set<() => void>()
  const requestedHubTab: RequestedHubTabStore = {
    get: (): HubTab | null => pendingHubTab,
    clear: (): void => { pendingHubTab = null },
    subscribe: (listener: () => void): (() => void) => {
      hubTabListeners.add(listener)
      return () => { hubTabListeners.delete(listener) }
    },
  }
  const openHub = (): void => {
    layout.selectPanel(hubPanelId)
  }
  const closePanelUnchecked = (): void => {
    layout.selectPanel(null)
    opts?.onBackToChat?.()
  }
  const openHubTab = (tab: HubTab): void => {
    pendingHubTab = tab
    for (const listener of hubTabListeners) listener()
    openHub()
  }
  const toggleHub = (): void => {
    if (isHubActive()) { backToChat(); return }
    openHubTab('runs')
  }
  const openMethodLibrary = (): void => { openHubTab('methods') }

  return {
    registerHubLeaveGuard,
    canLeaveActivePanel,
    backToChat,
    closePanelUnchecked,
    openHub,
    toggleHub,
    requestedHubTab,
    openHubTab,
    openMethodLibrary,
  }
}

export interface WorkspaceNavLike {
  openSession(target: SessionId | {
    readonly parentSessionId: SessionId
    readonly childSessionId: SessionId
    readonly mode: 'continuable'
  }): void
}

/** 引导页专用替代打开门面（收口在 rightbar-nav.ts 内，禁止业务组件散落直调 *.openTab）。 */
export function openGuideReplacementTab(
  tab: { readonly actions: { openTab: (kind: string, options?: { readonly replaceTab?: boolean }) => void } },
  kind: typeof RESEARCH_STATUS_TAB_KIND | typeof DSH_FILES_TAB_KIND,
): void {
  tab.actions.openTab(kind, { replaceTab: true })
}

/** 判定右栏页签是否宿主在 DSH 0.2.2 DockKit 浮动窗内（BUG-716；真合同 = `SidebarRightTabInfo.panel.isFloating`）。 */
export function isFloatingTabInfo(
  tabInfo: { readonly panel?: { readonly isFloating?: boolean } } | undefined,
): boolean {
  return tabInfo?.panel?.isFloating === true
}

/** 判定右栏页签是否真正处于停靠侧栏的全屏态——浮动窗绝不继承底层停靠全屏（BUG-716）。 */
export function isDockedFullscreenTabInfo(
  tabInfo: {
    readonly panel?: { readonly isFloating?: boolean }
    readonly sidebar?: { readonly fullscreen?: boolean }
  } | undefined,
): boolean {
  return !isFloatingTabInfo(tabInfo) && tabInfo?.sidebar?.fullscreen === true
}

export interface TabInfoSnapshot {
  panel?: { readonly isFloating?: boolean }
  tab?: {
    readonly visible?: boolean
    readonly navigation?: {
      readonly address?: string
      readonly revision?: number
      readonly params?: { readonly nodeId?: unknown } | undefined
    }
    actions?: { bindCommands?: (c: { refresh: () => void }) => () => void }
  }
  sidebar?: { readonly fullscreen?: boolean }
}

interface TabInfoReader {
  readonly useTabInfo?: () => TabInfoSnapshot
}

function useNoTabInfo(): TabInfoSnapshot | undefined {
  return undefined
}

/** 安全读取右栏页签 `useTabInfo` 钩子（缺省时回落空钩子以保持 Hooks 调用顺序一致）。 */
export function useOptionalTabInfo(props: object): TabInfoSnapshot | undefined {
  const useTabInfoHook = (props as TabInfoReader).useTabInfo ?? useNoTabInfo
  return useTabInfoHook()
}

export interface RightbarNav {
  readonly openFinal: (
    sessionId: SessionId,
    path: string,
    expectedSessionId?: SessionId,
  ) => void
  readonly openEvidence: (sessionId: SessionId, runDir: string, cardFile: string, expectedSessionId?: SessionId) => void
  readonly openSession: (sessionId: SessionId) => void
  readonly openMember: (leadSessionId: SessionId, memberId: SessionId) => void
  readonly revealStatusTab: (
    expectedSessionId?: SessionId,
    opts?: { readonly preferNewPane?: boolean; readonly avoidFullscreenOcclusion?: boolean },
  ) => void
  readonly revealGraphTab: (nodeId?: string, expectedSessionId?: SessionId) => void
  readonly requestedStatusView: RequestedStatusViewStore
  readonly openSessionFinal: (sessionId: SessionId, path: string) => void
  readonly toggleRightFullscreen: () => void
  readonly dispose: () => void
}

export function createRightbarNav(
  sidebarRight: SidebarRightResourceHost,
  uiWorkspace: WorkspaceNavLike,
  backToChat: () => void,
  /** 离场门控（BUG-650）：打开队员会话同样会切走 Hub / 方法库，必须先过守卫。 */
  canLeaveActivePanel?: () => boolean,
): RightbarNav {
  let cancelFinal: (() => void) | null = null
  let cancelEvidence: (() => void) | null = null
  let cancelTab: (() => void) | null = null
  let pendingStatusView: StatusViewRequest | null = null
  let statusViewSeq = 0
  const statusViewListeners = new Set<() => void>()
  const requestedStatusView: RequestedStatusViewStore = {
    get: (): StatusViewRequest | null => pendingStatusView,
    clear: (): void => { pendingStatusView = null },
    subscribe: (listener: () => void): (() => void) => {
      statusViewListeners.add(listener)
      return () => { statusViewListeners.delete(listener) }
    },
  }

  // V6.0 S1：自动宽幕精读整体退役（V5.5 铁律 1/3 的「点击即整屏」按用户 2026-12-09 拍板撤销）。
  // 打开报告 = 右栏并排显示；宽幕由用户在终稿工具栏点「专注阅读」进入，Esc / 「返回」退出。
  const openFinal = (
    sessionId: SessionId,
    path: string,
    expectedSessionId: SessionId = sessionId,
  ): void => {
    cancelFinal?.()
    cancelFinal = openResourceWhenMounted(sidebarRight, finalAddressOf(sessionId, path), {
      expectedSessionId,
      onError: (cause) => { console.error('[research-final] openResource 失败', String(cause)) },
    })
  }
  const openEvidence = (sessionId: SessionId, runDir: string, cardFile: string, expectedSessionId: SessionId = sessionId): void => {
    cancelEvidence?.()
    cancelEvidence = openResourceWhenMounted(sidebarRight, evidenceAddressOf(sessionId, runDir, cardFile), {
      expectedSessionId,
      onError: (cause) => { console.error('[research-evidence] openResource 失败', String(cause)) },
    })
  }
  const openSession = (sessionId: SessionId): void => { uiWorkspace.openSession(sessionId) }
  const openMember = (leadSessionId: SessionId, memberId: SessionId): void => {
    if (canLeaveActivePanel !== undefined && !canLeaveActivePanel()) return
    uiWorkspace.openSession(buildMemberSessionTarget(leadSessionId, memberId))
  }
  /**
   * 显性化「研究状态」页签（BUG-655）。
   *
   * `openTab` 只在**当前活动分屏**内去重——兄弟分屏已开同种页签时会在用户正在读的终稿分屏里
   * 再开第二个「状态 · 待拍板」。这里先查该会话全部已提交页签：已有 `research-status` 就
   * `focus` 它（并展开右栏），只有真没有时才新开。
   */
  const emitStatusView = (view: 'overview' | 'graph', nodeId?: string): void => {
    statusViewSeq += 1
    pendingStatusView = {
      view,
      ...(nodeId !== undefined && nodeId !== '' ? { nodeId } : {}),
      seq: statusViewSeq,
    }
    for (const listener of statusViewListeners) listener()
  }
  const focusOrOpenStatusTab = (
    expectedSessionId?: SessionId,
    opts?: { readonly preferNewPane?: boolean; readonly avoidFullscreenOcclusion?: boolean },
  ): void => {
    const mountedSession = sidebarRight.mounted?.getSnapshot()
    const targetSession = expectedSessionId ?? mountedSession
    const isNarrow = typeof window !== 'undefined' && window.innerWidth < 768
    const avoidOcclusion = opts?.avoidFullscreenOcclusion === true
    if (avoidOcclusion && !isNarrow && typeof document !== 'undefined' && document.querySelector('[data-sidebar-right-panel="fullscreen"]') !== null) {
      toggleRightFullscreen()
    }
    const suppressExpand = avoidOcclusion && isNarrow
    // 只在「目标会话已挂载」时复用既有页签：`tabsIn` 能读到未挂载会话的布局，
    // 而 `focus` 只作用于当前挂载面——跨会话误判会让显性化静默失效（BUG-655 的边界 / BUG-668 跨窗格去重）。
    const reuseAllowed = targetSession !== undefined
      && (mountedSession === undefined || mountedSession === targetSession)
    const tabs = reuseAllowed ? readSidebarTabsIn(sidebarRight, targetSession) : undefined
    const existing = tabs?.find(tab => tab.kind === RESEARCH_STATUS_TAB_KIND)
    if (existing !== undefined) {
      if (opts?.preferNewPane === true && typeof sidebarRight.split === 'function') {
        const beforeIds = new Set((tabs ?? []).map(tab => tab.id))
        const newPaneId = sidebarRight.split()
        if (newPaneId !== undefined) {
          const afterTabs = targetSession === undefined ? [] : (readSidebarTabsIn(sidebarRight, targetSession) ?? [])
          const seedTab = afterTabs.find(tab => !beforeIds.has(tab.id))
          invokeSidebarOpenTab(
            sidebarRight,
            RESEARCH_STATUS_TAB_KIND,
            seedTab !== undefined
              ? { paneId: newPaneId, replaceTab: seedTab.id }
              : { paneId: newPaneId },
          )
          closeSidebarTab(sidebarRight, existing.id)
          if (!suppressExpand && sidebarRight.isExpanded?.() === false) sidebarRight.toggleExpanded?.()
          cancelTab?.()
          cancelTab = null
          return
        }
      }
      if (sidebarRight.focus !== undefined) {
        cancelTab?.()
        cancelTab = null
        focusSidebarTab(sidebarRight, existing.id)
        if (!suppressExpand && sidebarRight.isExpanded?.() === false) sidebarRight.toggleExpanded?.()
        return
      }
    }
    // vendor openContent 会无条件将 expanded 置 true：窄屏（<768px）收起态且尚无状态页签时，
    // 直接跳过 openTab 以避免弹出 100vw 全屏右栏压盖 QuestionComposer（BUG-673）。
    if (suppressExpand && sidebarRight.isExpanded?.() === false) {
      cancelTab?.()
      cancelTab = null
      return
    }
    cancelTab?.()
    cancelTab = openTabWhenMounted(sidebarRight, RESEARCH_STATUS_TAB_KIND, {
      ...(expectedSessionId !== undefined ? { expectedSessionId } : {}),
      ...(opts?.preferNewPane !== undefined ? { preferNewPane: opts.preferNewPane } : {}),
      ...(suppressExpand ? { suppressExpand: true } : {}),
      onError: (cause) => { console.error('[research-status] openTab 失败', String(cause)) },
    })
  }
  const revealStatusTab = (
    expectedSessionId?: SessionId,
    opts?: { readonly preferNewPane?: boolean; readonly avoidFullscreenOcclusion?: boolean },
  ): void => {
    emitStatusView('overview')
    focusOrOpenStatusTab(expectedSessionId, opts)
  }
  const revealGraphTab = (nodeId?: string, expectedSessionId?: SessionId): void => {
    emitStatusView('graph', nodeId)
    focusOrOpenStatusTab(expectedSessionId)
  }
  const openSessionFinal = (sessionId: SessionId, path: string): void => {
    openSession(sessionId)
    backToChat()
    openFinal(sessionId, path, sessionId)
  }
  const toggleRightFullscreen = (): void => {
    const commandTarget: unknown = Reflect.get(sidebarRight, 'commandTarget')
    const toggleFn: unknown = Reflect.get(sidebarRight, 'toggleFullscreen')
    if (typeof commandTarget !== 'function' || typeof toggleFn !== 'function') return
    const target: unknown = commandTarget.call(sidebarRight, null)
    if (target !== undefined) toggleFn.call(sidebarRight, target)
  }
  const dispose = (): void => {
    cancelFinal?.(); cancelFinal = null
    cancelEvidence?.(); cancelEvidence = null
    cancelTab?.(); cancelTab = null
  }

  return {
    openFinal,
    openEvidence,
    openSession,
    openMember,
    revealStatusTab,
    revealGraphTab,
    requestedStatusView,
    openSessionFinal,
    toggleRightFullscreen,
    dispose,
  }
}
