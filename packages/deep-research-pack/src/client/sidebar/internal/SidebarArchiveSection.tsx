/**
 * SidebarArchiveSection.tsx —— 左侧栏底部「研究档案」抽屉（方案 A 绿框落点）。
 *
 * 特点：
 * - 与主区旧 3 列大卡片完全不同：采用适合窄侧栏的高密度单行目录项 + 紧凑状态微标；
 * - 默认「补位」模式仅露出上方「进行中 / 研究报告」未覆盖的增量资产（归档 / 停放 / 孤儿 / 读取失败或审查异常），
 *   一键切「全部」可查看工作区全部 `drt_*` 目录；
 * - 悬停使用 DSH 原生 `HoverCard` + `HoverCardGroup` 呈现完整课题名、目录路径、证据数、版本与错误详情；
 *   行菜单展开或窄屏抽屉态自动禁用 HoverCard 防遮挡。
 */
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import {
  HoverCard,
  HoverCardGroup,
  IconBrowseOutlineRegular,
  IconChevronDownOutlineRegular,
  IconChevronRightOutlineRegular,
  IconCopyOutlineRegular,
  IconEllipsisOutlineRegular,
  IconNewChatOutlineRegular,
  IconRefreshOutlineRegular,
  IconSparkleRegular,
  Menu,
  StateDot,
  Tag,
  Tooltip,
  type MenuEntry,
  type StateDotState,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  isProjectionReopened,
  type RunSessionMatch,
} from '../../../lib/events/research-projection.ts'
import {
  preferredFinalPathOf,
  type PartitionedSidebarArchives,
  type RunCatalogEntry,
  type SidebarArchiveItem,
} from '../../../lib/workspace/runs-catalog.ts'
import type { SidebarArchiveDirErrorWithWorkspace, SidebarArchiveEntryWithWorkspace } from '../useSidebarArchives.ts'
import css from '../ResearchSidebarBrowser.module.css'

export type SidebarArchiveMode = 'delta' | 'all'

export interface SidebarArchiveSectionProps {
  readonly sectionRef?: ((el: HTMLElement | null) => void) | undefined
  readonly partitioned: PartitionedSidebarArchives<SidebarArchiveEntryWithWorkspace, RunSessionMatch>
  readonly mode: SidebarArchiveMode
  readonly expanded: boolean
  readonly isSearching: boolean
  readonly loading: boolean
  readonly dirErrors: readonly SidebarArchiveDirErrorWithWorkspace[]
  readonly unscannedWorkspaces: readonly string[]
  readonly openMenuKey: string | null
  readonly menuAnchorPoint?: { readonly x: number; readonly y: number } | undefined
  readonly hoverDisabled: boolean
  readonly t: PropsLocale<'deepResearchPack'>['t']
  readonly onToggleExpanded: () => void
  readonly onModeChange: (next: SidebarArchiveMode) => void
  readonly onRefresh: () => void
  readonly onRepairReceipt?: ((item: SidebarArchiveItem<SidebarArchiveEntryWithWorkspace, RunSessionMatch>) => void) | undefined
  readonly onMenuOpenChange: (key: string | null, point?: { readonly x: number; readonly y: number }) => void
  readonly onEnterSession: (sessionId: SessionId) => void
  readonly onOpenFinal: (finalPath: string, targetSessionId: SessionId) => void
  readonly onResumeOrphan: (run: SidebarArchiveEntryWithWorkspace) => void
  readonly onCopyPath: (rootPath: string) => void
}

