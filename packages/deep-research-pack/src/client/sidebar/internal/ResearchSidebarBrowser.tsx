/**
 * ResearchSidebarBrowser.tsx —— 面向管理者的左侧栏「参谋台」（`sidebar.workspaces` 单槽 `priority: -1`）。
 *
 * 严格遵循 DSH 原生能力优先与 `SlotCore` 单声明铁律：
 *   - 保持上游 `ui-workspace` 启用，本组件**不重复声明** `ui-workspace` 的 5 个子槽；
 *   - 数据 100% 消费原生 `useSessions` + `useWorkspaces` + `usePanelInfo` + Host `researchRun` 投影；
 *   - 操作 100% 直调原生服务（`openSession` / `openSessionFinal` / `pinSession` / `archiveSession` /
 *     `renameSession` / `chooseWorkspace` / `promoteSession`）；
 *   - 保留 `data-row-key="session:<id>"` 与 `data-row-key="overflow:other-chats"` 主锚。
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  IconCloseOutlineRegular,
  IconFolderOpenOutlineRegular,
  IconSearchOutlineRegular,
  Toast,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  selectSessionResearchProjection,
} from '../../../lib/events/research-projection.ts'
import type { RunSessionMatch } from '../../../lib/events/research-projection.ts'
import { activeWorkerCountOf } from '../../../lib/events/run-activity.ts'
import type { RunSource } from '../../../lib/run/bundle.ts'
import { partitionSidebarArchives, type SidebarArchiveItem } from '../../../lib/workspace/runs-catalog.ts'
import { readWorkspacesPhase, toResearchSessionsSnapshot } from '../../contract/dsh-seam.ts'
import { asRecord } from '../../../lib/shared/text-fold.ts'
import { partitionSidebarSessions } from '../../../lib/workspace/sidebar-partition.ts'
import {
  archivedSessionSetOf,
  deliveredPathOf,
  normalizeWorkspacePath,
  resolveEffectiveWorkspacePath,
} from '../../contract/cross-panel-state.ts'
import {
  finalAvailabilityOf,
  useFinalAvailability,
  type FinalAvailabilityStore,
} from '../../contract/final-availability-store.ts'
import {
  notifyReceiptRepaired,
  receiptRepairCarrierOf,
  receiptRepairFeedbackOf,
  subscribeReceiptRepaired,
  type ReceiptRepairFn,
} from '../../contract/receipt-repair.ts'
import { SidebarBrowserSections, type BrowserSessionRow } from './SidebarBrowserSections.tsx'
import { SidebarArchiveSection, type SidebarArchiveMode } from './SidebarArchiveSection.tsx'
import { useSidebarArchives, type SidebarArchiveEntryWithWorkspace } from '../useSidebarArchives.ts'
import { useSidebarSessionActions } from '../useSidebarSessionActions.ts'
import {
  SidebarArchiveConfirmModal,
  SidebarRailSearch,
  SidebarRenameModal,
  SidebarRowMenu,
  SidebarSearchBox,
  SidebarSweepConfirmModal,
  SidebarWorkspaceBar,
} from './SidebarRowMenu.tsx'
import css from '../ResearchSidebarBrowser.module.css'

export interface ResearchSidebarBrowserInjected {
  readonly openSession: (sessionId: SessionId) => void
  readonly openSessionFinal: (sessionId: SessionId, path: string) => void
  readonly backToChat: () => boolean | void
  readonly onArchivedCurrent?: ((preferredCwd?: string) => void) | undefined
  readonly pinSession: (sessionId: SessionId) => Promise<void>
  readonly unpinSession: (sessionId: SessionId) => Promise<void>
  readonly archiveSession: (sessionId: SessionId, options?: { readonly stopActivity?: boolean }) => Promise<void>
  readonly unarchiveSession?: ((sessionId: SessionId) => Promise<void>) | undefined
  readonly renameSession: (sessionId: SessionId, title: string) => Promise<void>
  readonly promoteSession: (sessionId: SessionId) => Promise<void>
  readonly chooseWorkspace: () => Promise<void>
  readonly useSearchRequests?: (<T>(selector: (count: number) => T) => T) | undefined
  readonly useRenameRequests?: (<T>(selector: (count: number) => T) => T) | undefined
  readonly useArchiveRequests?: (<T>(selector: (count: number) => T) => T) | undefined
  readonly useActionNotices?: (<T>(selector: (note: { readonly seq: number; readonly message: string } | null) => T) => T) | undefined
  readonly useSelectedWorkspacePath?: (<T>(selector: (path: string | null) => T) => T) | undefined
  readonly onSelectWorkspacePath?: ((next: string | null) => void) | undefined
  /** 外部删工作区时的无确认状态和解重置（BUG-677）。 */
  readonly onReconcileWorkspacePath?: ((next: string | null) => void) | undefined
  /** 离场门控（BUG-649）：方法库脏草稿/写盘在途时切工作区必须先问过 Hub 守卫。 */
  readonly guardLeave?: (() => boolean) | undefined
  /** 终稿可用性单一事实（BUG-772）：书架只陈列此刻真的打得开的成品。 */
  readonly finalAvailability?: FinalAvailabilityStore | undefined
  /** 交付回执旧形的窄修复：红错面「修回执」按钮（失败也走同一结果契约）。 */
  readonly repairReceipt?: ReceiptRepairFn | undefined
  /** 左栏底部「研究档案」抽屉（方案 A）：磁盘三位置扫描源与跨会话动作。 */
  readonly runSource?: ((sessionId: SessionId) => RunSource) | undefined
  readonly openStatus?: ((expectedSessionId?: SessionId) => void) | undefined
  readonly onResumeOrphan?: ((run: SidebarArchiveEntryWithWorkspace) => void) | undefined
  readonly readStoredSessionId?: (() => string | null) | undefined
  readonly useFocusArchivesRequests?: (<T>(selector: (count: number) => T) => T) | undefined
}

