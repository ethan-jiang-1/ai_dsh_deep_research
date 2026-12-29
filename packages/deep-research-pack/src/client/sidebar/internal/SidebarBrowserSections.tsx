/**
 * SidebarBrowserSections.tsx —— 左侧栏参谋台各分组渲染段（进行中 / 研究报告 / 其他对话 / 已归档）。
 *
 * 与 `ResearchSidebarBrowser` 解耦渲染细节以保持单文件预算与职责单一，无独立副作用。
 * BUG-772：终稿缺失的交付行由书架降级到「其他对话」，用 warning 圆点 + 行 title 标注事实。
 */
import type { KeyboardEvent, MouseEvent, ReactNode, RefCallback } from 'react'
import {
  IconArchiveOutlineRegular,
  IconChevronDownOutlineRegular,
  IconChevronRightOutlineRegular,
  IconDeliverDocRegular,
  IconNewChatOutlineRegular,
  IconSearchOutlineRegular,
  IconPinFillRegular,
  StateDot,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  resolveSessionDotState,
  type ResearchRunProjection,
} from '../../../lib/events/research-projection.ts'
import {
  formatRelativeTime,
  type PartitionedSidebarSessions,
  type SidebarSessionItem,
} from '../../../lib/workspace/sidebar-partition.ts'
import css from '../ResearchSidebarBrowser.module.css'

export interface BrowserSessionRow extends SidebarSessionItem {
  readonly id: SessionId
  readonly pinned: boolean
  readonly persistedTitle?: string | undefined
}

export interface SidebarTimeLabels {
  readonly justNow: string
  readonly minutes: string
  readonly hours: string
  readonly days: string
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
  // BUG-771：交付过的报告被重开（更长回合写）→ 这一行属于「进行中」，文案说清楚是重跑。
  if (p.phase === 'delivered') return t('sidebarNoteRerun')
  if (!isLiveRunning) return p.phase === 'idle' ? t('sidebarNoteBound') : t('sidebarNotePaused')
  if (p.phase === 'intake') return t('sidebarNoteScoping')
  if (p.phase === 'idle') return t('sidebarNoteBound')
  return t('sidebarNoteResearching')
}

function onKeyActivate(event: KeyboardEvent, fn: () => void): void {
  if (event.target !== event.currentTarget) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    fn()
  }
}

function renderPinGlyph(pinned: boolean): ReactNode {
  return pinned
    ? <span className={css.pinGlyph} data-testid="research-sidebar-pin-glyph" aria-hidden="true"><IconPinFillRegular size={11} /></span>
    : null
}

export interface SidebarBrowserSectionsProps {
  readonly partitioned: PartitionedSidebarSessions<BrowserSessionRow>
  readonly currentSessionId: SessionId | undefined
  readonly nowMs: number
  readonly timeLabels: SidebarTimeLabels
  readonly showWorkspaceBar: boolean
  readonly isSearching: boolean
  readonly otherExpanded: boolean
  readonly archivedExpanded: boolean
  readonly sweeping: boolean
  readonly promotingId: SessionId | null
  readonly canRestore: boolean
  readonly searchToggleButton: ReactNode
  readonly scrollerRef?: RefCallback<HTMLElement> | undefined
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly renderMenu: (item: BrowserSessionRow, section: 'active' | 'delivered' | 'other') => ReactNode
  readonly onRowContextMenu?: ((id: SessionId, point: { readonly x: number; readonly y: number }) => void) | undefined
  readonly onOpenChat: (id: SessionId) => void
  readonly onOpenReport: (item: BrowserSessionRow) => void
  readonly onToggleOther: () => void
  readonly onOpenSweepConfirm: () => void
  readonly onRunPromote: (id: SessionId) => void
  readonly onToggleArchived: () => void
  readonly onRestoreArchived: (id: SessionId) => void
  readonly onOpenAllArchives?: (() => void) | undefined
}

