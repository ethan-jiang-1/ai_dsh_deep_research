// useStatusFeed.ts —— 「研究状态」页签的 React 数据装配薄壳（共享 Layer-0 RunSessionStore）。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { deriveAnchors, HitlState } from '../../lib/events/hitl-fold.ts'
import type { BindingTrust, RunVersionFace } from '../../lib/run/run-client.ts'
import type { StatusReads } from '../../lib/run/run-bundle.ts'
import { foldActivityRows, type ActivityRow } from '../../lib/events/activity-fold.ts'
import type { MemberActivitySummary } from '../../lib/events/member-activity.ts'
import { streamFailureOf } from '../../lib/events/stream-failure.ts'
import type { latestFinalDeliveryForSlug } from '../../lib/run/run-delivery.ts'
import { runHealthOf } from '../../lib/run/health.ts'
import { useFinalAvailability } from '../contract/final-availability-store.ts'
import { resolveRunSessionStore, useRunSession } from '../contract/run-session-store.ts'
import { ABSENT_READS } from '../contract/run-bundle-scan.ts'
import type { ReviewVerdict } from '../../lib/review/review-readiness.ts'
import type { TeamProjection } from '@deepseek-ai/dsh-agent-team/client'
import { canOpenMemberSession, deriveTeamMembers, type DerivedTeamMember } from '../../lib/events/team-members.ts'
import { useMemberActivity } from './useMemberActivity.ts'
import { deriveStatusFeedProjection } from './status-scan.ts'
import { useObservedSessionId } from '../contract/session-observation.ts'
import type { BundleFace, ResearchStatusTabProps } from '../contract/status-types.ts'

export interface StatusFeed {
  readonly rows: readonly ActivityRow[]
  readonly hitl: HitlState
  readonly journalEvents: readonly unknown[]
  readonly face: BundleFace | null
  readonly unbound: boolean
  readonly trust: BindingTrust
  readonly journalSeen: boolean
  readonly sessionRunning: boolean
  readonly kickoffHold: boolean
  readonly error: string | null
  readonly reads: StatusReads
  readonly reviewVerdict: ReviewVerdict
  readonly reviewDetail: string | null
  readonly scanSettled: boolean
  readonly scanStarted: boolean
  readonly retrying: boolean
  readonly retryFeedback: 'checked' | 'failed' | null
  readonly retry: () => void
  readonly memberSummaries: Readonly<Record<string, MemberActivitySummary>>
  readonly team: TeamProjection | undefined
  readonly members: readonly DerivedTeamMember[]
  readonly delivery: ReturnType<typeof latestFinalDeliveryForSlug>
  readonly streamFailure: ReturnType<typeof streamFailureOf>
  readonly anchors: ReturnType<typeof deriveAnchors>
  readonly health: ReturnType<typeof runHealthOf> | null
  readonly versionFace: RunVersionFace | null
  readonly receiptDangling: boolean
  readonly finalMissing: boolean
}

const EMPTY_STATUSES: ReadonlyMap<string, { readonly running?: boolean }> = new Map()
function useEmptyStatuses<U>(selector: (state: ReadonlyMap<string, { readonly running?: boolean }>) => U): U {
  return selector(EMPTY_STATUSES)
}

function summaryRunningOf(
  byId: Readonly<Record<string, { readonly running?: boolean } | undefined>> | undefined,
  sessionId: SessionId,
): boolean | undefined {
  return byId?.[sessionId]?.running
}