const useZeroRequests = <T,>(selector: (count: number) => T): T => selector(0)
const useNullNotices = <T,>(selector: (note: { readonly seq: number; readonly message: string } | null) => T): T => selector(null)
const useNullWorkspacePath = <T,>(selector: (path: string | null) => T): T => selector(null)
const useNoopSectionScroller = () => ({ bindScrollerRef: () => {} })

export type ResearchSidebarBrowserProps =
  Omit<PropsRuntime<'sidebar.workspaces'>, 'useSectionScroller'>
  & { readonly useSectionScroller?: PropsRuntime<'sidebar.workspaces'>['useSectionScroller'] | undefined }
  & PropsLocale<'deepResearchPack'>
  & ResearchSidebarBrowserInjected

/** 左侧栏参谋台列表：进行中（待确认置顶） + 研究报告（单行书架直达简报） + 折叠其他对话 + 已归档恢复。 */
function rowPropOf(row: unknown, key: string): unknown {
  return typeof row === 'object' && row !== null ? Reflect.get(row, key) : undefined
}

function rowMainViewCount(row: unknown): number {
  const retained = rowPropOf(row, 'retainedBy')
  const count = rowPropOf(retained, 'mainView')
  return typeof count === 'number' ? count : 0
}

function rowProjectionValues(row: unknown): Record<string, unknown> | undefined {
  return asRecord(rowPropOf(row, 'projectionValues')) ?? undefined
}

