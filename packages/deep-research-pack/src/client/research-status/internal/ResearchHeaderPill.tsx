/**
 * ResearchHeaderPill — 会话顶栏研究状态胶囊（conversation.session.header.actions）。
 * 共享 Layer-0 RunSessionStore 单条 journal 流与回执轻扫描（无 full 订阅时按需扫描，有 full 订阅时零额外 I/O）。
 */
import { useEffect, useMemo, type ReactNode } from 'react'
import { HoverCard, StateDot, TextShimmer, type StateDotState } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isRerunPendingDelivery } from '../../../lib/run/client-run.ts'
import {
  finalVersionOfPath,
  latestFinalDeliveryForSlug,
  latestPresentedFinalVersionForSlug,
  type RunSource,
} from '../../../lib/run/bundle.ts'
import { foldResearchRunEvents, isProjectionReopened } from '../../../lib/events/research-projection.ts'
import { activeWorkerCountOf, isLiveRunActivity, runActivityOf } from '../../../lib/events/run-activity.ts'
import { streamFailureOf } from '../../../lib/events/stream-failure.ts'
import type { Follow } from '../../contract/session-follow.ts'
import { useRunSession, type RunSessionStore } from '../../contract/run-session-store.ts'
import { sessionRunningOf, useObservedSessionId } from '../../contract/session-observation.ts'
import { sessionHookOf } from '../../contract/dsh-seam.ts'
import { deliveredPathOf } from '../../contract/cross-panel-state.ts'
import {
  finalAvailabilityOf,
  useFinalAvailability,
  type FinalAvailabilityStore,
} from '../../contract/final-availability-store.ts'
import css from '../ResearchHeaderPill.module.css'

export interface ResearchHeaderPillInjected {
  readonly follow: Follow
  readonly openStatus: () => void
  readonly openFinal: (sessionId: SessionId, path: string, expectedSessionId?: SessionId) => void
  readonly runSource?: (sessionId: SessionId) => RunSource
  /** 终稿可用性单一事实（BUG-772）：绿点只在终稿此刻真的在盘时亮。 */
  readonly finalAvailability?: FinalAvailabilityStore | undefined
  /** 共享 Layer-0 会话状态与扫描 Store（可选，缺省按 follow 自动去重）。 */
  readonly runSessionStore?: RunSessionStore | undefined
}

export type ResearchHeaderPillProps = PropsRuntime<'conversation.session.header.actions'>
  & PropsLocale<'deepResearchPack'>
  & ResearchHeaderPillInjected

function eventTypeOf(raw: unknown): unknown {
  return typeof raw === 'object' && raw !== null ? Reflect.get(raw, 'type') : undefined
}

function hasOpenTurn(events: readonly unknown[]): boolean {
  let open = false
  for (const raw of events) {
    const type = eventTypeOf(raw)
    if (type === 'turn/start') open = true
    else if (type === 'turn/end') open = false
  }
  return open
}