function cx(...parts: readonly (string | false | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

function badgeToneClassOf(tone: 'success' | 'danger' | 'warning' | 'neutral'): string | undefined {
  switch (tone) {
    case 'success': return css.archiveBadgeSuccess
    case 'danger': return css.archiveBadgeDanger
    case 'warning': return css.archiveBadgeWarning
    case 'neutral': return css.archiveBadgeNeutral
  }
}

function onKeyActivate(event: KeyboardEvent, fn: () => void): void {
  if (event.target !== event.currentTarget) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    fn()
  }
}

export function formatArchiveRunError(error: string, t: PropsLocale<'deepResearchPack'>['t']): string {
  switch (error) {
    case 'delivered.json invalid': return t('hubRunErrDeliveredInvalid')
    case 'delivered.json empty': return t('hubRunErrDeliveredEmpty')
    case 'delivered.json unreadable': return t('hubRunErrDeliveredUnreadable')
    case 'review/readiness.json invalid': return t('hubRunErrReadinessInvalid')
    case 'review/readiness.json unreadable': return t('hubRunErrReadinessUnreadable')
    case 'question.md unreadable': return t('hubRunErrQuestionUnreadable')
    case 'review.md unreadable': return t('hubRunErrReviewUnreadable')
    default: return error
  }
}

function statusMetaOf(
  item: SidebarArchiveItem,
  match: RunSessionMatch | undefined,
  t: PropsLocale<'deepResearchPack'>['t'],
): {
  readonly dot: StateDotState
  readonly tone: 'success' | 'danger' | 'warning' | 'neutral'
  readonly badge: string
  readonly fullLabel: string
  readonly phaseAttr: string
} {
  const { run, isOrphan } = item
  const matchedProj = match?.kind === 'owned' ? match.projection : null
  const isLive = run.location === 'active'
  const isReopened = isLive && isProjectionReopened(matchedProj)
  const isHitl = isLive && matchedProj?.phase === 'hitl_pending'

  if (isHitl) {
    const fullLabel = matchedProj.hitlKind === 'hitl1'
      ? t('hubStatusHitl1')
      : matchedProj.hitlKind === 'hitl2'
        ? t('hubStatusHitl2')
        : t('hubStatusHitl')
    return { dot: 'warning', tone: 'warning', badge: t('sidebarArchiveBadgeWait'), fullLabel, phaseAttr: 'hitl_pending' }
  }
  if (run.status === 'unreadable') {
    return { dot: 'error', tone: 'danger', badge: t('sidebarArchiveBadgeError'), fullLabel: t('hubStatusUnreadable'), phaseAttr: 'unreadable' }
  }
  if (run.status === 'reviewed_fail') {
    return { dot: 'error', tone: 'danger', badge: t('sidebarArchiveBadgeFail'), fullLabel: t('hubStatusFail'), phaseAttr: 'reviewed_fail' }
  }
  if (run.status === 'reviewed_conflict') {
    return { dot: 'warning', tone: 'warning', badge: t('sidebarArchiveBadgeConflict'), fullLabel: t('hubStatusConflict'), phaseAttr: 'reviewed_conflict' }
  }
  if (run.location === 'abandoned') {
    return { dot: 'idle', tone: 'neutral', badge: t('sidebarArchiveBadgeAbandoned'), fullLabel: t('hubStatusAbandoned'), phaseAttr: 'abandoned' }
  }
  if (run.location === 'archive') {
    return { dot: 'idle', tone: 'neutral', badge: t('sidebarArchiveBadgeArchived'), fullLabel: t('hubStatusArchived'), phaseAttr: 'archived' }
  }
  if (isReopened) {
    return { dot: 'ongoing', tone: 'warning', badge: t('sidebarArchiveBadgeActive'), fullLabel: t('hubStatusActive'), phaseAttr: 'running' }
  }
  if (isOrphan && run.status !== 'delivered') {
    return { dot: 'warning', tone: 'warning', badge: t('sidebarArchiveBadgeOrphan'), fullLabel: t('hubReadonlyOrphan'), phaseAttr: run.status }
  }
  if (run.status === 'in_progress') {
    return { dot: 'ongoing', tone: 'neutral', badge: t('sidebarArchiveBadgeActive'), fullLabel: t('hubStatusActive'), phaseAttr: matchedProj?.phase ?? 'in_progress' }
  }
  if (run.status === 'reviewed_pass') {
    return { dot: 'done', tone: 'success', badge: t('sidebarArchiveBadgePass'), fullLabel: t('hubStatusPass'), phaseAttr: 'reviewed_pass' }
  }
  const ver = run.latestFinalVersion ?? run.latestReaderVersion
  return {
    dot: 'done',
    tone: 'success',
    badge: ver !== null ? `v${String(ver)}` : t('sidebarArchiveBadgeDone'),
    fullLabel: t('hubStatusDelivered'),
    phaseAttr: 'delivered',
  }
}

function openFinalLabelOf(run: RunCatalogEntry, isOrphan: boolean, t: PropsLocale<'deepResearchPack'>['t']): string {
  if (run.location === 'archive') return t('hubOpenArchiveFinal')
  if (run.location === 'abandoned') return t('hubOpenAbandonedDraft')
  if (isOrphan) return t('hubOpenOrphanFinal')
  return t('hubOpenFinal')
}

export function SidebarArchiveSection({
  sectionRef,
  partitioned,
  mode,
  expanded,
  isSearching,
  loading,
  dirErrors,
  unscannedWorkspaces,
  openMenuKey,
  menuAnchorPoint,
  hoverDisabled,
  t,
  onToggleExpanded,
  onModeChange,
  onRefresh,
  onRepairReceipt,
  onMenuOpenChange,
  onEnterSession,
  onOpenFinal,
  onResumeOrphan,
  onCopyPath,
}: SidebarArchiveSectionProps): ReactNode {
  const effectiveMode: SidebarArchiveMode = isSearching ? 'all' : mode
  const visibleItems = effectiveMode === 'delta' ? partitioned.delta : partitioned.all
  const hasAnyContent = partitioned.all.length > 0 || dirErrors.length > 0 || unscannedWorkspaces.length > 0

  if (isSearching && visibleItems.length === 0) return null
  if (!isSearching && !hasAnyContent) return null

  const headerCount = effectiveMode === 'delta' ? partitioned.delta.length : partitioned.all.length
  const showModeToggle = !isSearching && partitioned.all.length > 0 && partitioned.delta.length !== partitioned.all.length

  const handleContextMenu = (event: MouseEvent, key: string): void => {
    event.preventDefault()
    event.stopPropagation()
    onMenuOpenChange(key, { x: event.clientX, y: event.clientY })
  }

  return (
    <section
      ref={sectionRef}
      role="group"
      data-sidebar-section="archives"
      data-testid="sidebar-archives-section"
      aria-label={t('hubTabRuns')}
    >
      <div className={css.otherDivider} />
      <div className={css.archiveHeaderRow}>
        <button
          type="button"
          className={css.otherToggle}
          data-row-key="overflow:research-archives"
          data-testid="sidebar-archives-toggle"
          aria-expanded={expanded}
          onClick={onToggleExpanded}
        >
          {expanded ? <IconChevronDownOutlineRegular size={12} /> : <IconChevronRightOutlineRegular size={12} />}
          <span>{t('hubTabRuns')}</span>
          <span className={css.countPill} data-testid="sidebar-archives-count">{headerCount}</span>
        </button>

        <span className={css.archiveHeaderTools}>
          {showModeToggle && (
            <span className={css.archiveModeSeg} role="group" aria-label={t('sidebarArchiveModeAria')}>
              <button
                type="button"
                className={css.archiveModeBtn}
                data-testid="sidebar-archives-mode-delta"
                aria-pressed={mode === 'delta'}
                onClick={() => { onModeChange('delta') }}
              >
                {t('sidebarArchiveModeDelta')}
              </button>
              <button
                type="button"
                className={css.archiveModeBtn}
                data-testid="sidebar-archives-mode-all"
                aria-pressed={mode === 'all'}
                onClick={() => { onModeChange('all') }}
              >
                {t('hubFilterAll')}
              </button>
            </span>
          )}
          <Tooltip label={t('hubRefresh')} side="bottom" delayMs={500}>
            <button
              type="button"
              className={css.tinyIconBtn}
              data-testid="sidebar-archives-refresh"
              aria-label={t('hubRefresh')}
              disabled={loading}
              onClick={onRefresh}
            >
              <IconRefreshOutlineRegular size={12} />
            </button>
          </Tooltip>
        </span>
      </div>

      {expanded && (
        <div className={css.archiveList} data-testid="sidebar-archives-list">
          {dirErrors.map(err => (
            <div key={`${err.workspacePath ?? err.workspaceTitle ?? ''}:${err.location}:${err.path}`} role="alert" className={css.archiveDirError}>
              <span>{t('hubDirError', { path: err.path, error: err.error })}</span>
              <button type="button" className={css.archiveRetryBtn} onClick={onRefresh}>{t('retry')}</button>
            </div>
          ))}

          {visibleItems.length === 0 && dirErrors.length === 0 ? (
            <div className={css.emptyHint}>
              {loading ? t('hubRunsLoading') : t('sidebarArchiveDeltaEmpty')}
            </div>
          ) : (
            <HoverCardGroup>
              {visibleItems.map((item) => {
                const { run, match } = item
                const ownedSessionId = match?.kind === 'owned' ? match.sessionId : null
                const matchedProj = match?.kind === 'owned' ? match.projection : null
                const isLive = run.location === 'active'
                const isReopened = isLive && isProjectionReopened(matchedProj)
                const isHitl = isLive && matchedProj?.phase === 'hitl_pending'
                const preferEnterSession = isLive && (run.status === 'in_progress' || isReopened || isHitl || matchedProj?.phase === 'running')
                const canResumeOrphan = item.isOrphan && isLive && run.status !== 'delivered'
                const finalPath = preferredFinalPathOf(run)
                const targetSessionId = ownedSessionId ?? run.anchorSessionId
                const meta = statusMetaOf(item, match, t)
                const rowKey = `${run.workspacePath ?? ''}\u0000${run.rootPath}`
                const menuOpen = openMenuKey === rowKey

                const activatePrimary = (): void => {
                  if (preferEnterSession && ownedSessionId !== null) {
                    onEnterSession(ownedSessionId)
                    return
                  }
                  if (canResumeOrphan) {
                    onResumeOrphan(run)
                    return
                  }
                  if (finalPath !== null) {
                    onOpenFinal(finalPath, targetSessionId)
                    return
                  }
                  if (ownedSessionId !== null) {
                    onEnterSession(ownedSessionId)
                    return
                  }
                  onCopyPath(run.rootPath)
                }

                const primaryHint = preferEnterSession && ownedSessionId !== null
                  ? t('hubEnterSession')
                  : canResumeOrphan
                    ? t('hubResumeOrphan')
                    : finalPath !== null
                      ? openFinalLabelOf(run, item.isOrphan, t)
                      : ownedSessionId !== null
                        ? t('hubOpenSession')
                        : t('hubCopyPath')

                const menuItems: MenuEntry[] = []
                if (preferEnterSession && ownedSessionId !== null) {
                  menuItems.push({ id: 'enter-session', label: t('hubEnterSession'), icon: <IconNewChatOutlineRegular size={14} /> })
                }
                if (canResumeOrphan) {
                  menuItems.push({ id: 'resume-orphan', label: t('hubResumeOrphan'), icon: <IconSparkleRegular size={14} /> })
                }
                if (finalPath !== null) {
                  menuItems.push({
                    id: 'open-final',
                    label: openFinalLabelOf(run, item.isOrphan, t),
                    icon: <IconBrowseOutlineRegular size={14} />,
                  })
                }
                if (!preferEnterSession && ownedSessionId !== null) {
                  menuItems.push({ id: 'open-session', label: t('hubOpenSession'), icon: <IconNewChatOutlineRegular size={14} /> })
                }
                if (run.error === 'delivered.json invalid' && onRepairReceipt !== undefined) {
                  menuItems.push({ id: 'repair-receipt', label: t('statusRepairReceipt'), icon: <IconRefreshOutlineRegular size={14} /> })
                }
                if (menuItems.length > 0) menuItems.push({ type: 'separator', id: 'sep-copy' })
                menuItems.push({ id: 'copy-path', label: t('hubCopyPath'), icon: <IconCopyOutlineRegular size={14} /> })

                const hoverContent = (
                  <div className={css.archiveHoverCard} data-testid={`sidebar-archive-hover-${run.slug}`}>
                    <div className={css.archiveHoverTop}>
                      <span className={css.archiveHoverTitle}>{run.title}</span>
                      <Tag tone={meta.tone}>{meta.fullLabel}</Tag>
                    </div>
                    <div className={css.archiveHoverPath}>{run.rootPath}</div>
                    <div className={css.archiveHoverTags}>
                      <Tag tone={run.evidenceCount === null ? 'danger' : 'neutral'}>
                        {run.evidenceCount === null
                          ? t('hubEvidenceUnknown')
                          : t('hubEvidenceBadge', { count: String(run.evidenceCount) })}
                      </Tag>
                      {run.latestReaderVersion !== null && (
                        <Tag tone="success">{t('hubReaderBadge', { version: String(run.latestReaderVersion) })}</Tag>
                      )}
                      {run.latestFinalVersion !== null && (
                        <Tag tone="neutral">{t('hubVersionBadge', { version: String(run.latestFinalVersion) })}</Tag>
                      )}
                      {item.isOrphan && (
                        <Tag tone="outline">{t(isLive ? 'hubReadonlyOrphan' : 'hubReadonlyArchive')}</Tag>
                      )}
                      {run.workspaceTitle !== undefined && (
                        <Tag tone="outline">{run.workspaceTitle}</Tag>
                      )}
                    </div>
                    {run.error !== undefined && (
                      <div className={css.archiveHoverError}>{formatArchiveRunError(run.error, t)}</div>
                    )}
                    {run.error === 'delivered.json invalid' && onRepairReceipt !== undefined && (
                      <button
                        type="button"
                        className={css.archiveRepairBtn}
                        data-testid={`sidebar-archive-repair-${run.slug}`}
                        title={t('statusRepairReceiptHint')}
                        onClick={(event) => {
                          event.stopPropagation()
                          onRepairReceipt(item)
                        }}
                      >
                        {t('statusRepairReceipt')}
                      </button>
                    )}
                    <div className={css.archiveHoverFoot}>{primaryHint}</div>
                  </div>
                )

                const rowNode = (
                  <div
                    role="treeitem"
                    aria-selected={false}
                    tabIndex={0}
                    data-row-key={`archive:${rowKey}`}
                    data-testid={`sidebar-archive-row-${run.slug}`}
                    data-hub-run-slug={run.slug}
                    data-hub-run-ownership={ownedSessionId !== null ? 'owned' : 'orphan'}
                    data-hub-run-phase={meta.phaseAttr}
                    className={cx(css.itemRow, css.archiveRow)}
                    onClick={activatePrimary}
                    onContextMenu={(event) => { handleContextMenu(event, rowKey) }}
                    onKeyDown={(event) => { onKeyActivate(event, activatePrimary) }}
                  >
                    <span className={css.rowLead} aria-hidden="true">
                      <StateDot state={meta.dot} size={7} />
                    </span>
                    <span className={css.rowTitle} title={run.error !== undefined ? `${run.title} · ${formatArchiveRunError(run.error, t)}` : run.title}>
                      {run.title}
                    </span>
                    <span className={cx(css.archiveBadge, badgeToneClassOf(meta.tone))} data-tone={meta.tone}>
                      {meta.badge}
                    </span>
                    <span className={css.rowActions} onClick={(e) => { e.stopPropagation() }}>
                      <Menu
                        open={menuOpen}
                        onClose={() => { onMenuOpenChange(null) }}
                        items={menuItems}
                        onSelect={(id) => {
                          onMenuOpenChange(null)
                          if ((id === 'enter-session' || id === 'open-session') && ownedSessionId !== null) {
                            onEnterSession(ownedSessionId)
                          } else if (id === 'resume-orphan') {
                            onResumeOrphan(run)
                          } else if (id === 'open-final' && finalPath !== null) {
                            onOpenFinal(finalPath, targetSessionId)
                          } else if (id === 'repair-receipt') {
                            onRepairReceipt?.(item)
                          } else if (id === 'copy-path') {
                            onCopyPath(run.rootPath)
                          }
                        }}
                        align="end"
                        dense
                        portal
                        autoFocus
                        contextual={menuOpen && menuAnchorPoint !== undefined}
                        anchorPoint={menuOpen ? menuAnchorPoint : undefined}
                        anchor={(
                          <button
                            type="button"
                            className={css.tinyIconBtn}
                            aria-label={t('sidebarMenuMoreAria')}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                            data-testid={`sidebar-archive-menu-${run.slug}`}
                            onClick={(event) => {
                              event.stopPropagation()
                              onMenuOpenChange(menuOpen ? null : rowKey)
                            }}
                          >
                            <IconEllipsisOutlineRegular size={13} />
                          </button>
                        )}
                      />
                    </span>
                  </div>
                )

                return (
                  <HoverCard
                    key={rowKey}
                    anchor={rowNode}
                    content={hoverContent}
                    variant="compact"
                    side="end"
                    surface="theme"
                    openDelayMs={220}
                    grouped
                    disabled={hoverDisabled || openMenuKey !== null}
                  />
                )
              })}
            </HoverCardGroup>
          )}

          {unscannedWorkspaces.length > 0 && (
            <div className={css.emptyHint} data-testid="sidebar-archives-unscanned">
              {t('sidebarArchiveUnscanned', { workspaces: unscannedWorkspaces.join(t('listSeparator')) })}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