/** 渲染参谋台滚动区内的分组列表（进行中、研究报告、折叠其他对话、已归档恢复）。 */
export function SidebarBrowserSections({
  partitioned,
  currentSessionId,
  nowMs,
  timeLabels,
  showWorkspaceBar,
  isSearching,
  otherExpanded,
  archivedExpanded,
  sweeping,
  promotingId,
  canRestore,
  searchToggleButton,
  scrollerRef,
  t,
  renderMenu,
  onRowContextMenu,
  onOpenChat,
  onOpenReport,
  onToggleOther,
  onOpenSweepConfirm,
  onRunPromote,
  onToggleArchived,
  onRestoreArchived,
  onOpenAllArchives,
}: SidebarBrowserSectionsProps): ReactNode {
  const totalVisibleMatches = partitioned.active.length + partitioned.delivered.length
    + partitioned.pending.length + partitioned.other.length
  const showDeliveredSection = !isSearching || partitioned.delivered.length > 0
  const showEmptySearch = isSearching && totalVisibleMatches === 0 && partitioned.archived.length === 0
  const searchTogglePlacedInActive = !showWorkspaceBar && partitioned.active.length > 0
  const searchTogglePlacedInDelivered = !showWorkspaceBar && !searchTogglePlacedInActive && showDeliveredSection
  const searchTogglePlacedInOther = !showWorkspaceBar && !searchTogglePlacedInActive
    && !searchTogglePlacedInDelivered && partitioned.other.length > 0
  const searchTogglePlacedInArchived = !showWorkspaceBar && !showEmptySearch && !searchTogglePlacedInActive
    && !searchTogglePlacedInDelivered && !searchTogglePlacedInOther && partitioned.archived.length > 0

  const handleContextMenu = (event: MouseEvent, id: SessionId): void => {
    if (onRowContextMenu === undefined) return
    event.preventDefault()
    event.stopPropagation()
    onRowContextMenu(id, { x: event.clientX, y: event.clientY })
  }

  return (
    <div ref={scrollerRef} className={css.scrollArea} role="tree" aria-label={t('sidebarSessionsTreeAria')}>
      {showEmptySearch ? (
        <div data-testid="research-sidebar-search-empty">
          {!showWorkspaceBar && (
            <div className={css.sectionHeader}>
              <span className={css.sectionHeaderLeft} />
              {searchToggleButton}
            </div>
          )}
          <div className={css.emptyHint} data-testid="research-sidebar-no-matches">
            {t('sidebarNoMatches')}
          </div>
        </div>
      ) : (
        <>
          {partitioned.active.length > 0 && (
            <section role="group" data-sidebar-section="active" aria-label={t('sidebarSectionActive')}>
              <div className={css.sectionHeader}>
                <span className={css.sectionHeaderLeft}>
                  <span>{t('sidebarSectionActive')}</span>
                  <span className={css.countPill}>{partitioned.active.length}</span>
                </span>
                {searchTogglePlacedInActive && searchToggleButton}
              </div>
              {partitioned.active.map((item) => {
                const proj = item.projection
                if (proj === null) return null
                const isSelected = item.id === currentSessionId
                const relTime = formatRelativeTime(item.updatedAt, nowMs, timeLabels)
                const menu = renderMenu(item, 'active')
                if (proj.phase === 'hitl_pending') {
                  return (
                    <div
                      key={item.id}
                      role="treeitem"
                      aria-selected={isSelected}
                      tabIndex={0}
                      data-row-key={`session:${item.id}`}
                      data-research-row-phase={proj.phase}
                      data-research-row-slug={proj.slug ?? ''}
                      className={cx(css.hitlCard, isSelected && css.rowActive)}
                      onClick={() => { onOpenChat(item.id) }}
                      onContextMenu={(e) => { handleContextMenu(e, item.id) }}
                      onKeyDown={(e) => { onKeyActivate(e, () => { onOpenChat(item.id) }) }}
                    >
                      <div className={css.hitlTop}>
                        <StateDot state="warning" size={8} />
                        <span className={css.hitlTitle} title={item.title}>{item.title}</span>
                        {renderPinGlyph(item.pinned)}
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
                const dotState = resolveSessionDotState(proj, isLiveRunning)
                return (
                  <div
                    key={item.id}
                    role="treeitem"
                    aria-selected={isSelected}
                    tabIndex={0}
                    data-row-key={`session:${item.id}`}
                    data-research-row-phase={proj.phase}
                    data-research-row-slug={proj.slug ?? ''}
                    className={cx(css.runningRow, isSelected && css.rowActive)}
                    onClick={() => { onOpenChat(item.id) }}
                    onContextMenu={(e) => { handleContextMenu(e, item.id) }}
                    onKeyDown={(e) => { onKeyActivate(e, () => { onOpenChat(item.id) }) }}
                  >
                    <span className={css.runningDotWrap}><StateDot state={dotState} size={8} /></span>
                    <span className={css.runningBody}>
                      <div className={css.runningTitle} title={item.title}>{item.title}</div>
                      <div className={cx(css.runningSub, !isLiveRunning && css.pausedSub)}>{activeNoteOf(proj, isLiveRunning, t)}</div>
                    </span>
                    {renderPinGlyph(item.pinned)}
                    {relTime !== '' && <span className={css.rowTime}>{relTime}</span>}
                    <span className={css.rowActions}>{menu}</span>
                  </div>
                )
              })}
            </section>
          )}

          {showDeliveredSection && (
            <section role="group" data-sidebar-section="delivered" aria-label={t('sidebarSectionReports')}>
              <div className={css.sectionHeader}>
                <span className={css.sectionHeaderLeft}>
                  <span>{t('sidebarSectionReports')}</span>
                  <span className={css.countPill}>{partitioned.delivered.length}</span>
                </span>
                <span className={css.sectionHeaderRight}>
                  {onOpenAllArchives !== undefined && (
                    <button
                      type="button"
                      className={css.allArchivesBtn}
                      data-testid="sidebar-all-archives-link"
                      onClick={onOpenAllArchives}
                    >
                      {t('sidebarAllArchives')}
                    </button>
                  )}
                  {searchTogglePlacedInDelivered && searchToggleButton}
                </span>
              </div>
              {partitioned.delivered.length === 0 ? (
                <div className={css.emptyHint}>{t('sidebarReportsEmpty')}</div>
              ) : (
                partitioned.delivered.map((item) => {
                  const proj = item.projection
                  if (proj === null) return null
                  const isSelected = item.id === currentSessionId
                  const relTime = formatRelativeTime(item.updatedAt, nowMs, timeLabels)
                  return (
                    <div
                      key={item.id}
                      role="treeitem"
                      aria-selected={isSelected}
                      tabIndex={0}
                      data-row-key={`session:${item.id}`}
                      data-research-row-phase={proj.phase}
                      data-research-row-slug={proj.slug ?? ''}
                      className={cx(css.itemRow, isSelected && css.rowActive)}
                      onClick={() => { onOpenReport(item) }}
                      onContextMenu={(e) => { handleContextMenu(e, item.id) }}
                      onKeyDown={(e) => { onKeyActivate(e, () => { onOpenReport(item) }) }}
                    >
                      <span className={css.rowLead} aria-hidden="true"><IconDeliverDocRegular size={14} /></span>
                      <span className={css.rowTitle} title={item.title}>{item.title}</span>
                      {renderPinGlyph(item.pinned)}
                      {relTime !== '' && <span className={css.rowTime}>{relTime}</span>}
                      <span className={css.rowActions}>{renderMenu(item, 'delivered')}</span>
                    </div>
                  )
                })
              )}
            </section>
          )}

          {partitioned.pending.length > 0 && (
            <section role="group" data-sidebar-section="pending" aria-label={t('sidebarSectionPending')}>
              <div className={css.sectionHeader}>
                <span className={css.sectionHeaderLeft}>
                  <span>{t('sidebarSectionPending')}</span>
                  <span className={css.countPill}>{partitioned.pending.length}</span>
                </span>
              </div>
              <div className={css.emptyHint}>{t('sidebarPendingHint')}</div>
              {partitioned.pending.map((item) => {
                const isSelected = item.id === currentSessionId
                const relTime = formatRelativeTime(item.updatedAt, nowMs, timeLabels)
                return (
                  <div
                    key={item.id}
                    role="treeitem"
                    aria-selected={isSelected}
                    tabIndex={0}
                    data-row-key={`session:${item.id}`}
                    data-research-row-pending="true"
                    className={cx(css.itemRow, isSelected && css.rowActive)}
                    onClick={() => { onOpenChat(item.id) }}
                    onContextMenu={(e) => { handleContextMenu(e, item.id) }}
                    onKeyDown={(e) => { onKeyActivate(e, () => { onOpenChat(item.id) }) }}
                  >
                    <span className={css.rowLead} aria-hidden="true"><IconSearchOutlineRegular size={13} /></span>
                    <span className={css.rowTitle} title={item.title}>{item.title}</span>
                    {relTime !== '' && <span className={css.rowTime}>{relTime}</span>}
                  </div>
                )
              })}
            </section>
          )}

          {partitioned.other.length > 0 && (
            <section role="group" data-sidebar-section="other" aria-label={t('sidebarSectionOther')}>
              <div className={css.otherDivider} />
              <div className={css.otherHeaderRow}>
                <button
                  type="button"
                  className={css.otherToggle}
                  data-row-key="overflow:other-chats"
                  aria-expanded={otherExpanded}
                  onClick={onToggleOther}
                >
                  {otherExpanded ? <IconChevronDownOutlineRegular size={12} /> : <IconChevronRightOutlineRegular size={12} />}
                  <span>{t('sidebarSectionOther')}</span>
                  <span className={css.countPill}>{partitioned.other.length}</span>
                </button>
                {otherExpanded && partitioned.staleOtherIds.length > 0 && (
                  <button
                    type="button"
                    className={css.sweepBtn}
                    data-testid="research-sidebar-sweep-other"
                    disabled={sweeping}
                    onClick={onOpenSweepConfirm}
                  >
                    {t('sidebarSweepOld')}
                  </button>
                )}
                {searchTogglePlacedInOther && searchToggleButton}
              </div>
              {otherExpanded && (
                <div className={css.otherList}>
                  {partitioned.other.map((item) => {
                    const isSelected = item.id === currentSessionId
                    const relTime = formatRelativeTime(item.updatedAt, nowMs, timeLabels)
                    // BUG-772：终稿文件已不在盘的交付不再占「研究报告」书架，落这里并带警示标；
                    // 点击进会话（不再直开打不开的终稿页签）。
                    const finalMissing = item.finalAvailability === 'missing'
                    return (
                      <div
                        key={item.id}
                        role="treeitem"
                        aria-selected={isSelected}
                        tabIndex={0}
                        data-row-key={`session:${item.id}`}
                        data-research-final={finalMissing ? 'missing' : undefined}
                        title={finalMissing ? `${item.title} · ${t('sidebarNoteFinalMissing')}` : undefined}
                        className={cx(css.itemRow, css.otherRow, isSelected && css.rowActive)}
                        onClick={() => { onOpenChat(item.id) }}
                        onContextMenu={(e) => { handleContextMenu(e, item.id) }}
                        onKeyDown={(e) => { onKeyActivate(e, () => { onOpenChat(item.id) }) }}
                      >
                        {finalMissing
                          ? (
                            <span className={cx(css.rowLead, css.rowLeadWarn)} role="img" aria-label={t('sidebarNoteFinalMissing')}>
                              <StateDot state="warning" size={8} />
                            </span>
                          )
                          : <span className={cx(css.rowLead, css.otherLead)} aria-hidden="true"><IconNewChatOutlineRegular size={13} /></span>}
                        <span className={css.rowTitle} title={item.title}>{item.title}</span>
                        {renderPinGlyph(item.pinned)}
                        {relTime !== '' && <span className={css.rowTime}>{relTime}</span>}
                        <span className={css.rowActions}>
                          <button
                            type="button"
                            className={css.quickChip}
                            data-testid={`research-sidebar-promote-${item.id}`}
                            disabled={promotingId === item.id}
                            onClick={(event) => {
                              event.stopPropagation()
                              onRunPromote(item.id)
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
        </>
      )}

      {partitioned.archived.length > 0 && (
        <section data-sidebar-section="archived" aria-label={t('sidebarSectionArchived')}>
          <div className={css.otherDivider} />
          <div className={css.otherHeaderRow}>
            <button
              type="button"
              className={css.otherToggle}
              data-row-key="overflow:archived-chats"
              aria-expanded={archivedExpanded}
              onClick={onToggleArchived}
            >
              {archivedExpanded ? <IconChevronDownOutlineRegular size={12} /> : <IconChevronRightOutlineRegular size={12} />}
              <span>{t('sidebarSectionArchived')}</span>
              <span className={css.countPill}>{partitioned.archived.length}</span>
            </button>
            {searchTogglePlacedInArchived && searchToggleButton}
          </div>
          {archivedExpanded && (
            <div className={css.otherList}>
              {partitioned.archived.map(item => (
                <div
                  key={item.id}
                  role="treeitem"
                  aria-selected={false}
                  tabIndex={0}
                  data-row-key={`archived:${item.id}`}
                  className={cx(css.itemRow, css.otherRow)}
                >
                  <span className={cx(css.rowLead, css.otherLead)} aria-hidden="true"><IconArchiveOutlineRegular size={13} /></span>
                  <span className={css.rowTitle} title={item.title}>{item.title}</span>
                  {canRestore && (
                    <button
                      type="button"
                      className={css.restoreBtn}
                      data-testid={`research-sidebar-restore-${item.id}`}
                      onClick={() => { onRestoreArchived(item.id) }}
                    >
                      {t('sidebarMenuRestore')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