export function ResearchHeaderPill(props: ResearchHeaderPillProps): ReactNode {
  const { sessionId: ownSessionId, follow, openStatus, openFinal, runSource, finalAvailability, runSessionStore, t } = props
  const sessionHook = sessionHookOf(props)
  const sessionId = useObservedSessionId(sessionHook, ownSessionId)
  const sessionRunning = sessionHook?.(snapshot => sessionRunningOf(snapshot)) ?? false
  const subagentCatalog = props.useSessions(state => sessionId === undefined
    ? undefined
    : state.projectionsBySession[sessionId]?.values.subagentCatalog)
  const sessionSummaries = props.useSessions(state => state.byId)
  const activeWorkers = activeWorkerCountOf(subagentCatalog, sessionSummaries)
  const sessionState = useRunSession({
    store: runSessionStore,
    sessionId,
    follow,
    scan: runSource === undefined ? 'none' : 'receipt',
    runSource,
  })
  const { events, hitl, trust, slug, receipt } = sessionState
  const { questionText, diskDelivered, diskDeliveredVersion } = receipt
  const cwd = sessionId === undefined ? undefined : runSource?.(sessionId).root
  const delivery = useMemo(
    () => (slug === null ? null : latestFinalDeliveryForSlug(events, cwd, slug)),
    [events, cwd, slug],
  )
  const journalDeliveredVersion = slug === null
    ? null
    : (latestPresentedFinalVersionForSlug(events, cwd, slug) ?? finalVersionOfPath(delivery?.path))
  const failure = streamFailureOf(events)
  const accepted = diskDelivered !== null
    && (delivery === null
      || diskDelivered === delivery.path
      || (finalVersionOfPath(diskDelivered) !== null && finalVersionOfPath(diskDelivered) === finalVersionOfPath(delivery.path)))
  const effectiveDiskDelivered = delivery !== null ? null : diskDelivered
  const deliveredVersion = journalDeliveredVersion ?? (delivery !== null ? null : diskDeliveredVersion)
  const rerunPending = isRerunPendingDelivery(questionText, deliveredVersion)
  const projection = useMemo(() => foldResearchRunEvents(events, { cwd }), [events, cwd])
  const reopened = slug !== null && projection.slug === slug && isProjectionReopened(projection)

  const deliveredPath = rerunPending
    ? null
    : deliveredPathOf(delivery !== null ? { deliveredPath: delivery.path } : null, effectiveDiskDelivered)
  const facts = useFinalAvailability(finalAvailability)
  const availability = finalAvailabilityOf(facts, sessionId ?? '', deliveredPath)
  useEffect(() => {
    if (finalAvailability === undefined || sessionId === undefined || deliveredPath === null) return
    finalAvailability.ensure({ sessionId, deliveredPath })
  }, [finalAvailability, sessionId, deliveredPath])

  if (trust.kind === 'unbound' && !hitl.pending && delivery === null && effectiveDiskDelivered === null && !failure.dead) {
    return null
  }

  const finalMissing = deliveredPath !== null && availability === 'missing'
  const activity = runActivityOf({
    hitlPending: hitl.pending,
    reopened,
    delivered: deliveredPath !== null,
    activeWorkers,
    sessionRunning,
    turnOpen: hasOpenTurn(events),
  })
  const isOngoing = !hitl.pending && !failure.dead && isLiveRunActivity(activity)

  const dotState: StateDotState = hitl.pending || failure.dead
    ? 'warning'
    : finalMissing
      ? 'warning'
      : reopened
        ? 'ongoing'
        : deliveredPath !== null
          ? accepted ? 'done' : 'warning'
          : isOngoing
            ? 'ongoing'
            : 'idle'
  const label = hitl.pending
    ? t('pillHitlPending')
    : failure.dead
      ? t('pillStreamIssue')
      : finalMissing
        ? t('pillFinalMissing')
        : reopened
          ? t('pillRerunning')
          : deliveredPath !== null
            ? (accepted ? t('pillDelivered') : t('pillDeliveredPendingAcceptance'))
            : isOngoing
              ? t('pillResearching')
              : t('pillSettled')
  const hint = hitl.pending
    ? t('pillHoverHitl')
    : failure.dead
      ? t('pillHoverStreamIssue')
      : finalMissing
        ? t('pillHoverFinalMissing')
        : reopened
          ? t('pillHoverRerunning')
          : deliveredPath !== null
            ? (accepted ? t('pillHoverDelivered') : t('pillHoverDeliveredPendingAcceptance'))
            : isOngoing
              ? t('pillHoverActive')
              : t('pillHoverSettled')
  const pillClass = `${css.trigger}${dotState === 'warning' ? ` ${css.triggerWarn}` : dotState === 'done' ? ` ${css.triggerDone}` : ''}`

  return (
    <HoverCard
      inline
      openDelayMs={300}
      anchor={(
        <button
          type="button"
          data-testid="research-header-pill"
          className={pillClass}
          onClick={() => {
            if (!hitl.pending && !failure.dead && !reopened && !finalMissing && deliveredPath !== null && sessionId !== undefined) {
              openFinal(sessionId, deliveredPath, ownSessionId)
            } else openStatus()
          }}
        >
          <StateDot state={dotState} size={9} />
          <TextShimmer active={isOngoing}>{label}</TextShimmer>
        </button>
      )}
      content={(
        <div className={css.hoverCardBody}>
          <strong>{label}</strong>
          {slug !== null && <div className={css.hoverMeta}>{t('pillHoverBundle', { slug })}</div>}
          <div className={css.hoverMeta}>{hint}</div>
          {!hitl.pending && !failure.dead && !reopened && !finalMissing && deliveredPath !== null && (
            <button
              type="button"
              className={css.hoverActionBtn}
              data-testid="pill-hover-open-status"
              onClick={openStatus}
            >
              {t('pillHoverOpenStatus')}
            </button>
          )}
        </div>
      )}
    />
  )
}