export function useStatusFeed(props: ResearchStatusTabProps): StatusFeed {
  const { sessionId: ownSessionId, follow, runSource, runSessionStore, revealStatusTab, t, useSessions } = props
  const sessionId = useObservedSessionId(props.useSession, ownSessionId)
  const sessionState = useRunSession({
    store: runSessionStore,
    sessionId,
    follow,
    scan: 'full',
    runSource,
  })
  const [memberSummaries, setMemberSummaries] = useState<Readonly<Record<string, MemberActivitySummary>>>({})
  const [nowTick, setNowTick] = useState(() => Date.now())
  const [retryTargetVersion, setRetryTargetVersion] = useState<number | null>(null)
  const [retryFeedback, setRetryFeedback] = useState<'checked' | 'failed' | null>(null)
  const prevSidRef = useRef<string | undefined>(undefined)
  const wasObservingRef = useRef(false)
  const fallbackStoreRef = useRef(runSessionStore)
  fallbackStoreRef.current = runSessionStore

  useEffect(() => {
    setMemberSummaries({})
    setRetryTargetVersion(null)
    setRetryFeedback(null)
  }, [sessionId])

  useEffect(() => {
    if (retryTargetVersion === null) return
    if (sessionState.fullScanVersion > retryTargetVersion) {
      setRetryTargetVersion(null)
      setRetryFeedback(sessionState.scanThrew || sessionState.fullOutcome?.kind === 'bundle-failed' ? 'failed' : 'checked')
    }
  }, [retryTargetVersion, sessionState.fullScanVersion, sessionState.scanThrew, sessionState.fullOutcome])

  const retry = useCallback(() => {
    if (sessionId === undefined) return
    setRetryFeedback(null)
    const store = resolveRunSessionStore(fallbackStoreRef.current, follow)
    if (sessionState.journalError !== null || sessionState.journalRetryExhausted) {
      store.retryJournal(sessionId)
    }
    if (sessionState.slug !== null) {
      setRetryTargetVersion(sessionState.fullScanVersion)
      store.rescan(sessionId)
    } else {
      setRetryTargetVersion(null)
    }
  }, [sessionId, follow, sessionState.fullScanVersion, sessionState.journalError, sessionState.journalRetryExhausted, sessionState.slug])

  // 切换会话时重开状态页签（F1）：仅在"上一个会话正被观察"时触发。
  useEffect(() => {
    if (sessionState.trust.kind !== 'unbound' || sessionState.hitl.pending) {
      wasObservingRef.current = true
    }
  }, [sessionState.trust.kind, sessionState.hitl.pending])

  useEffect(() => {
    const prev = prevSidRef.current
    const wasObserving = wasObservingRef.current
    if (prev !== undefined && prev !== sessionId) {
      wasObservingRef.current = false
      if (wasObserving) revealStatusTab()
    }
    prevSidRef.current = sessionId
  }, [sessionId, revealStatusTab])

  const team: TeamProjection | undefined = useSessions(sessionsState => sessionId === undefined
    ? undefined
    : sessionsState.projectionsBySession[sessionId]?.values.agentTeam)
  const subagentCatalog = useSessions(sessionsState => sessionId === undefined
    ? undefined
    : sessionsState.projectionsBySession[sessionId]?.values.subagentCatalog)
  const summaries = useSessions(sessionsState => sessionsState.byId)
  const useSessionStatusHook = typeof props.useSessionStatus === 'function' ? props.useSessionStatus : useEmptyStatuses
  const statuses = useSessionStatusHook(statusState => statusState)
  const sessionRunning = sessionId !== undefined
    && ((statuses.get(sessionId)?.running ?? summaryRunningOf(summaries, sessionId)) === true)
  const members = useMemo(
    () => deriveTeamMembers(subagentCatalog, statuses, summaries),
    [subagentCatalog, statuses, summaries],
  )
  const memberIds = members
    .filter(canOpenMemberSession)
    .map(m => m.id)
    .sort()
    .join(',')
  const cwd = sessionId === undefined ? undefined : runSource(sessionId).root

  useMemberActivity({
    memberIds,
    sessionId,
    follow,
    t,
    setMemberSummaries,
  })

  useEffect(() => {
    const timer = setInterval(() => { setNowTick(Date.now()) }, 30_000)
    return () => { clearInterval(timer) }
  }, [])

  const activeTrust = sessionState.trust
  const activeBoundSlug = activeTrust.kind === 'bound' ? activeTrust.slug : null
  const fullOutcome = sessionState.fullOutcome
  const rawFace = fullOutcome?.kind === 'succeeded' ? fullOutcome.face : null
  const receiptDelivery = fullOutcome?.kind === 'succeeded' ? fullOutcome.receiptDelivery : null
  const receiptDangling = fullOutcome?.kind === 'succeeded' ? fullOutcome.receiptDangling : false
  const reviewVerdict: ReviewVerdict = fullOutcome?.kind === 'succeeded' ? fullOutcome.reviewVerdict : 'absent'
  const reviewDetail = fullOutcome?.kind === 'succeeded' ? fullOutcome.reviewDetail : null
  const reads = fullOutcome !== null ? fullOutcome.reads : ABSENT_READS
  const scanStarted = activeBoundSlug !== null
  const scanSettled = activeBoundSlug !== null && sessionState.fullScanSettled
  const error = sessionState.journalError ?? (sessionState.scanThrew ? 'scan failed' : null)

  const availabilityFacts = useFinalAvailability(props.finalAvailability)
  const rows = useMemo(() => foldActivityRows(sessionState.events, t), [sessionState.events, t])
  const streamFailure = useMemo(() => streamFailureOf(sessionState.events), [sessionState.events])
  const health = useMemo(
    () => (sessionState.events.length === 0 ? null : runHealthOf(sessionState.events, { now: nowTick })),
    [sessionState.events, nowTick],
  )
  const { delivery, finalMissing, versionFace, face, anchors } = useMemo(
    () => deriveStatusFeedProjection({
      activeBoundSlug,
      journalEvents: sessionState.events,
      cwd,
      rawFace,
      receiptDelivery,
      availabilityFacts,
      sessionId,
      t: props.t,
    }),
    [activeBoundSlug, sessionState.events, cwd, rawFace, receiptDelivery, availabilityFacts, sessionId, props.t],
  )

  return {
    rows,
    hitl: sessionState.hitl,
    journalEvents: sessionState.events,
    face,
    unbound: activeTrust.kind === 'unbound' && sessionState.journalSeen,
    trust: activeTrust,
    journalSeen: sessionState.journalSeen,
    sessionRunning,
    kickoffHold: activeTrust.kind === 'suppressed' && activeTrust.reason === 'kickoff',
    error,
    reads,
    reviewVerdict,
    reviewDetail,
    scanSettled,
    scanStarted,
    retrying: retryTargetVersion !== null,
    retryFeedback,
    retry,
    memberSummaries,
    team,
    members,
    delivery,
    streamFailure,
    anchors,
    health,
    versionFace,
    receiptDangling,
    finalMissing,
  }
}
