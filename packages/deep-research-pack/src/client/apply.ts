/**
 * 浏览器半 = **研究驾驶舱（Research Cockpit）** —— Layer 2 唯一域装配实现。
 *
 * 分层纪律：仅本文件可跨业务域导入并将子域视图作为类型化插槽装配进宿主注册点；
 * 全部注册均包裹在 `scoped.effect(...)` 内，确保 dispose/HMR 可完全撤回。
 */
import { createElement } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {  } from '@deepseek-ai/dsh-api-remotes/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {  } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {  } from '@deepseek-ai/dsh-client-ui-session/client'
import type {  } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {  } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {  } from '@deepseek-ai/dsh-client-locale/client'
import type {  } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { IconGaugeOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { listedWorkingDirectory } from '@deepseek-ai/dsh-util-workspace-path'
import { en, zh } from './locales.ts'
import {
  RESEARCH_TAB_KEY, RESEARCH_STATUS_TAB_KIND, RESEARCH_GUIDE_SLOT,
  RESEARCH_FINAL_TAB_KEY, RESEARCH_FINAL_KIND, RESEARCH_FINAL_PATTERN, RESEARCH_FINAL_PATTERN_BRIEF,
  RESEARCH_FINAL_PATTERN_LEDGER, RESEARCH_FINAL_PATTERN_READER,
  RESEARCH_EVIDENCE_TAB_KEY, RESEARCH_EVIDENCE_KIND, RESEARCH_EVIDENCE_PATTERN,
  RESEARCH_PANE_SLOT, RESEARCH_TITLE_SLOT, RESEARCH_TOOLVIEW_SLOT, RESEARCH_TOOL_KEYS, SUBAGENT_ORIGIN_KEY,
  METHOD_LIBRARY_TOOL_KEYS,
  RESEARCH_BRAND_MARK_SLOT, RESEARCH_BRAND_NAME_SLOT, RESEARCH_HERO_BRAND_MARK_SLOT, RESEARCH_START_DOCK_SLOT,
  RESEARCH_INPUT_PLACEHOLDER_SLOT,
  METHOD_COACH_PORTAL, METHOD_COACH_PORTAL_ID, METHOD_COACH_CHAT,
  RESEARCH_SHELL_OVERLAY_SLOT, RESEARCH_DEFAULTS_MODAL_ID,
  RESEARCH_DEFAULTS_SLOT, RESEARCH_DEFAULTS_BUTTON_ID,
  RESEARCH_HEADER_PILL_SLOT, RESEARCH_HEADER_PILL_ID,
  RESEARCH_TURN_TAIL_SLOT, RESEARCH_TURN_TAIL_ID,
  RESEARCH_HUB_MAIN_SLOT, RESEARCH_HUB_PANEL_SLOT, RESEARCH_HUB_PANEL_ID,
  RESEARCH_TAB_MENU_ITEM_SLOT, RESEARCH_TAB_MENU_HUB_ID,
  RESEARCH_SESSION_ROW_LEADING_SLOT, RESEARCH_SESSION_ROW_LEADING_ID,
  RESEARCH_SESSION_ROW_HOVER_SLOT, RESEARCH_SESSION_ROW_HOVER_ID,
  RESEARCH_SESSION_MENU_ITEM_SLOT, RESEARCH_SESSION_MENU_OPEN_FINAL_ID,
  RESEARCH_USER_TEXT_NODE_SLOT, RESEARCH_USER_TEXT_NODE_KEY,
} from './contract/keys.ts'
import { ResearchToolCard } from './research-status/index.ts'
import { MethodLibraryToolCard } from './method-library/index.ts'
import { MethodLibraryView } from './method-library/index.ts'
import { MethodCoachPortal, CoachChat } from './method-library/index.ts'
import { ResearchStatusTab, ResearchStatusTitle } from './research-status/index.ts'
import { ResearchGuideTab } from './research-status/index.ts'
import { ResearchHeaderPill } from './research-status/index.ts'
import { researchTurnDefinition } from './research-status/research-turn.ts'
import { ResearchMilestoneCard } from './research-status/index.ts'
import { ResearchGraphTab } from './research-graph/index.ts'
import { ResearchFinalTab, ResearchFinalTitle } from './research-final/index.ts'
import { ResearchEvidenceTab, ResearchEvidenceTitle } from './research-evidence/index.ts'
import { ResearchTabMenuItem } from './sidebar/index.ts'
import { ResearchSessionHover, ResearchSessionLeading, ResearchSessionOpenFinalMenuItem } from './sidebar/index.ts'
import { registerResearchSidebar } from './sidebar/research-sidebar-wiring.ts'
import { registerPresetSurface } from './start-and-chrome/preset-surface.ts'
import { registerResearchCommands } from './start-and-chrome/research-commands.ts'
import { ResearchRefChip, registerResearchTriggers, researchReferenceRule } from './start-and-chrome/index.ts'
import { registerResearchShortcuts, shortcutSessionFromSnapshot } from './start-and-chrome/research-shortcuts.ts'
import { createDirectoryBrowse } from './start-and-chrome/directory-browse-wiring.ts'
import { StartCard, type StartCardInjected } from './start-and-chrome/index.ts'
import { ResearchInputPlaceholder } from './start-and-chrome/index.ts'
import { DefaultsButton, type DefaultsButtonInjected } from './defaults/index.ts'
import { DefaultsModal } from './defaults/index.ts'
import {
  createDefaultsModalStore,
  isDefaultsSnapshotInvalid,
  type SidebarDefaultsIndicator,
} from './contract/defaults-contract.ts'
import { createDefaultsStore } from './defaults/store.ts'
import { watchMethodLibraryMutations } from './defaults/watch-method-mutations.ts'
import {
  ResearchHubIcon,
  ResearchHubPanel,
  type HubMethodLibrarySlotProps,
} from './research-hub/index.ts'
import type { EmbeddedGraphTabSlotProps } from './contract/status-types.ts'
import { receiptRepairOutcomeOfResult, type ReceiptRepairFn } from './contract/receipt-repair.ts'
import { browserRunSource } from './contract/run-source-browser.ts'
import { SousaHeroBrand, SousaMark, SousaName } from './contract/BrandMark.tsx'
import { createFollow, followWithCleanEndRetry, hasUserMessage, watchCoach } from './contract/session-follow.ts'
import { createSessionStreamStore } from './contract/session-stream-store.ts'
import { createRunSessionStore } from './contract/run-session-store.ts'
import { createWorkspaceBoot } from './contract/workspace-boot.ts'
import { installCockpitStylePatches } from './contract/styles.ts'
import { duplicateFinalTabIds } from './contract/final-tab-dedupe.ts'
import { createWorkspaceFiles } from './contract/workspace-files.ts'
import { createFinalAvailabilityStore } from './contract/final-availability-store.ts'
import { installSessionNewOwnership, startSessionUnwrapped } from './contract/session-start-ownership.ts'
import { createCoachSessions } from './contract/coach-sessions.ts'
import { watchDelivery } from './contract/delivery-watch.ts'
import { createLeadPrompt } from './contract/lead-prompt.ts'
import {
  clientServiceGetterOf,
  clientSessionsOf,
  clientUiWorkspaceOf,
  clientWorkspacesOf,
  subscribeConnectionResetOf,
} from './contract/dsh-seam.ts'
import {
  CURRENT_SESSION_KEY, PRODUCT_WORKSPACE_KEY, buildStartResearchOptions, pickStartWorkspaceId, readCurrentSessionId,
  shouldForceNewResearchSession,
} from './contract/startup.ts'
import { closeSidebarTab, createHubNavControl, createRightbarNav } from './contract/rightbar-nav.ts'
import { isFinalAddress } from '../lib/run/bundle.ts'
import { interpretDefaultsCommandResult } from '../lib/events/research-references.ts'
import { isEvidenceAddress } from '../lib/run/evidence-card.ts'
import { foldLibrary, summaryOfEntry } from '../lib/method-library/library-fold.ts'
import { selectSessionResearchProjection } from '../lib/events/research-projection.ts'
import { defaultsButtonState, isDefaultsEditableBeforeCommit } from '../lib/workspace/research-defaults.ts'
import {
  EMPTY_SIDEBAR_HITL_SUMMARY,
  archivedSessionSetOf,
  normalizeWorkspacePath,
  pickWorkspaceAnchorSession,
  resolveEffectiveWorkspacePath,
  summarizePendingHitl,
  type SidebarHitlSummary,
} from './contract/cross-panel-state.ts'

/**
 * Client plugin 装配体：全量以 `scoped.effect` 注册驾驶舱页签、槽位、工具卡与监听器。
 * @param ctx - Cordis client plugin context.
 * @param inject - Service dependencies declared by the plugin entry.
 */
export function applyClient(ctx: ClientContext, inject: readonly string[]): void {
  ctx.inject(inject, (scoped) => {
    scoped.effect(() => scoped.locale.register('deepResearchPack', { zh, en }), 'deep-research-pack: dictionaries')
    const t = scoped.locale.bind('deepResearchPack')
    const layout = scoped.layout
    const remoteSession = scoped.remote.session
    const HUB_PANEL_ID = RESEARCH_HUB_PANEL_ID as MainPanelId
    const navRef: { exitFullscreen?: () => void } = {}
    const {
      registerHubLeaveGuard, canLeaveActivePanel, backToChat, closePanelUnchecked, openHub, toggleHub,
    } = createHubNavControl(layout, HUB_PANEL_ID, { onBackToChat: () => { navRef.exitFullscreen?.() } })
    const rawFollow = createFollow({
      session: { follow: (input, signal) => remoteSession.follow({ address: input.address as never }, signal) },
    })
    const streamStore = createSessionStreamStore(rawFollow, {
      subscribeConnectionReset: listener => subscribeConnectionResetOf(scoped, listener),
    })
    const follow = streamStore.follow
    scoped.effect(() => () => { streamStore.dispose() }, 'deep-research-pack: session stream store')
    const runSessionStore = createRunSessionStore()
    scoped.effect(() => () => { runSessionStore.dispose() }, 'deep-research-pack: run session store')
    // BUG-644：browse 宿主没有 native 文件框；包内目录浏览弹窗只在 pick 以「能力不可用」失败时接手。
    const directoryBrowse = createDirectoryBrowse(scoped, 'deep-research-pack: directory browse dialog')
    const boot = createWorkspaceBoot({
      workspaces: clientWorkspacesOf(scoped),
      sessions: clientSessionsOf(scoped),
      uiWorkspace: clientUiWorkspaceOf(scoped),
      storage: localStorage,
      ...(directoryBrowse.browse !== undefined ? { browse: directoryBrowse.browse } : {}),
      pickTimeoutMessage: t('workspacePickTimeout'),
    })
    const { chooseWorkspace, ensureProductWorkspace, workspaceOf } = boot
    const workspaceFiles = scoped.remote.workspaceFiles
    const clientSessions = clientSessionsOf(scoped)
    const workspaceFileRootOf = (sessionId: SessionId): string | undefined =>
      listedWorkingDirectory(clientSessions.list.getSnapshot(), sessionId) ?? workspaceOf(sessionId)?.path
    const { listDir, readLibrary, readPreview, readText: readFile } = createWorkspaceFiles(workspaceFiles, workspaceFileRootOf)
    const defaultsStore = createDefaultsStore({
      readText: readFile,
      listDir,
      readLibrary,
      execute: async (sessionId, line) => {
        const result = await scoped.remote.commands.execute(sessionId, line, [])
        if (!result.ok) return result
        if (result.value === undefined) return { ok: false, error: 'command returned no execution' }
        return { ok: true, value: result.value }
      },
    })
    scoped.effect(() => () => { defaultsStore.dispose() }, 'deep-research-pack: project defaults store')
    const repairReceipt: ReceiptRepairFn = async (sessionId, bundleRel) => {
      try {
        const result = await scoped.remote.commands.execute(sessionId, `/research-repair-receipt ${bundleRel}`, [])
        return receiptRepairOutcomeOfResult(result)
      } catch (error) {
        return { kind: 'failed', detail: error instanceof Error ? error.message : String(error) }
      }
    }

    const { sendInstruction } = createLeadPrompt({ prompt: (input, signal) => remoteSession.prompt(input as never, signal) }, t)
    const { ensureCoachSession, sendCoach, migrateKnownCoachTitles } = createCoachSessions(
      clientServiceGetterOf(scoped),
      {
        rename: input => remoteSession.rename(input),
        prompt: (input, signal) => remoteSession.prompt(input as never, signal),
      },
      t,
    )
    scoped.effect(
      () => scoped.locale.subscribe(() => { void migrateKnownCoachTitles() }),
      'deep-research-pack: method-editor title locale sync',
    )

    // ── 右栏页签类型注册（V5.5：收口为研究状态 [含推理脉络切换] / 终稿 / 证据卡，官方引导页替代指南针） ──
    scoped.effect(() => scoped.sidebarRightTabs.register({
      id: RESEARCH_TAB_KEY,
      kind: RESEARCH_STATUS_TAB_KIND,
      priority: 'extension',
      title: () => (typeof window !== 'undefined' && window.innerWidth < 480 ? t('tabStatusShort') : t('tabStatus')),
      guide: [{ id: RESEARCH_TAB_KEY, order: 1, title: () => t('tabStatus'), description: () => t('tabStatusGuide'), icon: IconGaugeOutlineRegular }],
    }), 'deep-research-pack: research-status tab type')

    scoped.effect(() => scoped.sidebarRightTabs.register({
      id: RESEARCH_FINAL_TAB_KEY,
      kind: RESEARCH_FINAL_KIND,
      patterns: [RESEARCH_FINAL_PATTERN, RESEARCH_FINAL_PATTERN_BRIEF, RESEARCH_FINAL_PATTERN_LEDGER, RESEARCH_FINAL_PATTERN_READER],
      priority: 'extension',
      canOpen: isFinalAddress,
      title: () => t('tabFinal'),
    }), 'deep-research-pack: research-final tab type')

    // BUG-735：文件树 final.md 与 openFinal(final/vN.md) contentId 不同，宿主不会合并；按 run 去重。
    scoped.effect(() => {
      const source = scoped.sidebarRight.openTabs
      const dedupe = (): void => {
        for (const tabId of duplicateFinalTabIds(source.getSnapshot())) {
          try { closeSidebarTab(scoped.sidebarRight, tabId) } catch { /* @silent-catch: 页签已关闭或不可关闭，勿阻断其它去重 */ }
        }
      }
      const off = source.subscribe(dedupe)
      dedupe()
      return () => { off() }
    }, 'deep-research-pack: dedupe final tabs per run')

    scoped.effect(() => scoped.sidebarRightTabs.register({
      id: RESEARCH_EVIDENCE_TAB_KEY,
      kind: RESEARCH_EVIDENCE_KIND,
      patterns: [RESEARCH_EVIDENCE_PATTERN],
      priority: 'extension',
      canOpen: isEvidenceAddress,
      title: () => t('tabEvidence'),
    }), 'deep-research-pack: research-evidence tab type')

    // ── 样式补丁（严格有界、零主输入框隐藏 hack） ──
    scoped.effect(() => installCockpitStylePatches(), 'deep-research-pack: cockpit page style patches')

    // ── 品牌槽（Sousa） ──
    scoped.effect(() => scoped.slots.inject(RESEARCH_BRAND_MARK_SLOT, () => [
      scoped.slots.register({ name: RESEARCH_BRAND_MARK_SLOT, priority: -1 }, SousaMark),
    ]), 'deep-research-pack: sousa brand mark')
    scoped.effect(() => scoped.slots.inject(RESEARCH_BRAND_NAME_SLOT, () => [
      scoped.slots.register({ name: RESEARCH_BRAND_NAME_SLOT, priority: -1, locale: 'deepResearchPack' }, SousaName),
    ]), 'deep-research-pack: sousa brand name')
    scoped.effect(() => scoped.slots.inject(RESEARCH_HERO_BRAND_MARK_SLOT, () => [
      scoped.slots.register({ name: RESEARCH_HERO_BRAND_MARK_SLOT, priority: -1, locale: 'deepResearchPack' }, SousaHeroBrand),
    ]), 'deep-research-pack: sousa hero brand mark')

    // ── 导航与资源打开闭包 ──
    const runSource = (sessionId: SessionId) => browserRunSource(workspaceFiles, sessionId, () => workspaceFileRootOf(sessionId))
    // BUG-772：「终稿此刻能不能打开」= 跨面板同一条事实。唯一探测点走 DSH 原生 workspaceFiles
    // （宿主是文件系统唯一权威），胶囊/书架/行菜单/状态页/右栏引导页只消费它，谁都不再各自读
    // 事件或读回执；终稿页签不走这条事实（它按地址读盘，失败态给「回到会话」出口）。
    const finalAvailability = createFinalAvailabilityStore({ runSource })
    scoped.effect(() => () => { finalAvailability.dispose() }, 'deep-research-pack: final availability store')
    scoped.effect(() => scoped.slots.inject(RESEARCH_GUIDE_SLOT, () => scoped.slots.register({
      name: RESEARCH_GUIDE_SLOT,
      priority: -1,
      select: () => true,
      locale: 'deepResearchPack',
      inject: () => ({ finalAvailability }),
    }, ResearchGuideTab)), 'deep-research-pack: research guide tab replacement')
    const uiWorkspaceNav = clientUiWorkspaceOf(scoped)
    const {
      openFinal, openEvidence, openSession: rawOpenSession, openMember,
      revealStatusTab, revealGraphTab, requestedStatusView, openSessionFinal: rawOpenSessionFinal,
      toggleRightFullscreen, dispose: disposeRightbarNav,
    } = createRightbarNav(scoped.sidebarRight, uiWorkspaceNav, backToChat, () => canLeaveActivePanel())
    const openSession = (sessionId: SessionId): void => { if (canLeaveActivePanel()) rawOpenSession(sessionId) }
    // V6.0 S1：点开报告只「选中 + 显示」——右栏并排打开，布局不动；宽幕精读由用户点「专注阅读」进入。
    const openSessionFinal = (sessionId: SessionId, path: string): void => {
      if (canLeaveActivePanel()) rawOpenSessionFinal(sessionId, path)
    }
    navRef.exitFullscreen = () => {
      if (typeof document !== 'undefined' && document.querySelector('[data-sidebar-right-panel="fullscreen"]') !== null) {
        toggleRightFullscreen()
      }
    }
    scoped.effect(() => disposeRightbarNav, 'deep-research-pack: pending rightbar navigation cleanup')

    const sidebarRef: { getWorkspacePath?: () => string | null } = {}
    const startResearch = async (prompt?: string, preferredCwd?: string): Promise<void> => {
      if (!canLeaveActivePanel()) return
      const uiWs = clientUiWorkspaceOf(scoped)
      const snap = clientWorkspacesOf(scoped).list.getSnapshot()
      const savedId = typeof localStorage !== 'undefined' ? localStorage.getItem(PRODUCT_WORKSPACE_KEY) : null
      const activeSid = scoped.sidebarRight.mounted.getSnapshot()
        ?? (readCurrentSessionId(typeof localStorage !== 'undefined' ? localStorage.getItem(CURRENT_SESSION_KEY) : null) as SessionId | null)
      const activeWorkspaceId = activeSid ? workspaceOf(activeSid)?.workspaceId : undefined
      const selectedPath = preferredCwd ?? sidebarRef.getWorkspacePath?.() ?? undefined
      const currentWsId = selectedPath === undefined
        ? activeWorkspaceId
        : snap.items.some(item => item.workspaceId === activeWorkspaceId && item.path === selectedPath)
          ? activeWorkspaceId
          : snap.items.find(item => item.path === selectedPath)?.workspaceId
      closePanelUnchecked()
      const targetWorkspaceId = pickStartWorkspaceId(snap.items, currentWsId, savedId)
      // BUG-737：新研究不得复用/改写内部 method-coach 会话；活动会话是 coach 时显式建新会话。
      if (prompt === undefined && targetWorkspaceId !== undefined && shouldForceNewResearchSession(activeSid)) {
        try {
          const created = await remoteSession.create({ workspaceId: targetWorkspaceId as never, agentPreset: 'lead' })
          if (created.ok) {
            rawOpenSession(created.value.sessionId)
            return
          }
        } catch { /* @silent-catch: 建新会话失败时回落原生 startSession（至少保持可用） */ }
      }
      startSessionUnwrapped(uiWs, targetWorkspaceId, buildStartResearchOptions(prompt))
    }

    const sessionsController = clientSessionsOf(scoped)
    const defaultsModal = createDefaultsModalStore()
    const readStoredSessionId = (): string | null =>
      (typeof localStorage !== 'undefined' ? readCurrentSessionId(localStorage.getItem(CURRENT_SESSION_KEY)) : null)

    const readArchivedSessionSet = (wsSnap: unknown): ReadonlySet<string> => {
      if (wsSnap === null || typeof wsSnap !== 'object') return new Set<string>()
      const rawArchived: unknown = Reflect.get(wsSnap, 'archivedSessionIds')
      return archivedSessionSetOf(
        Array.isArray(rawArchived) ? { archivedSessionIds: rawArchived.filter((item): item is string => typeof item === 'string') } : undefined,
      )
    }

    const resolveActiveWorkspaceAnchorSession = (): SessionId | null => {
      const snap = sessionsController.list.getSnapshot()
      const wsSnap = clientWorkspacesOf(scoped).list.getSnapshot()
      const archivedSet = readArchivedSessionSet(wsSnap)
      const targetWorkspaceCwd = normalizeWorkspacePath(
        resolveEffectiveWorkspacePath(sidebarRef.getWorkspacePath?.() ?? null, wsSnap.items),
      )
      return pickWorkspaceAnchorSession({
        sessions: snap,
        archivedSet,
        targetWorkspaceCwd,
        storedSessionId: readStoredSessionId(),
        preferredSessionId: scoped.sidebarRight.mounted.getSnapshot() ?? null,
      })
    }

    // 红框「开题默认」尾标观测源：消费与 DefaultsButton 同源的 defaultsStore，纯自动态静默无尾标。
    const defaultsSummaryListeners = new Set<() => void>()
    let defaultsSummaryCurrent: SidebarDefaultsIndicator = { kind: 'auto', count: 0, modalOpen: false }
    let lastDefaultsRefreshedSid: SessionId | null = null
    const computeDefaultsSummary = (): SidebarDefaultsIndicator => {
      const modal = defaultsModal.getSnapshot()
      const modalOpen = modal.open && modal.scope === 'workspace-global'
      const sid = resolveActiveWorkspaceAnchorSession()
      if (sid === null) return { kind: 'auto', count: 0, modalOpen }
      const snap = defaultsStore.getSnapshot(sid)
      if (isDefaultsSnapshotInvalid(snap)) return { kind: 'invalid', count: 0, modalOpen }
      if (snap.phase === 'loading') return { kind: 'auto', count: 0, modalOpen }
      const btn = defaultsButtonState({ value: snap.value, methodDefault: snap.methodDefault, problems: snap.problems })
      if (btn.kind === 'count' && btn.count > 0) return { kind: 'active', count: btn.count, modalOpen }
      return { kind: 'auto', count: 0, modalOpen }
    }
    const syncDefaultsSummary = (): void => {
      const sid = resolveActiveWorkspaceAnchorSession()
      if (sid === null) {
        lastDefaultsRefreshedSid = null
      } else if (sid !== lastDefaultsRefreshedSid) {
        lastDefaultsRefreshedSid = sid
        void defaultsStore.refresh(sid)
      }
      const next = computeDefaultsSummary()
      if (
        next.kind === defaultsSummaryCurrent.kind
        && next.count === defaultsSummaryCurrent.count
        && next.modalOpen === defaultsSummaryCurrent.modalOpen
      ) return
      defaultsSummaryCurrent = next
      for (const listener of defaultsSummaryListeners) listener()
    }
    const defaultsSummaryObservable = {
      getSnapshot: () => defaultsSummaryCurrent,
      subscribe: (listener: () => void) => {
        defaultsSummaryListeners.add(listener)
        return () => { defaultsSummaryListeners.delete(listener) }
      },
    }

    // 方案 3A：左栏收起态与顶栏重开钮的全局 HITL 待确认感知源（零本地脏状态，直读投影 + 归档集合）。
    const hitlSummaryListeners = new Set<() => void>()
    let hitlSummaryCurrent: SidebarHitlSummary = EMPTY_SIDEBAR_HITL_SUMMARY
    const syncHitlSummary = (): void => {
      const wsSnap = clientWorkspacesOf(scoped).list.getSnapshot()
      const archivedIds = readArchivedSessionSet(wsSnap)
      const next = summarizePendingHitl(sessionsController.list.getSnapshot(), archivedIds)
      if (next.count === hitlSummaryCurrent.count && next.latestTitle === hitlSummaryCurrent.latestTitle) return
      hitlSummaryCurrent = next
      for (const listener of hitlSummaryListeners) listener()
    }
    const hitlSummaryObservable = {
      getSnapshot: () => hitlSummaryCurrent,
      subscribe: (listener: () => void) => {
        hitlSummaryListeners.add(listener)
        return () => { hitlSummaryListeners.delete(listener) }
      },
    }

    const openGlobalDefaults = (): void => {
      const sid = resolveActiveWorkspaceAnchorSession()
      defaultsModal.open(sid, { scope: 'workspace-global' })
    }

    const sidebarWiring = registerResearchSidebar(scoped, {
      startResearch: (preferredCwd?: string, prompt?: string) => { void startResearch(prompt, preferredCwd) },
      openSession,
      openSessionFinal,
      backToChat,
      renameSession: async (sessionId, title) => {
        const result = await remoteSession.rename({ sessionId, title })
        if (!result.ok) throw new Error(result.error.message)
      },
      ensureSessionReady: async (sessionId) => {
        if (typeof sessionsController.using !== 'function') return
        await sessionsController.using(sessionId, { source: 'workspaceOperation' }, () => Promise.resolve())
      },
      sendInstruction,
      chooseWorkspace,
      canLeaveActivePanel: () => canLeaveActivePanel(),
      finalAvailability,
      repairReceipt,
      openDefaults: openGlobalDefaults,
      defaultsSummary: defaultsSummaryObservable,
      hitlSummary: hitlSummaryObservable,
      runSource,
      openStatus: (expectedSessionId?: SessionId) => { revealStatusTab(expectedSessionId) },
      onResumeOrphan: (orphanRun) => {
        void startResearch(
          t('hubResumeOrphanPrompt', { rootPath: orphanRun.rootPath, title: orphanRun.title }),
          orphanRun.workspacePath ?? sidebarRef.getWorkspacePath?.() ?? undefined,
        )
      },
      readStoredSessionId,
      t,
    })
    const getSidebarWorkspacePath = (): string | null => sidebarWiring.selectedWorkspacePath.getSnapshot()
    sidebarRef.getWorkspacePath = getSidebarWorkspacePath

    scoped.effect(() => {
      const syncBoth = (): void => {
        syncDefaultsSummary()
        syncHitlSummary()
      }
      const offStore = defaultsStore.subscribe(syncDefaultsSummary)
      const offModal = defaultsModal.subscribe(syncDefaultsSummary)
      const offSessions = sessionsController.list.subscribe(syncBoth)
      const offWs = sidebarWiring.selectedWorkspacePath.subscribe(syncDefaultsSummary)
      const offMounted = scoped.sidebarRight.mounted.subscribe(syncDefaultsSummary)
      const wsListObs = clientWorkspacesOf(scoped).list
      const offWsList = typeof wsListObs.subscribe === 'function' ? wsListObs.subscribe(syncBoth) : () => {}
      syncBoth()
      return () => {
        offStore()
        offModal()
        offSessions()
        offWs()
        offMounted()
        offWsList()
        defaultsSummaryCurrent = { kind: 'auto', count: 0, modalOpen: false }
        hitlSummaryCurrent = EMPTY_SIDEBAR_HITL_SUMMARY
        defaultsSummaryListeners.clear()
        hitlSummaryListeners.clear()
      }
    }, 'deep-research-pack: sidebar summary sync')

    // BUG-646：原生命令无法注册同名命令——把 `session.new` 的执行体（裸 `startSession()`）收归研究侧。
    scoped.effect(() => installSessionNewOwnership(clientUiWorkspaceOf(scoped), () => {
      void startResearch(undefined, getSidebarWorkspacePath() ?? undefined)
    }), 'deep-research-pack: native session.new ownership')
    scoped.effect(() => scoped.slots.inject(RESEARCH_SHELL_OVERLAY_SLOT, () => scoped.slots.register({
      name: RESEARCH_SHELL_OVERLAY_SLOT,
      id: RESEARCH_DEFAULTS_MODAL_ID,
      order: 35,
      locale: 'deepResearchPack',
      inject: () => ({
        modalStore: defaultsModal,
        defaultsStore,
        sessions: sessionsController.list,
        onOpenMethodLibrary: (targetSessionId?: SessionId) => {
          const targetCwd = targetSessionId !== undefined ? (workspaceOf(targetSessionId)?.path ?? null) : null
          if (targetCwd !== null) sidebarWiring.setSelectedWorkspacePath(targetCwd)
          openHub()
        },
        onStartResearch: () => { void startResearch(undefined, getSidebarWorkspacePath() ?? undefined) },
      }),
    }, DefaultsModal)), 'deep-research-pack: kickoff defaults modal')

    // ── Composer / 首屏 / 左栏会话行槽位 ──
    scoped.effect(() => scoped.slots.inject(RESEARCH_INPUT_PLACEHOLDER_SLOT, () => scoped.slots.register({
      name: RESEARCH_INPUT_PLACEHOLDER_SLOT,
      priority: -1,
      select: () => true,
      locale: 'deepResearchPack',
    }, ResearchInputPlaceholder)), 'deep-research-pack: research composer placeholder')

    scoped.effect(() => scoped.slots.inject(RESEARCH_DEFAULTS_SLOT, () => scoped.slots.register({
      name: RESEARCH_DEFAULTS_SLOT,
      id: RESEARCH_DEFAULTS_BUTTON_ID,
      order: 20,
      locale: 'deepResearchPack',
      inject: (sessionId: SessionId): DefaultsButtonInjected => ({
        sessionId,
        store: defaultsStore,
        sessions: sessionsController.list,
        openConfig: () => { defaultsModal.open(sessionId) },
      }),
    }, DefaultsButton)), 'deep-research-pack: project defaults button')

    // 方案 3A：空白首屏回归纯起题画布（左栏承载全部存量研究与档案，不再挂载首屏收件台与最近研究条）。
    scoped.effect(() => scoped.slots.inject(RESEARCH_START_DOCK_SLOT, () => scoped.slots.register({
      name: RESEARCH_START_DOCK_SLOT,
      id: 'deep-research-start',
      order: 5,
      locale: 'deepResearchPack',
      inject: (sessionId: SessionId): StartCardInjected => {
        const workspace = workspaceOf(sessionId)
        return {
          sessionId,
          workspacePath: workspace?.path ?? null,
          hasUserMessage: (targetSessionId: SessionId) => hasUserMessage(follow, targetSessionId),
          chooseWorkspace,
        }
      },
    }, StartCard)), 'deep-research-pack: start card')

    scoped.effect(() => scoped.slots.inject(RESEARCH_SESSION_ROW_LEADING_SLOT, () => scoped.slots.register({
      name: RESEARCH_SESSION_ROW_LEADING_SLOT,
      id: RESEARCH_SESSION_ROW_LEADING_ID,
      order: 10,
      locale: 'deepResearchPack',
      inject: () => ({ finalAvailability }),
    }, ResearchSessionLeading)), 'deep-research-pack: session row leading status')

    scoped.effect(() => scoped.slots.inject(RESEARCH_SESSION_ROW_HOVER_SLOT, () => scoped.slots.register({
      name: RESEARCH_SESSION_ROW_HOVER_SLOT,
      id: RESEARCH_SESSION_ROW_HOVER_ID,
      order: 10,
      locale: 'deepResearchPack',
      inject: () => ({ finalAvailability }),
    }, ResearchSessionHover)), 'deep-research-pack: session row hover summary')

    scoped.effect(() => scoped.slots.inject(RESEARCH_SESSION_MENU_ITEM_SLOT, () => scoped.slots.register({
      name: RESEARCH_SESSION_MENU_ITEM_SLOT,
      id: RESEARCH_SESSION_MENU_OPEN_FINAL_ID,
      order: 150,
      locale: 'deepResearchPack',
      inject: () => ({ openSessionFinal, finalAvailability }),
    }, ResearchSessionOpenFinalMenuItem)), 'deep-research-pack: session menu open final')

    registerPresetSurface(scoped)
    // ── 右栏页签体与活标题 ──
    const renderGraphTab = ({
      runtimeProps, onRegisterRefresh, focusNodeId, focusRevision, delivered,
    }: EmbeddedGraphTabSlotProps) => createElement(ResearchGraphTab, {
      ...runtimeProps,
      runSource,
      follow,
      runSessionStore,
      embedded: true,
      onRegisterRefresh,
      openOwner: openMember,
      toggleFullscreen: toggleRightFullscreen,
      focusNodeId,
      focusRevision,
      delivered: delivered === true,
    })

    scoped.effect(() => scoped.slots.inject(RESEARCH_PANE_SLOT, () => [
      scoped.slots.register(
        {
          name: RESEARCH_PANE_SLOT,
          key: RESEARCH_TAB_KEY,
          locale: 'deepResearchPack',
          inject: () => ({
            follow,
            runSessionStore,
            runSource,
            revealStatusTab: (opts?: { readonly avoidFullscreenOcclusion?: boolean }) => { revealStatusTab(undefined, opts) },
            openFinal,
            openEvidence,
            openMember,
            toggleFullscreen: toggleRightFullscreen,
            requestedView: requestedStatusView,
            defaultsStore,
            openDefaults: (sid: SessionId) => { defaultsModal.open(sid) },
            finalAvailability,
            repairReceipt,
            renderGraphTab,
          }),
        },
        ResearchStatusTab,
      ),
      scoped.slots.register(
        {
          name: RESEARCH_PANE_SLOT,
          key: RESEARCH_FINAL_TAB_KEY,
          locale: 'deepResearchPack',
          inject: () => ({
            runSource,
            // BUG-885：V6.0 S4 全屏阅读的 HITL 提示条依赖 follow；此处漏注时生产永不渲染（单测手传掩盖了它）。
            follow,
            runSessionStore,
            openStatus: (opts?: { readonly preferNewPane?: boolean }) => { revealStatusTab(undefined, opts) },
            // V6.0 S3：终稿工具栏「过程」直达推理脉络（好奇心重的用户不用再多点一下）。
            openProcess: () => { revealGraphTab() },
            toggleFullscreen: toggleRightFullscreen,
            backToChat,
          }),
        },
        ResearchFinalTab,
      ),
      scoped.slots.register(
        {
          name: RESEARCH_PANE_SLOT,
          key: RESEARCH_EVIDENCE_TAB_KEY,
          locale: 'deepResearchPack',
          inject: () => ({ runSource, toggleFullscreen: toggleRightFullscreen }),
        },
        ResearchEvidenceTab,
      ),
    ]), 'deep-research-pack: research-pane tabs')

    scoped.effect(() => scoped.slots.inject(RESEARCH_TITLE_SLOT, () => [
      scoped.slots.register(
        { name: RESEARCH_TITLE_SLOT, key: RESEARCH_TAB_KEY, locale: 'deepResearchPack', inject: () => ({ follow, runSessionStore }) },
        ResearchStatusTitle,
      ),
      // BUG-1236：vendor 的 tab.title 是创建时快照——终稿/证据页签也用 title slot 让 live locale 切换后标题跟随。
      scoped.slots.register(
        { name: RESEARCH_TITLE_SLOT, key: RESEARCH_FINAL_TAB_KEY, locale: 'deepResearchPack', inject: () => ({ follow, runSessionStore }) },
        ResearchFinalTitle,
      ),
      scoped.slots.register(
        { name: RESEARCH_TITLE_SLOT, key: RESEARCH_EVIDENCE_TAB_KEY, locale: 'deepResearchPack' },
        ResearchEvidenceTitle,
      ),
    ]), 'deep-research-pack: research tab live titles')

    // ── 全局「研究工作台（Research Hub）」与 Method Editor Portal ──
    const refreshWorkspaceDefaults = (sourceSessionId: SessionId): void => {
      const sourceCwd = workspaceOf(sourceSessionId)?.path
      const targets = new Set<SessionId>([sourceSessionId])
      if (sourceCwd !== undefined) {
        for (const cachedSid of defaultsStore.cachedSessionIds()) {
          if (workspaceOf(cachedSid)?.path === sourceCwd) targets.add(cachedSid)
        }
      }
      for (const targetSid of targets) {
        void defaultsStore.refresh(targetSid, { force: true })
      }
    }

    const methodLibrary = {
      readLibrary,
      ensureCoach: ensureCoachSession,
      sendCoach,
      watchCoach: (sessionId: SessionId, signal: AbortSignal, onEvent: Parameters<typeof watchCoach>[3], onReady: () => void) =>
        watchCoach((target, s) => followWithCleanEndRetry(follow, target, s), sessionId, signal, onEvent, onReady),
      listDir: (sessionId: SessionId, path: string, signal: AbortSignal) => listDir(sessionId, path, signal),
      readPreview: (sessionId: SessionId, path: string, signal: AbortSignal) => readPreview(sessionId, path, signal),
      onLibraryMutated: refreshWorkspaceDefaults,
    }

    const renderMethodLibrary = ({
      sessionId, t: slotT, registerLeaveGuard, onOpenLensesReference, onStartWithMethod, hideTitle,
    }: HubMethodLibrarySlotProps) =>
      createElement(MethodLibraryView, {
        sessionId, t: slotT, ...methodLibrary, registerLeaveGuard, onOpenLensesReference, onStartWithMethod, hideTitle,
      })

    scoped.effect(() => scoped.slots.inject(RESEARCH_HUB_PANEL_SLOT, () => scoped.slots.register({
      name: RESEARCH_HUB_PANEL_SLOT,
      id: RESEARCH_HUB_PANEL_ID,
      order: 15,
      locale: 'deepResearchPack',
      label: () => t('hubPanelLabel'),
    }, ResearchHubIcon)), 'deep-research-pack: research hub sidebar entry')

    scoped.effect(() => scoped.slots.inject(RESEARCH_HUB_MAIN_SLOT, () => scoped.slots.register({
      name: RESEARCH_HUB_MAIN_SLOT,
      key: RESEARCH_HUB_PANEL_ID,
      locale: 'deepResearchPack',
      inject: () => ({
        renderMethodLibrary,
        backToChat: closePanelUnchecked,
        startResearch: (prompt?: string, preferredCwd?: string) => { void startResearch(prompt, preferredCwd) },
        chooseWorkspace,
        readStoredSessionId,
        registerLeaveGuard: registerHubLeaveGuard,
        selectedWorkspacePath: sidebarWiring.selectedWorkspacePath,
      }),
    }, ResearchHubPanel)), 'deep-research-pack: research hub main panel')

    scoped.effect(() => scoped.slots.inject(RESEARCH_TAB_MENU_ITEM_SLOT, () => scoped.slots.register({
      name: RESEARCH_TAB_MENU_ITEM_SLOT,
      id: RESEARCH_TAB_MENU_HUB_ID,
      order: 20,
      locale: 'deepResearchPack',
      inject: () => ({ openHub }),
    }, ResearchTabMenuItem)), 'deep-research-pack: right-tab menu open-hub item')

    scoped.effect(() => scoped.slots.inject(METHOD_COACH_PORTAL, () => scoped.slots.register({
      name: METHOD_COACH_PORTAL,
      id: METHOD_COACH_PORTAL_ID,
      order: 100,
      children: { [METHOD_COACH_CHAT]: { kind: 'single', scope: 'session' } },
    }, MethodCoachPortal)), 'deep-research-pack: method-coach portal')
    scoped.effect(() => scoped.slots.inject(METHOD_COACH_CHAT, () => scoped.slots.register({
      name: METHOD_COACH_CHAT,
    }, CoachChat)), 'deep-research-pack: method-coach chat slot')

    // ── 工具卡、顶栏胶囊、回合里程碑与交付监听 ──
    for (const key of METHOD_LIBRARY_TOOL_KEYS) {
      scoped.effect(() => scoped.slots.inject(RESEARCH_TOOLVIEW_SLOT, () =>
        scoped.slots.register({
          name: RESEARCH_TOOLVIEW_SLOT, key, priority: -1, locale: 'deepResearchPack',
        }, MethodLibraryToolCard)), `deep-research-pack: toolview ${key}`)
    }
    for (const key of RESEARCH_TOOL_KEYS) {
      scoped.effect(() => scoped.slots.inject(RESEARCH_TOOLVIEW_SLOT, () =>
        scoped.slots.register({
          name: RESEARCH_TOOLVIEW_SLOT, key, priority: -1, locale: 'deepResearchPack', inject: () => ({ openMember }),
        }, ResearchToolCard)), `deep-research-pack: toolview ${key}`)
    }

    scoped.effect(() => scoped.uiConversation.userText.register(researchReferenceRule), 'deep-research-pack: user-text research ref rule')
    scoped.effect(() => scoped.slots.inject(RESEARCH_USER_TEXT_NODE_SLOT, () => scoped.slots.register({
      name: RESEARCH_USER_TEXT_NODE_SLOT,
      key: RESEARCH_USER_TEXT_NODE_KEY,
      priority: 90,
      locale: 'deepResearchPack',
      inject: () => ({ openEvidence, openGraph: revealGraphTab }),
    }, ResearchRefChip)), 'deep-research-pack: user-text research ref chip')

    registerResearchCommands(scoped, {
      t,
      defaultsStore,
      openHub,
      openDefaults: (sessionId) => {
        const snap = sessionsController.list.getSnapshot()
        const projection = selectSessionResearchProjection(snap, sessionId)
        if (isDefaultsEditableBeforeCommit(projection)) defaultsModal.open(sessionId, { scope: 'kickoff-capsule' })
        else defaultsModal.open(sessionId, { scope: 'workspace-global' })
      },
      readLibrary: async (sessionId, signal) => {
        const res = await readLibrary(sessionId, 'method-library.md', signal)
        if (res.kind !== 'ok') return { state: res.kind }
        return {
          state: 'ok',
          entries: foldLibrary(res.text).map(entry => ({
            name: entry.name,
            summary: summaryOfEntry(entry, 80) ?? '',
          })),
        }
      },
      executeDefaultsCommand: async (sessionId, line) => interpretDefaultsCommandResult(
        await scoped.remote.commands.execute(sessionId, line, []),
      ),
    })
    registerResearchTriggers(scoped, { t, runSource, openEvidence, openGraph: revealGraphTab })
    const shortcutSessionId = (): SessionId | undefined => shortcutSessionFromSnapshot(
      scoped.sidebarRight.mounted.getSnapshot(),
      sessionsController.list.getSnapshot(),
      typeof localStorage !== 'undefined' ? (readCurrentSessionId(localStorage.getItem(CURRENT_SESSION_KEY)) as SessionId | null) ?? undefined : undefined,
    )
    registerResearchShortcuts(scoped, {
      t,
      openHub: () => { toggleHub() },
      hasActiveSession: () => shortcutSessionId() !== undefined,
      openStatus: () => { const sid = shortcutSessionId(); if (sid !== undefined && backToChat()) revealStatusTab(sid) },
      openGraph: () => { const sid = shortcutSessionId(); if (sid !== undefined && backToChat()) revealGraphTab(undefined, sid) },
    })

    scoped.effect(() => scoped.slots.inject(RESEARCH_HEADER_PILL_SLOT, () => scoped.slots.register({
      name: RESEARCH_HEADER_PILL_SLOT,
      id: RESEARCH_HEADER_PILL_ID,
      order: 15,
      locale: 'deepResearchPack',
      inject: () => ({
        follow,
        runSessionStore,
        openStatus: (expectedSessionId?: SessionId) => { revealStatusTab(expectedSessionId) },
        openFinal,
        runSource,
        finalAvailability,
      }),
    }, ResearchHeaderPill)), 'deep-research-pack: research header pill')

    scoped.effect(() => scoped.uiConversation.events.register(researchTurnDefinition), 'deep-research-pack: milestone turn definition')

    scoped.effect(() => scoped.slots.inject(RESEARCH_TURN_TAIL_SLOT, () => scoped.slots.register({
      name: RESEARCH_TURN_TAIL_SLOT,
      id: RESEARCH_TURN_TAIL_ID,
      order: 20,
      locale: 'deepResearchPack',
      inject: () => ({ openStatus: () => { revealStatusTab() }, openFinal }),
    }, ResearchMilestoneCard)), 'deep-research-pack: turn tail milestone card')

    const isObserverOnlySession = (sessionId: SessionId): boolean => {
      const row = sessionsController.list.getSnapshot().byId[sessionId]
      return row?.origin === SUBAGENT_ORIGIN_KEY
    }
    scoped.effect(() => watchMethodLibraryMutations({
      follow,
      mounted: scoped.sidebarRight.mounted,
      isObserverOnly: isObserverOnlySession,
      onMutated: refreshWorkspaceDefaults,
    }), 'deep-research-pack: method-library defaults refresh watcher')

    scoped.effect(() => watchDelivery({
      follow,
      openFinal,
      mounted: scoped.sidebarRight.mounted,
      cwdOf: sessionId => workspaceOf(sessionId)?.path,
      // BUG-653：队员子会话不是研究锚点——不给它开交付流（裸子会话 id 会被 host 守卫拒）。
      isObserverOnly: isObserverOnlySession,
    }), 'deep-research-pack: final delivery watcher')

    scoped.effect(() => {
      const controller = new AbortController()
      void ensureProductWorkspace(controller.signal)
      return () => { controller.abort() }
    }, 'deep-research-pack: product workspace boot')
  })
}
