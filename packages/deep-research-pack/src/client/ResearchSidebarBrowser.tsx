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
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  IconChevronDownOutlineRegular,
  IconChevronRightOutlineRegular,
  IconDeliverDocRegular,
  IconNewChatOutlineRegular,
  IconPinFillRegular,
  IconSearchOutlineRegular,
  StateDot,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  selectSessionResearchProjection,
  type ResearchRunProjection,
  type ResearchSessionsSnapshotLike,
} from '../lib/events/research-projection.ts'
import {
  formatRelativeTime,
  partitionSidebarSessions,
  shouldAutoExpandOtherDrawer,
  type SidebarSessionItem,
} from '../lib/workspace/sidebar-partition.ts'
import { errorDetailOf } from '../lib/shared/error-detail.ts'
import {
  SidebarRailSearch,
  SidebarRenameModal,
  SidebarRowMenu,
  SidebarSearchBox,
  SidebarWorkspaceBar,
} from './SidebarRowMenu.tsx'
import css from './ResearchSidebarBrowser.module.css'

export interface ResearchSidebarBrowserInjected {
  readonly openSession: (sessionId: SessionId) => void
  readonly openSessionFinal: (sessionId: SessionId, path: string) => void
  readonly backToChat: () => void
  readonly pinSession: (sessionId: SessionId) => Promise<void>
  readonly unpinSession: (sessionId: SessionId) => Promise<void>
  readonly archiveSession: (sessionId: SessionId) => Promise<void>
  readonly renameSession: (sessionId: SessionId, title: string) => Promise<void>
  readonly promoteSession: (sessionId: SessionId) => Promise<void>
  readonly chooseWorkspace: () => Promise<void>
  readonly useSearchRequests?: (<T>(selector: (count: number) => T) => T) | undefined
}

const useZeroSearchRequests = <T,>(selector: (count: number) => T): T => selector(0)

export type ResearchSidebarBrowserProps =
  PropsRuntime<'sidebar.workspaces'>
  & PropsLocale<'deepResearchPack'>
  & ResearchSidebarBrowserInjected

interface BrowserSessionRow extends SidebarSessionItem {
  readonly id: SessionId
  readonly pinned: boolean
}

