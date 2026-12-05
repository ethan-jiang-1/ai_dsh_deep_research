/**
 * rightbar-nav.ts — 右栏跨会话资源/页签导航闭包工厂（BUG-459 / BUG-471 / BUG-479）。
 *
 * 把挂起取消器与 expectedSessionId 等待逻辑收进单一工厂，避免 `client/index.ts` 膨胀。
 */
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { finalAddressOf } from '../lib/run/final-target.ts'
import { evidenceAddressOf } from '../lib/run/evidence-card.ts'
import { RESEARCH_CONFIG_TAB_KIND, RESEARCH_GRAPH_TAB_KIND, RESEARCH_STATUS_TAB_KIND } from './keys.ts'
import type { HubTab } from './ResearchHubPanel.tsx'
import {
  buildMemberSessionTarget,
  openResourceWhenMounted,
  openTabWhenMounted,
  type SidebarRightResourceHost,
} from './startup.ts'

export interface HubLayoutLike {
  selectPanel(panelId: MainPanelId | null): void
  readonly panelInfo?: { getSnapshot(): { readonly activePanelId: MainPanelId | null } }
}

export interface RequestedHubTabStore {
  get(): HubTab | null
  clear(): void
  subscribe(listener: () => void): () => void
}

export function createHubNavControl(layout: HubLayoutLike, hubPanelId: MainPanelId) {
  let hubLeaveGuard: (() => boolean) | null = null
  const registerHubLeaveGuard = (guard: (() => boolean) | null): void => {
    hubLeaveGuard = guard
  }
  const canLeaveActivePanel = (): boolean => {
    if (layout.panelInfo !== undefined && layout.panelInfo.getSnapshot().activePanelId !== hubPanelId) return true
    return hubLeaveGuard?.() ?? true
  }
  const backToChat = (): boolean => {
    if (!canLeaveActivePanel()) return false
    layout.selectPanel(null)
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
  }
  const openHubTab = (tab: HubTab): void => {
    pendingHubTab = tab
    for (const listener of hubTabListeners) listener()
    openHub()
  }
  const openMethodLibrary = (): void => { openHubTab('methods') }

  return {
    registerHubLeaveGuard,
    canLeaveActivePanel,
    backToChat,
    closePanelUnchecked,
    openHub,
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

export interface RightbarNav {
  readonly openFinal: (sessionId: SessionId, path: string, expectedSessionId?: SessionId) => void
  readonly openEvidence: (sessionId: SessionId, runDir: string, cardFile: string, expectedSessionId?: SessionId) => void
  readonly openSession: (sessionId: SessionId) => void
  readonly openMember: (leadSessionId: SessionId, memberId: SessionId) => void
  readonly revealStatusTab: (expectedSessionId?: SessionId, opts?: { readonly preferNewPane?: boolean; readonly avoidFullscreenOcclusion?: boolean }) => void
  readonly revealGraphTab: (nodeId?: string) => void
  readonly openConfigTab: () => void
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

  const openFinal = (sessionId: SessionId, path: string, expectedSessionId: SessionId = sessionId): void => {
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
  const revealStatusTab = (expectedSessionId?: SessionId, opts?: { readonly preferNewPane?: boolean; readonly avoidFullscreenOcclusion?: boolean }): void => {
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
    const tabs = reuseAllowed ? sidebarRight.tabsIn?.(targetSession as never) : undefined
    const existing = tabs?.find((tab) => tab.kind === RESEARCH_STATUS_TAB_KIND)
    if (existing !== undefined && sidebarRight.focus !== undefined) {
      cancelTab?.()
      cancelTab = null
      sidebarRight.focus(existing.id as never)
      if (!suppressExpand && sidebarRight.isExpanded?.() === false) sidebarRight.toggleExpanded?.()
      return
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
  const revealGraphTab = (nodeId?: string): void => {
    cancelTab?.()
    cancelTab = openTabWhenMounted(sidebarRight, RESEARCH_GRAPH_TAB_KIND, {
      ...(nodeId !== undefined && nodeId !== '' ? { params: { nodeId } } : {}),
      onError: (cause) => { console.error('[research-graph] openTab 失败', String(cause)) },
    })
  }
  const openConfigTab = (): void => {
    sidebarRight.openTab?.(RESEARCH_CONFIG_TAB_KIND as never)
  }
  const openSessionFinal = (sessionId: SessionId, path: string): void => {
    openSession(sessionId)
    backToChat()
    openFinal(sessionId, path)
  }
  const toggleRightFullscreen = (): void => {
    const sr = sidebarRight as unknown as {
      commandTarget?: (el: Element | null) => unknown
      toggleFullscreen?: (target: unknown) => void
    }
    const target = sr.commandTarget?.(null)
    if (target !== undefined) sr.toggleFullscreen?.(target)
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
    openConfigTab,
    openSessionFinal,
    toggleRightFullscreen,
    dispose,
  }
}
