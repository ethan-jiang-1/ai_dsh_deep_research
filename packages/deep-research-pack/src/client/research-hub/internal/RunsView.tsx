/** 工作区 `drt_*` 研究档案列表视图（三位置聚合：当前 / archive / _abandoned），支持孤儿 Run 预填续跑。 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Pill, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  filterRunsCatalog,
  preferredFinalPathOf,
  type RunCatalogEntry,
  type RunCatalogResult,
  type RunLocation,
} from '../../../lib/workspace/runs-catalog.ts'
import { isProjectionReopened, type RunSessionMatch } from '../../../lib/events/research-projection.ts'
import { HubSearchInput } from './HubSearchInput.tsx'
import css from '../hub.module.css'

type LocationFilter = 'all' | RunLocation

export interface RunsViewProps extends PropsLocale<'deepResearchPack'> {
  readonly hasSession: boolean
  readonly loading: boolean
  readonly result: RunCatalogResult
  readonly sessionMatches?: Readonly<Record<string, RunSessionMatch | undefined>>
  readonly onRefresh: () => void
  readonly onEnterSession?: (sessionId: SessionId) => void
  readonly onOpenFinal: (finalPath: string, ownerSessionId: SessionId | null) => void
  readonly onResumeOrphan?: ((run: RunCatalogEntry) => void) | undefined
  readonly onStartResearch: () => void
}

function statusLabelOf(status: RunCatalogEntry['status'], t: PropsLocale<'deepResearchPack'>['t']): string {
  switch (status) {
    case 'delivered': return t('hubStatusDelivered')
    case 'reviewed_pass': return t('hubStatusPass')
    case 'reviewed_fail': return t('hubStatusFail')
    case 'reviewed_conflict': return t('hubStatusConflict')
    case 'archived': return t('hubStatusArchived')
    case 'abandoned': return t('hubStatusAbandoned')
    case 'unreadable': return t('hubStatusUnreadable')
    case 'in_progress': return t('hubStatusActive')
  }
}

function formatRunError(error: string, t: PropsLocale<'deepResearchPack'>['t']): string {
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

function statusToneOf(status: RunCatalogEntry['status']): 'success' | 'danger' | 'warning' | 'neutral' {
  switch (status) {
    case 'delivered':
    case 'reviewed_pass':
      return 'success'
    case 'reviewed_fail':
    case 'unreadable':
      return 'danger'
    case 'reviewed_conflict':
      return 'warning'
    case 'archived':
    case 'abandoned':
    case 'in_progress':
      return 'neutral'
  }
}

export function RunsView({
  hasSession,
  loading,
  result,
  sessionMatches,
  onRefresh,
  onEnterSession,
  onOpenFinal,
  onResumeOrphan,
  onStartResearch,
  t,
}: RunsViewProps): ReactNode {
  const [query, setQuery] = useState('')
  const [locationFilter, setLocationFilter] = useState<LocationFilter>('all')
  const [copyFeedback, setCopyFeedback] = useState<{ readonly path: string; readonly state: 'copied' | 'failed' } | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
  }, [])

  if (!hasSession) {
    return (
      <div className={css.emptyState}>
        <div>{t('hubNoSession')}</div>
        <Button variant="primary" size="sm" onClick={onStartResearch}>{t('hubNewResearch')}</Button>
      </div>
    )
  }

  const visible = filterRunsCatalog(result.runs, query, locationFilter)

  const setTimedFeedback = (path: string, state: 'copied' | 'failed') => {
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
    setCopyFeedback({ path, state })
    copyTimerRef.current = setTimeout(() => {
      setCopyFeedback(current => (current?.path === path && current.state === state ? null : current))
      copyTimerRef.current = null
    }, 2000)
  }

  const copyPath = (rootPath: string) => {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (clipboard === undefined || typeof clipboard.writeText !== 'function') {
      setTimedFeedback(rootPath, 'failed')
      return
    }
    void clipboard.writeText(rootPath).then(
      () => { setTimedFeedback(rootPath, 'copied') },
      () => { setTimedFeedback(rootPath, 'failed') },
    )
  }

  const filterOptions: readonly { readonly id: LocationFilter; readonly label: string }[] = [
    { id: 'all', label: t('hubFilterAll') },
    { id: 'active', label: t('hubFilterActive') },
    { id: 'archive', label: t('hubFilterArchive') },
    { id: 'abandoned', label: t('hubFilterAbandoned') },
  ]

  return (
    <div>
      <div className={css.toolbar}>
        <HubSearchInput value={query} placeholder={t('hubSearchRuns')} onChange={setQuery} />
        <div className={css.filterRow}>
          {filterOptions.map(opt => (
            <Pill
              key={opt.id}
              active={locationFilter === opt.id}
              aria-pressed={locationFilter === opt.id}
              onClick={() => { setLocationFilter(opt.id) }}
            >
              {opt.label}
            </Pill>
          ))}
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading}>
            {t('hubRefresh')}
          </Button>
        </div>
      </div>

      {result.dirErrors.map(err => (
        <div key={`${err.location}:${err.path}`} className={css.errorBox}>
          {t('hubDirError', { path: err.path, error: err.error })}
        </div>
      ))}

      {loading && result.runs.length === 0 && (
        <div className={css.emptyState}>{t('hubRunsLoading')}</div>
      )}

      {!loading && visible.length === 0 && (
        <div className={css.emptyState}>
          <div>{t('hubRunsEmpty')}</div>
          {result.runs.length === 0 && (
            <Button variant="primary" size="sm" onClick={onStartResearch}>{t('hubNewResearch')}</Button>
          )}
        </div>
      )}

      {visible.length > 0 && (
        <div className={css.grid}>
          {visible.map((run) => {
            const finalPath = preferredFinalPathOf(run)
            const copyState = copyFeedback?.path === run.rootPath ? copyFeedback.state : 'idle'
            const match = sessionMatches?.[run.rootPath]
            const ownedSessionId = match?.kind === 'owned' ? match.sessionId : null
            const matchedProj = match?.kind === 'owned' ? match.projection : null
            const isOrphan = sessionMatches !== undefined && match?.kind !== 'owned'
            const isLiveLocation = run.location === 'active'
            const isReopened = isLiveLocation && isProjectionReopened(matchedProj)
            const isActiveRun = isLiveLocation && (run.status === 'in_progress' || isReopened)
            const isHitlPending = isLiveLocation && matchedProj?.phase === 'hitl_pending'
            const preferEnterSession = isActiveRun || isHitlPending || (isLiveLocation && matchedProj?.phase === 'running')
            const badgeTone = isHitlPending ? 'warning' : isReopened ? 'warning' : statusToneOf(run.status)
            const badgeLabel = isHitlPending
              ? (matchedProj.hitlKind === 'hitl1'
                ? t('hubStatusHitl1')
                : matchedProj.hitlKind === 'hitl2'
                  ? t('hubStatusHitl2')
                  : t('hubStatusHitl'))
              : isReopened
                ? t('hubStatusActive')
                : statusLabelOf(run.status, t)
            return (
              <article
                key={run.rootPath}
                className={css.card}
                data-hub-run-slug={run.slug}
                data-hub-run-ownership={ownedSessionId !== null ? 'owned' : isOrphan ? 'orphan' : 'unknown'}
                data-hub-run-phase={isLiveLocation ? (isHitlPending ? 'hitl_pending' : isReopened ? 'running' : (matchedProj?.phase ?? run.status)) : run.status}
              >
                <div className={css.cardTop}>
                  <div className={css.cardTitle} title={run.title}>{run.title}</div>
                  <Tag tone={badgeTone}>{badgeLabel}</Tag>
                </div>
                <div className={css.cardPath}>{run.rootPath}</div>
                <div className={css.badgeRow}>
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
                  {isOrphan && (
                    <span data-testid="hub-orphan-badge"><Tag tone="outline">{t(isLiveLocation ? 'hubReadonlyOrphan' : 'hubReadonlyArchive')}</Tag></span>
                  )}
                </div>
                {run.error !== undefined && (
                  <div className={css.errorBox} title={run.error}>{formatRunError(run.error, t)}</div>
                )}
                <div className={css.cardFooter}>
                  {preferEnterSession && ownedSessionId !== null && onEnterSession !== undefined && (
                    <Button
                      variant="primary"
                      size="sm"
                      data-testid="hub-enter-session"
                      onClick={() => { onEnterSession(ownedSessionId) }}
                    >
                      {t('hubEnterSession')}
                    </Button>
                  )}
                  {isOrphan && isLiveLocation && run.status !== 'delivered' && onResumeOrphan !== undefined && (
                    <Button
                      variant="primary"
                      size="sm"
                      data-testid="run-resume-orphan-btn"
                      onClick={() => { onResumeOrphan(run) }}
                    >
                      {t('hubResumeOrphan')}
                    </Button>
                  )}
                  {finalPath !== null && (
                    <Button
                      variant={(preferEnterSession && ownedSessionId !== null && onEnterSession !== undefined) || (isOrphan && isLiveLocation && run.status !== 'delivered' && onResumeOrphan !== undefined) ? 'outline' : 'primary'}
                      size="sm"
                      data-testid="hub-open-final"
                      onClick={() => { onOpenFinal(finalPath, ownedSessionId) }}
                    >
                      {run.location === 'archive'
                        ? t('hubOpenArchiveFinal')
                        : run.location === 'abandoned'
                          ? t('hubOpenAbandonedDraft')
                          : isOrphan
                            ? t('hubOpenOrphanFinal')
                            : t('hubOpenFinal')}
                    </Button>
                  )}
                  {!preferEnterSession && ownedSessionId !== null && onEnterSession !== undefined && (
                    <Button
                      variant="outline"
                      size="sm"
                      data-testid="hub-open-session"
                      onClick={() => { onEnterSession(ownedSessionId) }}
                    >
                      {t('hubOpenSession')}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className={css.copyPathBtn}
                    title={t('hubCopyPath')}
                    data-copy-state={copyState}
                    onClick={() => { copyPath(run.rootPath) }}
                  >
                    {copyState === 'copied' ? t('hubCopied') : copyState === 'failed' ? t('hubCopyFailed') : t('hubCopyPath')}
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