function cx(...parts: readonly (string | false | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

function waitLabelOf(p: ResearchRunProjection, t: PropsLocale<'deepResearchPack'>['t']): string {
  return p.hitlKind === 'hitl2' ? t('sidebarWaitReview') : t('sidebarWaitScope')
}

function activeNoteOf(
  p: ResearchRunProjection,
  isLiveRunning: boolean,
  t: PropsLocale<'deepResearchPack'>['t'],
): string {
  if (!isLiveRunning) return p.phase === 'idle' ? t('sidebarNoteBound') : t('sidebarNotePaused')
  if (p.phase === 'intake') return t('sidebarNoteScoping')
  if (p.phase === 'idle') return t('sidebarNoteBound')
  return t('sidebarNoteResearching')
}

/** 左侧栏参谋台列表：进行中（待确认置顶） + 研究报告（单行书架直达简报） + 折叠其他对话。 */
export function ResearchSidebarBrowser({
  wide, expandSidebar, useSessions, useWorkspaces, usePanelInfo,
  openSession, openSessionFinal, backToChat, pinSession, unpinSession,
  archiveSession, renameSession, promoteSession, chooseWorkspace,
  useSearchRequests = useZeroSearchRequests, t,
}: ResearchSidebarBrowserProps): ReactNode {
  const sessionsState = useSessions((state) => state)
  const workspacesState = useWorkspaces((state) => state)
  const panelActive = usePanelInfo((info) => info.activePanelId !== null)
  const searchRequestCount = useSearchRequests((n) => n)
  const lastSearchRequestRef = useRef(searchRequestCount)

  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [otherExpandedManual, setOtherExpandedManual] = useState(false)
  const [selectedWorkspacePath, setSelectedWorkspacePath] = useState<string | null>(null)
  const [renameTarget, setRenameTarget] = useState<{ readonly id: SessionId; readonly title: string } | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const pendingSearchFocusRef = useRef(false)

  useEffect(() => {
    if (wide && pendingSearchFocusRef.current) {
      pendingSearchFocusRef.current = false
      const timer = window.setTimeout(() => { searchInputRef.current?.focus(); searchInputRef.current?.select() }, 180)
      return () => { window.clearTimeout(timer) }
    }
    return undefined
  }, [wide])

  useEffect(() => {
    if (searchRequestCount === lastSearchRequestRef.current) return
    lastSearchRequestRef.current = searchRequestCount
    setSearchOpen(true)
    if (!wide) {
      pendingSearchFocusRef.current = true
      expandSidebar()
      return undefined
    }
    const timer = window.setTimeout(() => { searchInputRef.current?.focus(); searchInputRef.current?.select() }, 20)
    return () => { window.clearTimeout(timer) }
  }, [searchRequestCount, wide, expandSidebar])

  const currentSessionId = useMemo<SessionId | undefined>(() => {
    if (panelActive) return undefined
    for (const id of sessionsState.ids) {
      const row = sessionsState.byId[id] as { readonly id: SessionId; readonly retainedBy?: { readonly mainView?: number } } | undefined
      if ((row?.retainedBy?.mainView ?? 0) > 0) return row?.id
    }
    return undefined
  }, [panelActive, sessionsState.byId, sessionsState.ids])

  const archivedSet = useMemo(() => new Set<string>(workspacesState.archivedSessionIds), [workspacesState.archivedSessionIds])
  const pinnedSet = useMemo(() => new Set<string>(workspacesState.pinnedSessionIds), [workspacesState.pinnedSessionIds])

  const rows = useMemo<readonly BrowserSessionRow[]>(() => {
    const snap = sessionsState as unknown as ResearchSessionsSnapshotLike
    const out: BrowserSessionRow[] = []
    for (const id of sessionsState.ids) {
      const raw = sessionsState.byId[id] as {
        readonly id: SessionId; readonly title?: string; readonly displayTitle?: string
        readonly blank?: boolean; readonly updatedAt?: number; readonly cwd?: string
        readonly origin?: string; readonly running?: boolean
        readonly projectionValues?: { readonly agentPreset?: unknown }
      } | undefined
      if (raw === undefined) continue
      const projection = selectSessionResearchProjection(snap, id)
      const livePreset = (sessionsState.projectionsBySession[id]?.values as { readonly agentPreset?: unknown } | undefined)?.agentPreset
      const presetRaw = livePreset ?? raw.projectionValues?.agentPreset
      const agentPreset = typeof presetRaw === 'string' ? presetRaw : undefined
      const fallbackTitle = projection?.slug ? `drt_${projection.slug}` : t('sidebarUntitled')
      const title = (raw.title ?? raw.displayTitle ?? '').trim() || fallbackTitle
      out.push({
        id, title, blank: raw.blank === true,
        updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : (projection?.updatedAt ?? 0),
        cwd: raw.cwd, origin: raw.origin, pinned: pinnedSet.has(id), running: raw.running === true, agentPreset, projection,
      })
    }
    return out
  }, [sessionsState, pinnedSet, t])

  const effectiveWorkspaceCwd = workspacesState.items.length > 1 ? selectedWorkspacePath : null
  const partitioned = useMemo(() => partitionSidebarSessions(rows, {
    query: searchQuery, workspaceCwd: effectiveWorkspaceCwd, archivedIds: archivedSet, pinnedIds: pinnedSet,
  }), [rows, searchQuery, effectiveWorkspaceCwd, archivedSet, pinnedSet])

  const otherExpanded = otherExpandedManual
    || shouldAutoExpandOtherDrawer(partitioned.other, currentSessionId, searchQuery)

  const nowMs = Date.now()
  const timeLabels = useMemo(() => ({
    justNow: t('sidebarTimeJustNow'), minutes: t('sidebarTimeMinutes'),
    hours: t('sidebarTimeHours'), days: t('sidebarTimeDays'),
  }), [t])

  const runSafe = (action: () => Promise<void>): void => {
    setNotice(null)
    void action().catch((error: unknown) => { setNotice(errorDetailOf(error)) })
  }
  const openChat = (id: SessionId): void => { backToChat(); openSession(id) }
  const openReport = (item: BrowserSessionRow): void => {
    const path = item.projection?.deliveredPath ?? null
    if (path !== null) openSessionFinal(item.id, path)
    else openChat(item.id)
  }
  const onKeyActivate = (event: KeyboardEvent, fn: () => void): void => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); fn() }
  }
  const togglePin = (item: BrowserSessionRow): void => {
    runSafe(() => (item.pinned ? unpinSession(item.id) : pinSession(item.id)))
  }
  const archive = (id: SessionId): void => { runSafe(() => archiveSession(id)) }
  const sweepStaleOther = (): void => {
    if (partitioned.staleOtherIds.length === 0) return
    runSafe(async () => {
      const failed: string[] = []
      for (const id of partitioned.staleOtherIds) {
        try { await archiveSession(id as SessionId) } catch (err: unknown) { failed.push(errorDetailOf(err)) }
      }
      if (failed.length > 0) throw new Error(failed[0])
    })
  }
  const startRename = (item: BrowserSessionRow): void => {
    setRenameTarget({ id: item.id, title: item.title })
    setRenameDraft(item.title)
  }
  const confirmRename = (): void => {
    if (renameTarget === null || busy) return
    const trimmed = renameDraft.trim()
    if (trimmed === '' || trimmed === renameTarget.title) { setRenameTarget(null); return }
    setBusy(true)
    setNotice(null)
    void renameSession(renameTarget.id, trimmed)
      .then(() => { setRenameTarget(null) })
      .catch((error: unknown) => { setNotice(errorDetailOf(error)) })
      .finally(() => { setBusy(false) })
  }

  if (!wide) {
    return (
      <SidebarRailSearch
        label={t('sidebarSearchAria')}
        onClick={() => {
          setSearchOpen(true)
          pendingSearchFocusRef.current = true
          expandSidebar()
        }}
      />
    )
  }

  const showWorkspaceBar = workspacesState.items.length > 1
  const searchToggleButton = (
    <Tooltip label={t('sidebarSearchAria')} side="bottom" delayMs={500}>
      <button
        type="button"
        className={css.tinyIconBtn}
        data-testid="research-sidebar-search-toggle"
        aria-label={t('sidebarSearchAria')}
        onClick={() => {
          setSearchOpen((prev) => {
            const next = !prev
            if (!next) setSearchQuery('')
            else window.setTimeout(() => { searchInputRef.current?.focus() }, 20)
            return next
          })
        }}
      >
        <IconSearchOutlineRegular size={13} />
      </button>
    </Tooltip>
  )

  const renderMenu = (item: BrowserSessionRow, section: 'active' | 'delivered' | 'other'): ReactNode => (
    <SidebarRowMenu
      pinned={item.pinned} section={section} t={t}
      onOpenChat={() => { openChat(item.id) }}
      onOpenFinal={section === 'delivered' && item.projection?.deliveredPath !== null ? () => { openReport(item) } : undefined}
      onPromote={section === 'other' ? () => { runSafe(() => promoteSession(item.id)) } : undefined}
      onTogglePin={() => { togglePin(item) }}
      onStartRename={() => { startRename(item) }}
      onArchive={() => { archive(item.id) }}
    />
  )

  return (
    <div className={css.root} data-testid="research-sidebar-browser">
      {showWorkspaceBar && (
        <SidebarWorkspaceBar
          workspaces={workspacesState.items}
          selectedPath={selectedWorkspacePath}
          searchToggle={searchToggleButton}
          t={t}
          onSelect={setSelectedWorkspacePath}
          onAdd={() => { runSafe(chooseWorkspace) }}
        />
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

      {notice !== null && <div className={css.noticeBar} role="alert">{notice}</div>}

      <div className={css.scrollArea}>
        {partitioned.active.length > 0 && (
          <section data-sidebar-section="active" aria-label={t('sidebarSectionActive')}>
            <div className={css.sectionHeader}>
              <span className={css.sectionHeaderLeft}>
                <span>{t('sidebarSectionActive')}</span>
                <span className={css.countPill}>{partitioned.active.length}</span>
              </span>
              {!showWorkspaceBar && searchToggleButton}
            </div>
            {partitioned.active.map((item) => {
              const proj = item.projection!
              const isSelected = item.id === currentSessionId
              const relTime = formatRelativeTime(item.updatedAt, nowMs, timeLabels)
              const menu = renderMenu(item, 'active')
              if (proj.phase === 'hitl_pending') {
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    data-row-key={`session:${item.id}`}
                    data-research-row-phase={proj.phase}
                    data-research-row-slug={proj.slug ?? ''}
                    className={cx(css.hitlCard, isSelected && css.rowActive)}
                    onClick={() => { openChat(item.id) }}
                    onKeyDown={(e) => { onKeyActivate(e, () => { openChat(item.id) }) }}
                  >
                    <div className={css.hitlTop}>
                      <StateDot state="warning" size={8} />
                      <span className={css.hitlTitle}>{item.title}</span>
                      <span className={css.rowActions}>{menu}</span>
                    </div>
                    <div className={css.hitlMeta}>
                      <span>{waitLabelOf(proj, t)}</span>
                      {relTime !== '' && <span className={css.rowTime}>{relTime}</span>}
                    </div>
                  </div>
                )
              }
              const isLiveRunning = item.running === true
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  data-row-key={`session:${item.id}`}
                  data-research-row-phase={proj.phase}
                  data-research-row-slug={proj.slug ?? ''}
                  className={cx(css.runningRow, isSelected && css.rowActive)}
                  onClick={() => { openChat(item.id) }}
                  onKeyDown={(e) => { onKeyActivate(e, () => { openChat(item.id) }) }}
                >
                  <span className={css.runningDotWrap}><StateDot state={isLiveRunning ? 'ongoing' : 'idle'} size={8} /></span>
                  <span className={css.runningBody}>
                    <div className={css.runningTitle}>{item.title}</div>
                    <div className={cx(css.runningSub, !isLiveRunning && css.pausedSub)}>{activeNoteOf(proj, isLiveRunning, t)}</div>
                  </span>
                  {relTime !== '' && <span className={css.rowTime}>{relTime}</span>}
                  <span className={css.rowActions}>{menu}</span>
                </div>
              )
            })}
          </section>
        )}

        <section data-sidebar-section="delivered" aria-label={t('sidebarSectionReports')}>
          <div className={css.sectionHeader}>
            <span className={css.sectionHeaderLeft}>
              <span>{t('sidebarSectionReports')}</span>
              <span className={css.countPill}>{partitioned.delivered.length}</span>
            </span>
            {!showWorkspaceBar && partitioned.active.length === 0 && searchToggleButton}
          </div>
          {partitioned.delivered.length === 0 ? (
            <div className={css.emptyHint}>
              {searchQuery.trim() !== '' ? t('sidebarNoMatches') : t('sidebarReportsEmpty')}
            </div>
          ) : (
            partitioned.delivered.map((item) => {
              const proj = item.projection!
              const isSelected = item.id === currentSessionId
              const relTime = formatRelativeTime(item.updatedAt, nowMs, timeLabels)
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  data-row-key={`session:${item.id}`}
                  data-research-row-phase={proj.phase}
                  data-research-row-slug={proj.slug ?? ''}
                  className={cx(css.itemRow, isSelected && css.rowActive)}
                  onClick={() => { openReport(item) }}
                  onKeyDown={(e) => { onKeyActivate(e, () => { openReport(item) }) }}
                >
                  <span className={css.rowLead} aria-hidden="true"><IconDeliverDocRegular size={14} /></span>
                  <span className={css.rowTitle}>{item.title}</span>
                  {item.pinned && <span className={css.pinGlyph} aria-hidden="true"><IconPinFillRegular size={11} /></span>}
                  {relTime !== '' && <span className={css.rowTime}>{relTime}</span>}
                  <span className={css.rowActions}>{renderMenu(item, 'delivered')}</span>
                </div>
              )
            })
          )}
        </section>

        {partitioned.other.length > 0 && (
          <section data-sidebar-section="other" aria-label={t('sidebarSectionOther')}>
            <div className={css.otherDivider} />
            <div className={css.otherHeaderRow}>
              <button
                type="button"
                className={css.otherToggle}
                data-row-key="overflow:other-chats"
                aria-expanded={otherExpanded}
                onClick={() => { setOtherExpandedManual((prev) => !prev) }}
              >
                {otherExpanded ? <IconChevronDownOutlineRegular size={12} /> : <IconChevronRightOutlineRegular size={12} />}
                <span>{t('sidebarSectionOther')}</span>
                <span className={css.countPill}>{partitioned.other.length}</span>
              </button>
              {otherExpanded && partitioned.staleOtherIds.length > 0 && (
                <button type="button" className={css.sweepBtn} data-testid="research-sidebar-sweep-other" onClick={sweepStaleOther}>
                  {t('sidebarSweepOld')}
                </button>
              )}
            </div>
            {otherExpanded && (
              <div className={css.otherList}>
                {partitioned.other.map((item) => {
                  const isSelected = item.id === currentSessionId
                  const relTime = formatRelativeTime(item.updatedAt, nowMs, timeLabels)
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      data-row-key={`session:${item.id}`}
                      className={cx(css.itemRow, css.otherRow, isSelected && css.rowActive)}
                      onClick={() => { openChat(item.id) }}
                      onKeyDown={(e) => { onKeyActivate(e, () => { openChat(item.id) }) }}
                    >
                      <span className={cx(css.rowLead, css.otherLead)} aria-hidden="true"><IconNewChatOutlineRegular size={13} /></span>
                      <span className={css.rowTitle}>{item.title}</span>
                      {relTime !== '' && <span className={css.rowTime}>{relTime}</span>}
                      <span className={css.rowActions}>
                        <button
                          type="button"
                          className={css.quickChip}
                          data-testid={`research-sidebar-promote-${item.id}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            runSafe(() => promoteSession(item.id))
                          }}
                        >
                          {t('sidebarPromoteShort')}
                        </button>
                        {renderMenu(item, 'other')}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        )}
      </div>

      <SidebarRenameModal
        open={renameTarget !== null}
        value={renameDraft}
        busy={busy}
        t={t}
        onChange={setRenameDraft}
        onClose={() => { setRenameTarget(null) }}
        onConfirm={confirmRename}
      />
    </div>
  )
}