export function ResearchSidebarBrowser({
  wide, expandSidebar, useSessions, useWorkspaces, usePanelInfo,
  useSectionScroller = useNoopSectionScroller,
  openSession, openSessionFinal, backToChat, onArchivedCurrent,
  pinSession, unpinSession, archiveSession, unarchiveSession,
  renameSession, promoteSession, chooseWorkspace,
  useSearchRequests = useZeroRequests,
  useRenameRequests = useZeroRequests,
  useArchiveRequests = useZeroRequests,
  useActionNotices = useNullNotices,
  useSelectedWorkspacePath = useNullWorkspacePath,
  onSelectWorkspacePath,
  onReconcileWorkspacePath,
  guardLeave,
  finalAvailability,
  repairReceipt,
  runSource,
  openStatus,
  onResumeOrphan,
  readStoredSessionId,
  useFocusArchivesRequests = useZeroRequests,
  t,
}: ResearchSidebarBrowserProps): ReactNode {
  // BUG-772：终稿可用性与胶囊/状态页共用同一条事实（唯一探测点 = contract store），
  // 本组件只负责「确保在探」与「按事实陈列」；不自己读盘、不自己缓存。
  const availabilityFacts = useFinalAvailability(finalAvailability)
  const sessionsState = useSessions(state => state)
  const workspacesState = useWorkspaces(state => state)
  const panelActive = usePanelInfo(info => info.activePanelId !== null)
  const searchRequestCount = useSearchRequests(n => n)
  const renameRequestCount = useRenameRequests(n => n)
  const archiveRequestCount = useArchiveRequests(n => n)
  const focusArchivesRequestCount = useFocusArchivesRequests(n => n)
  const actionNotice = useActionNotices(note => note)
  const sharedWorkspacePath = useSelectedWorkspacePath(p => p)
  const lastSearchRequestRef = useRef(searchRequestCount)
  const lastFocusArchivesRequestRef = useRef(focusArchivesRequestCount)
  const lastActionNoticeSeqRef = useRef(actionNotice?.seq ?? 0)

  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [otherExpanded, setOtherExpanded] = useState(false)
  const [archivedExpanded, setArchivedExpanded] = useState(false)
  const [archiveMode, setArchiveMode] = useState<SidebarArchiveMode>('delta')
  const [archiveExpandedPref, setArchiveExpandedPref] = useState<boolean | null>(null)
  const [archiveRefreshTick, setArchiveRefreshTick] = useState(0)
  const [openArchiveMenu, setOpenArchiveMenu] = useState<{
    readonly key: string
    readonly point?: { readonly x: number; readonly y: number } | undefined
  } | null>(null)
  const archiveSectionRef = useRef<HTMLElement | null>(null)
  const [localWorkspacePath, setLocalWorkspacePath] = useState<string | null>(null)
  const selectedWorkspacePath = onSelectWorkspacePath !== undefined ? sharedWorkspacePath : localWorkspacePath
  const selectWorkspacePath = (next: string | null): void => {
    if (onSelectWorkspacePath !== undefined) {
      onSelectWorkspacePath(next)
      return
    }
    if (guardLeave !== undefined && !guardLeave()) return
    setLocalWorkspacePath(next)
  }
  const [notice, setNotice] = useState<string | null>(null)
  const [noticeToast, setNoticeToast] = useState<{ readonly seq: number; readonly text: string } | null>(null)
  const noticeToastSeqRef = useRef(0)
  const wideRef = useRef(wide)
  wideRef.current = wide
  const pushUiNotice = (message: string | null): void => {
    if (message === null) { setNotice(null); return }
    if (wideRef.current) { setNotice(message); return }
    setNotice(null)
    setNoticeToast({ seq: ++noticeToastSeqRef.current, text: message })
  }
  const [nowMs, setNowMs] = useState(() => Date.now())
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchFocusTimerRef = useRef<ReturnType<typeof window.setTimeout> | null>(null)
  const pendingSearchFocusRef = useRef(false)

  useEffect(() => () => {
    if (searchFocusTimerRef.current !== null) {
      window.clearTimeout(searchFocusTimerRef.current)
      searchFocusTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!wide) return undefined
    setNowMs(Date.now())
    const timer = globalThis.setInterval(() => { setNowMs(Date.now()) }, 60_000)
    return () => { globalThis.clearInterval(timer) }
  }, [wide])

  useEffect(() => {
    if (wide && pendingSearchFocusRef.current) {
      pendingSearchFocusRef.current = false
      const timer = window.setTimeout(() => { searchInputRef.current?.focus(); searchInputRef.current?.select() }, 180)
      return () => { window.clearTimeout(timer) }
    }
    return undefined
  }, [wide])

  useEffect(() => {
    if (actionNotice === null || actionNotice.seq === lastActionNoticeSeqRef.current) return
    lastActionNoticeSeqRef.current = actionNotice.seq
    pushUiNotice(actionNotice.message)
  }, [actionNotice])

  useEffect(() => {
    if (searchRequestCount === lastSearchRequestRef.current) return
    lastSearchRequestRef.current = searchRequestCount
    setSearchOpen(true)
    // BUG-688：0.2.2 关闭态抽屉保留 wide=true（外层 inert），无条件调 expandSidebar()（展开时外层幂等空操作）
    expandSidebar()
    if (!wide) {
      pendingSearchFocusRef.current = true
      return undefined
    }
    const timer = window.setTimeout(() => { searchInputRef.current?.focus(); searchInputRef.current?.select() }, 20)
    return () => { window.clearTimeout(timer) }
  }, [searchRequestCount, wide, expandSidebar])

  const currentSessionId = useMemo<SessionId | undefined>(() => {
    if (panelActive) return undefined
    for (const id of sessionsState.ids) {
      const row = sessionsState.byId[id]
      if (row !== undefined && rowMainViewCount(row) > 0) return row.id
    }
    return undefined
  }, [panelActive, sessionsState.byId, sessionsState.ids])

  const archivedSet = useMemo(() => archivedSessionSetOf(workspacesState), [workspacesState])
  const pinnedSet = useMemo(() => new Set<string>(workspacesState.pinnedSessionIds), [workspacesState.pinnedSessionIds])

  const rows = useMemo<readonly BrowserSessionRow[]>(() => {
    const snap = toResearchSessionsSnapshot(sessionsState)
    const out: BrowserSessionRow[] = []
    for (const id of sessionsState.ids) {
      const raw = sessionsState.byId[id]
      if (raw === undefined) continue
      const projection = selectSessionResearchProjection(snap, id)
      const finalAvailabilityState = finalAvailabilityOf(availabilityFacts, id, projection?.deliveredPath)
      const livePreset = rowPropOf(sessionsState.projectionsBySession[id]?.values, 'agentPreset')
      const presetRaw = livePreset ?? rowProjectionValues(raw)?.agentPreset
      const agentPreset = typeof presetRaw === 'string' ? presetRaw : undefined
      const activeWorkers = activeWorkerCountOf(
        sessionsState.projectionsBySession[id]?.values.subagentCatalog,
        sessionsState.byId,
      )
      const rawTitle = rowPropOf(raw, 'title')
      const rawDisplayTitle = rowPropOf(raw, 'displayTitle')
      const rawUpdatedAt = rowPropOf(raw, 'updatedAt')
      const rawCwd = rowPropOf(raw, 'cwd')
      const rawOrigin = rowPropOf(raw, 'origin')
      const rawFormatStatus = rowPropOf(raw, 'formatStatus')
      const persistedTitle = typeof rawTitle === 'string' && rawTitle.trim() !== '' ? rawTitle.trim() : undefined
      const fallbackTitle = projection?.slug ? `drt_${projection.slug}` : t('sidebarUntitled')
      const displayTitle = typeof rawDisplayTitle === 'string' ? rawDisplayTitle.trim() : ''
      const title = (persistedTitle ?? displayTitle) || fallbackTitle
      out.push({
        id,
        title,
        persistedTitle,
        blank: rowPropOf(raw, 'blank') === true,
        updatedAt: typeof rawUpdatedAt === 'number' ? rawUpdatedAt : (projection?.updatedAt ?? 0),
        cwd: typeof rawCwd === 'string' ? rawCwd : undefined,
        origin: typeof rawOrigin === 'string' ? rawOrigin : undefined,
        formatStatus: rawFormatStatus === 'migration-required' || rawFormatStatus === 'current' ? rawFormatStatus : undefined,
        pinned: pinnedSet.has(id),
        running: rowPropOf(raw, 'running') === true,
        activeWorkers,
        agentPreset,
        projection,
        finalAvailability: finalAvailabilityState,
      })
    }
    return out
  }, [sessionsState, pinnedSet, t, availabilityFacts])

  // 只对「已交付且未重开」的行探一次（其余行不产生「可读」承诺，不花 RPC）；ensure 自身幂等 + TTL。
  useEffect(() => {
    if (finalAvailability === undefined) return
    for (const row of rows) {
      const proj = row.projection
      if (proj === null || proj.phase !== 'delivered' || (proj.reopenedAt ?? null) !== null) continue
      if (typeof proj.deliveredPath !== 'string' || proj.deliveredPath === '') continue
      finalAvailability.ensure({ sessionId: row.id, deliveredPath: proj.deliveredPath })
    }
  }, [rows, finalAvailability])

  const workspacesPhase = readWorkspacesPhase(workspacesState)
  const effectiveWorkspaceCwd = useMemo(
    () => resolveEffectiveWorkspacePath(selectedWorkspacePath, workspacesState.items, workspacesPhase),
    [workspacesState.items, selectedWorkspacePath, workspacesPhase],
  )
  useEffect(() => {
    if (workspacesPhase === 'pending') return
    if (selectedWorkspacePath !== null && effectiveWorkspaceCwd === null) {
      setLocalWorkspacePath(null)
      if (onReconcileWorkspacePath !== undefined) onReconcileWorkspacePath(null)
      else if (onSelectWorkspacePath !== undefined && guardLeave === undefined) onSelectWorkspacePath(null)
    }
  }, [workspacesPhase, selectedWorkspacePath, effectiveWorkspaceCwd, onReconcileWorkspacePath, onSelectWorkspacePath, guardLeave])

  const registeredWorkspaceCwds = useMemo<ReadonlySet<string> | undefined>(() => {
    if (workspacesPhase === 'pending' || workspacesState.items.length === 0) return undefined
    const set = new Set<string>()
    for (const ws of workspacesState.items) {
      const norm = normalizeWorkspacePath(ws.path)
      if (norm !== null) set.add(norm)
    }
    return set.size > 0 ? set : undefined
  }, [workspacesPhase, workspacesState.items])

  const partitioned = useMemo(() => partitionSidebarSessions(rows, {
    query: searchQuery,
    workspaceCwd: effectiveWorkspaceCwd,
    registeredWorkspaceCwds,
    archivedIds: archivedSet,
    pinnedIds: pinnedSet,
    nowMs,
  }), [rows, searchQuery, effectiveWorkspaceCwd, registeredWorkspaceCwds, archivedSet, pinnedSet, nowMs])

  const sessionsForArchives = useMemo(() => ({
    ...toResearchSessionsSnapshot(sessionsState),
    ids: sessionsState.ids,
  }), [sessionsState])

  const archivesState = useSidebarArchives({
    enabled: wide && runSource !== undefined,
    sessions: sessionsForArchives,
    workspaces: workspacesState.items,
    effectiveWorkspaceCwd,
    archivedSet,
    storedSessionId: readStoredSessionId?.() ?? null,
    runSource,
    refreshTick: archiveRefreshTick,
  })

  const coveredSessionIds = useMemo(() => {
    const set = new Set<string>()
    for (const item of partitioned.active) set.add(item.id)
    for (const item of partitioned.delivered) set.add(item.id)
    return set
  }, [partitioned.active, partitioned.delivered])

  const partitionedArchives = useMemo(() => partitionSidebarArchives(archivesState.runs, {
    sessionMatches: archivesState.sessionMatches,
    coveredSessionIds,
    query: searchQuery,
  }), [archivesState.runs, archivesState.sessionMatches, coveredSessionIds, searchQuery])

  const isSearching = searchQuery.trim() !== ''
  // 边缘态纪律：干净工作区（delta===0 且无错误）默认折叠，点击展开时自动切「全部」；有补位或错误时默认展开。
  const archiveHasUrgent = partitionedArchives.delta.length > 0 || archivesState.dirErrors.length > 0
  const archiveExpanded = isSearching
    ? partitionedArchives.all.length > 0
    : (archiveExpandedPref ?? archiveHasUrgent)

  useEffect(() => {
    if (focusArchivesRequestCount === lastFocusArchivesRequestRef.current) return
    lastFocusArchivesRequestRef.current = focusArchivesRequestCount
    expandSidebar()
    setArchiveMode('all')
    setArchiveExpandedPref(true)
    setArchiveRefreshTick(tick => tick + 1)
    const timer = window.setTimeout(() => {
      archiveSectionRef.current?.scrollIntoView({ block: 'nearest' })
    }, 60)
    return () => { window.clearTimeout(timer) }
  }, [focusArchivesRequestCount, expandSidebar])

  const prevSeenCurrentSessionRef = useRef<string | undefined>(undefined)
  const prevAutoQueryRef = useRef('')
  const prevAutoArchivedQueryRef = useRef('')
  useEffect(() => {
    const trimmedQuery = searchQuery.trim()
    const currentRowPresent = currentSessionId !== undefined && rows.some(item => item.id === currentSessionId)
    const inOther = currentSessionId !== undefined && partitioned.other.some(item => item.id === currentSessionId)
    // D2：仅在切换到 other 会话（含 F5 异步加载恢复）或搜索命中时展开；
    // 已在侧栏可见的当前选中会话因重分类跌入 other 时不突然炸开抽屉。
    const sessionSwitchedToOther = inOther && prevSeenCurrentSessionRef.current !== currentSessionId
    const queryNewlyMatchedOther = trimmedQuery !== '' && partitioned.other.length > 0 && prevAutoQueryRef.current !== trimmedQuery
    if (sessionSwitchedToOther || queryNewlyMatchedOther) setOtherExpanded(true)
    const queryNewlyMatchedArchived = trimmedQuery !== '' && partitioned.archived.length > 0 && prevAutoArchivedQueryRef.current !== trimmedQuery
    if (queryNewlyMatchedArchived) setArchivedExpanded(true)
    if (currentSessionId === undefined) {
      prevSeenCurrentSessionRef.current = undefined
    } else if (currentRowPresent) {
      prevSeenCurrentSessionRef.current = currentSessionId
    }
    prevAutoQueryRef.current = trimmedQuery
    prevAutoArchivedQueryRef.current = trimmedQuery
  }, [currentSessionId, rows, partitioned.other, partitioned.archived.length, searchQuery])

  const timeLabels = useMemo(() => ({
    justNow: t('sidebarTimeJustNow'), minutes: t('sidebarTimeMinutes'),
    hours: t('sidebarTimeHours'), days: t('sidebarTimeDays'),
  }), [t])

  const openChat = (id: SessionId): void => {
    if (backToChat() === false) return
    openSession(id)
  }
  const openReport = (item: BrowserSessionRow): void => {
    const path = deliveredPathOf(item.projection)
    if (path !== null) openSessionFinal(item.id, path)
    else openChat(item.id)
  }

  const actions = useSidebarSessionActions({
    rows,
    currentSessionId,
    staleOtherIds: partitioned.staleOtherIds,
    renameRequestCount,
    archiveRequestCount,
    t,
    guardLeave,
    onNotice: pushUiNotice,
    onOpenChat: openChat,
    onArchivedCurrent,
    pinSession,
    unpinSession,
    archiveSession,
    unarchiveSession,
    renameSession,
    promoteSession,
  })

  const sectionScroller = useSectionScroller()
  const [openMenu, setOpenMenu] = useState<{
    readonly id: SessionId
    readonly point?: { readonly x: number; readonly y: number } | undefined
  } | null>(null)
  const addWorkspace = (): void => { if (guardLeave === undefined || guardLeave()) actions.runSafe(chooseWorkspace) }
  const copySessionId = (id: SessionId): void => {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (clipboard === undefined) { pushUiNotice(t('sidebarCopyIdFailed')); return }
    void clipboard.writeText(id).then(() => { pushUiNotice(t('sidebarCopiedId')) }, () => { pushUiNotice(t('sidebarCopyIdFailed')) })
  }
  const copyArchivePath = (rootPath: string): void => {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (clipboard === undefined) { pushUiNotice(t('hubCopyFailed')); return }
    void clipboard.writeText(rootPath).then(() => { pushUiNotice(t('hubCopied')) }, () => { pushUiNotice(t('hubCopyFailed')) })
  }
  const enterArchiveSession = (targetSessionId: SessionId): void => {
    if (backToChat() === false) return
    openSession(targetSessionId)
    openStatus?.(targetSessionId)
  }
  const openArchiveFinal = (finalPath: string, targetSessionId: SessionId): void => {
    openSessionFinal(targetSessionId, finalPath)
  }
  const resumeOrphanArchive = (run: SidebarArchiveEntryWithWorkspace): void => {
    onResumeOrphan?.(run)
  }
  const repairArchiveReceipt = async (
    item: SidebarArchiveItem<SidebarArchiveEntryWithWorkspace, RunSessionMatch>,
  ): Promise<void> => {
    if (repairReceipt === undefined) return
    const carrier = receiptRepairCarrierOf(item)
    try {
      const outcome = await repairReceipt(carrier, item.run.rootPath)
      pushUiNotice(receiptRepairFeedbackOf(t, outcome))
      if (outcome.kind === 'repaired' || outcome.kind === 'already-valid') {
        notifyReceiptRepaired()
      }
    } catch (error) {
      pushUiNotice(receiptRepairFeedbackOf(t, {
        kind: 'failed',
        detail: error instanceof Error ? error.message : String(error),
      }))
    }
  }
  useEffect(() => subscribeReceiptRepaired(() => {
    setArchiveRefreshTick(tick => tick + 1)
  }), [])
  const narrowHoverDisabled = typeof window !== 'undefined' && window.innerWidth < 768

  const showWorkspaceBar = workspacesState.items.length > 1
  const searchToggleButton = (
    <Tooltip label={t('sidebarSearchAria')} side="bottom" delayMs={500}>
      <button type="button" className={css.tinyIconBtn} data-testid="research-sidebar-search-toggle" aria-label={t('sidebarSearchAria')}
        onClick={() => {
          setSearchOpen((prev) => {
            const next = !prev
            if (!next) setSearchQuery('')
            else {
              if (searchFocusTimerRef.current !== null) window.clearTimeout(searchFocusTimerRef.current)
              searchFocusTimerRef.current = window.setTimeout(() => {
                searchFocusTimerRef.current = null
                searchInputRef.current?.focus()
              }, 20)
            }
            return next
          })
        }}
      ><IconSearchOutlineRegular size={13} /></button>
    </Tooltip>
  )
  const singleWsTools = (
    <span className={css.sectionHeaderLeft}>
      <Tooltip label={t('sidebarWorkspaceAdd')} side="bottom" delayMs={500}>
        <button type="button" className={css.tinyIconBtn} data-testid="research-sidebar-add-workspace" aria-label={t('sidebarWorkspaceAdd')} onClick={addWorkspace}>
          <IconFolderOpenOutlineRegular size={13} />
        </button>
      </Tooltip>
      {searchToggleButton}
    </span>
  )

  const renderMenu = (item: BrowserSessionRow, section: 'active' | 'delivered' | 'other'): ReactNode => (
    <SidebarRowMenu
      pinned={item.pinned} section={section} open={openMenu?.id === item.id}
      anchorPoint={openMenu?.id === item.id ? openMenu.point : undefined}
      onOpenChange={(next) => { setOpenMenu(next ? { id: item.id } : (openMenu?.id === item.id ? null : openMenu)) }}
      promoteDisabled={actions.promotingId === item.id} t={t}
      onOpenChat={() => { openChat(item.id) }}
      onOpenFinal={section === 'delivered' && item.projection?.deliveredPath !== null ? () => { openReport(item) } : undefined}
      onPromote={section === 'other' ? () => { actions.runPromote(item.id) } : undefined}
      onTogglePin={() => { actions.togglePin(item) }}
      onStartRename={() => { actions.startRename(item) }}
      onCopySessionId={() => { copySessionId(item.id) }}
      onArchive={() => { actions.requestArchive(item) }}
    />
  )

  return (
    <>
      {!wide ? (
        <SidebarRailSearch
          label={t('sidebarSearchAria')}
          onClick={() => {
            setSearchOpen(true)
            pendingSearchFocusRef.current = true
            expandSidebar()
          }}
        />
      ) : (
        <div className={css.root} data-testid="research-sidebar-browser">
          {showWorkspaceBar ? (
            <SidebarWorkspaceBar
              workspaces={workspacesState.items}
              selectedPath={effectiveWorkspaceCwd}
              searchToggle={searchToggleButton}
              t={t}
              onSelect={selectWorkspacePath}
              onAdd={addWorkspace}
            />
          ) : (
            <div className={css.singleWsBar} data-testid="research-sidebar-tools-bar">
              {singleWsTools}
            </div>
          )}

          {searchOpen && (
            <SidebarSearchBox
              inputRef={searchInputRef}
              value={searchQuery}
              placeholder={t('sidebarSearchPlaceholder')}
              clearLabel={t('sidebarSearchClear')}
              onChange={setSearchQuery}
              onClear={() => { setSearchQuery('') }}
              onClose={() => { setSearchOpen(false) }}
            />
          )}

          {notice !== null && (
            <div className={css.noticeBar} role="alert">
              <span className={css.noticeText}>{notice}</span>
              <button
                type="button"
                className={css.noticeDismiss}
                data-testid="research-sidebar-notice-dismiss"
                aria-label={t('sidebarNoticeDismissAria')}
                onClick={() => { setNotice(null) }}
              >
                <IconCloseOutlineRegular size={12} />
              </button>
            </div>
          )}

          <SidebarBrowserSections
            partitioned={partitioned}
            currentSessionId={currentSessionId}
            nowMs={nowMs}
            timeLabels={timeLabels}
            isSearching={isSearching}
            otherExpanded={otherExpanded}
            archivedExpanded={archivedExpanded}
            sweeping={actions.sweeping}
            promotingId={actions.promotingId}
            canRestore={unarchiveSession !== undefined}
            scrollerRef={(element) => { sectionScroller.bindScrollerRef(element) }}
            t={t}
            renderMenu={renderMenu}
            onRowContextMenu={(id, point) => {
              setOpenArchiveMenu(null)
              setOpenMenu({ id, point })
            }}
            onOpenChat={openChat}
            onOpenReport={openReport}
            onToggleOther={() => { setOtherExpanded(prev => !prev) }}
            onOpenSweepConfirm={() => {
              if (guardLeave !== undefined && !guardLeave()) return
              actions.setSweepConfirmOpen(true)
            }}
            onRunPromote={actions.runPromote}
            onToggleArchived={() => { setArchivedExpanded(prev => !prev) }}
            onRestoreArchived={(id) => { actions.restoreArchived(id) }}
            archiveMatchCount={partitionedArchives.all.length}
            archiveSection={runSource === undefined ? undefined : (
              <SidebarArchiveSection
                sectionRef={(el) => { archiveSectionRef.current = el }}
                partitioned={partitionedArchives}
                mode={archiveMode}
                expanded={archiveExpanded}
                isSearching={isSearching}
                loading={archivesState.loading}
                dirErrors={archivesState.dirErrors}
                unscannedWorkspaces={archivesState.unscannedWorkspaces}
                openMenuKey={openArchiveMenu?.key ?? null}
                menuAnchorPoint={openArchiveMenu?.point}
                hoverDisabled={narrowHoverDisabled || openMenu !== null}
                t={t}
                onToggleExpanded={() => {
                  const next = !archiveExpanded
                  setArchiveExpandedPref(next)
                  if (next && archiveMode === 'delta' && partitionedArchives.delta.length === 0 && partitionedArchives.all.length > 0) {
                    setArchiveMode('all')
                  }
                }}
                onModeChange={(next) => {
                  setArchiveMode(next)
                  setArchiveExpandedPref(true)
                }}
                onRefresh={() => { setArchiveRefreshTick(tick => tick + 1) }}
                onRepairReceipt={(item) => { void repairArchiveReceipt(item) }}
                onMenuOpenChange={(key, point) => {
                  if (key !== null) setOpenMenu(null)
                  setOpenArchiveMenu(key === null ? null : { key, ...(point !== undefined ? { point } : {}) })
                }}
                onEnterSession={enterArchiveSession}
                onOpenFinal={openArchiveFinal}
                onResumeOrphan={resumeOrphanArchive}
                onCopyPath={copyArchivePath}
              />
            )}
          />
        </div>
      )}

      {noticeToast !== null && (
        <Toast
          key={`notice-${noticeToast.seq}`}
          text={noticeToast.text}
          holdMs={5000}
          onDone={() => { setNoticeToast(null) }}
        />
      )}

      {actions.archiveToast !== null && (
        <Toast
          key={actions.archiveToast.seq}
          text={t('sidebarArchiveToast')}
          tone="success"
          holdMs={6000}
          actions={[
            ...(unarchiveSession !== undefined ? [{
              label: t('sidebarArchiveToastUndo'),
              onClick: () => {
                const target = actions.archiveToast
                actions.setArchiveToast(null)
                if (target !== null) actions.restoreArchived(target.sessionId, target.wasCurrent)
              },
            }] : []),
            {
              ...(unarchiveSession !== undefined ? { prefix: t('sidebarArchiveToastOr') } : {}),
              label: t('sidebarArchiveToastView'),
              onClick: () => {
                actions.setArchiveToast(null)
                setArchivedExpanded(true)
                expandSidebar()
              },
            },
          ]}
          onDone={() => { actions.setArchiveToast(null) }}
        />
      )}

      <SidebarRenameModal
        open={actions.renameTarget !== null}
        value={actions.renameDraft}
        busy={actions.busy}
        error={actions.renameError}
        t={t}
        onChange={(next) => { actions.setRenameDraft(next); actions.setRenameError(null) }}
        onClose={() => { actions.setRenameTarget(null); actions.setRenameError(null) }}
        onConfirm={actions.confirmRename}
      />

      <SidebarArchiveConfirmModal
        open={actions.archiveConfirm !== null}
        title={actions.archiveConfirm?.title ?? ''}
        busy={actions.archiveBusy}
        error={actions.archiveConfirmError}
        t={t}
        onClose={() => { actions.setArchiveConfirm(null); actions.setArchiveConfirmError(null) }}
        onConfirm={actions.confirmStopAndArchive}
      />

      <SidebarSweepConfirmModal
        open={actions.sweepConfirmOpen}
        count={partitioned.staleOtherIds.length}
        busy={actions.sweeping}
        t={t}
        onClose={() => { actions.setSweepConfirmOpen(false) }}
        onConfirm={actions.executeSweepStaleOther}
      />
    </>
  )
}
