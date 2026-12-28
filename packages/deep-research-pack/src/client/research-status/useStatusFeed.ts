// useStatusFeed.ts —— 「研究状态」页签的 React 数据装配薄壳（纯扫描与派生见 status-scan.ts）。
//
// 失败语义不变：读不到一律降级为 null / 空态（fail-soft），控制台留因（console.error），
// 不把"读失败"渲染成"没有数据"——那是各视图自己的措辞责任（BUG-045 的原则）。
import { followMonotonicEvents } from '../contract/session-follow.ts'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type SetStateAction } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { deriveAnchors, foldHitlPending, type HitlState } from '../../lib/events/hitl-fold.ts'
import type { BindingTrust, RunVersionFace } from '../../lib/run/run-client.ts'
import type { StatusReads } from '../../lib/run/run-bundle.ts'
import { foldActivityRows, type ActivityRow } from '../../lib/events/activity-fold.ts'
import type { MemberActivitySummary } from '../../lib/events/member-activity.ts'
import { bindingTrust } from '../../lib/run/run-client.ts'
import { streamFailureOf } from '../../lib/events/stream-failure.ts'
import type { latestFinalDeliveryForSlug } from '../../lib/run/run-delivery.ts'
import { runHealthOf } from '../../lib/run/health.ts'
import { useFinalAvailability } from '../contract/final-availability-store.ts'
import type { ReviewVerdict } from '../../lib/review/review-readiness.ts'
import type { TeamProjection } from '@deepseek-ai/dsh-agent-team/client'
import { canOpenMemberSession, deriveTeamMembers, type DerivedTeamMember } from '../../lib/events/team-members.ts'
import { useMemberActivity } from './useMemberActivity.ts'
import { createControlWriteTracker, deriveStatusFeedProjection, scanRunBundle } from './status-scan.ts'
import { INITIAL_STATUS_FEED_STATE, reduceStatusFeed } from './status-state.ts'
import { useObservedSessionId } from '../contract/session-observation.ts'
import type { BundleFace, ResearchStatusTabProps } from '../contract/status-types.ts'

/** 30s 重扫间隔（bundle 文件变化不高频；团队面板同款节奏）。 */
const REFRESH_MS = 30_000
const CONTROL_RESCAN_DEBOUNCE_MS = 150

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
  /** 六个显示事实的读取态（bundle/question/review/readiness/evidence/receipt）。 */
  readonly reads: StatusReads
  /** 审查终局判定（pass/fail/unconfirmed/absent）；unconfirmed 不得给 ✓（BUG-363/366）。 */
  readonly reviewVerdict: ReviewVerdict
  /** 审查判据的细节（冲突/缺失原因）；只供视图文案，不参与分支。 */
  readonly reviewDetail: string | null
  /** 首次扫描是否已落定；未落定不把「还没读到」显示成「读取失败」。 */
  readonly scanSettled: boolean
  readonly scanStarted: boolean
  /** 人工点击「重试」后扫描正在进行中（防止快速结束/结果不变时看似无响应）。 */
  readonly retrying: boolean
  /** 最近一次人工重试的完成结论（checked / failed / null）。 */
  readonly retryFeedback: 'checked' | 'failed' | null
  /** 重扫一次（失败横幅的「重试」）。 */
  readonly retry: () => void
  readonly memberSummaries: Readonly<Record<string, MemberActivitySummary>>
  readonly team: TeamProjection | undefined
  readonly members: readonly DerivedTeamMember[]
  readonly delivery: ReturnType<typeof latestFinalDeliveryForSlug>
  readonly streamFailure: ReturnType<typeof streamFailureOf>
  readonly anchors: ReturnType<typeof deriveAnchors>
  readonly health: ReturnType<typeof runHealthOf> | null
  readonly versionFace: RunVersionFace | null
  /** 回执声明版本不在场（BUG-424）：视图用显性告警替代「已交付」。 */
  readonly receiptDangling: boolean
  /** 终稿可用性 = missing（BUG-906）：所有交付派生投影都以它为 delivered=false。 */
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
  const { sessionId: ownSessionId, follow, runSource, revealStatusTab, t, useSessions } = props
  // BUG-653：队员子会话没有自己的 journal / run bundle；观察面统一回溯持久父 Lead 会话。
  const sessionId = useObservedSessionId(props.useSession, ownSessionId)
  const [state, dispatch] = useReducer(reduceStatusFeed, INITIAL_STATUS_FEED_STATE)
  const {
    hitl, journalEvents, face: rawFace, unbound, trust, journalSeen, receiptDelivery, receiptDangling,
    kickoffHold, error, reads, reviewVerdict, reviewDetail, scanSettled, scanStarted, retrying, retryFeedback, memberSummaries,
  } = state
  // 时间推进面（BUG-351）：静默阈值必须能在观察期间跨过，不能把 now 冻在 memo 里。
  const [nowTick, setNowTick] = useState(() => Date.now())
  const [trustOwner, setTrustOwner] = useState<SessionId | undefined>(sessionId)
  const activeTrust = useMemo<BindingTrust>(() => (trustOwner === sessionId ? trust : { kind: 'unbound' }), [trustOwner, sessionId, trust])
  const [retryNonce, setRetryNonce] = useState(0)
  const [rescanNonce, setRescanNonce] = useState(0)
  const retry = useCallback(() => {
    dispatch({ kind: 'retry-requested' })
    setRetryNonce(n => n + 1)
  }, [])
  const setMemberSummaries = useCallback((value: SetStateAction<Readonly<Record<string, MemberActivitySummary>>>) => {
    dispatch({ kind: 'member-summaries', value })
  }, [])
  const prevPending = useRef(false)
  const prevSidRef = useRef<string | undefined>(undefined)
  const wasObservingRef = useRef(false)

  // ⑦ 队员 roster（agentTeam 投影——按当前 sessionId 显式取，缺席即 undefined，不冒充）。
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

  // ① journal 流 → 活动行 + HITL 谓词 + 会话绑定输入
  useEffect(() => {
    if (sessionId === undefined) return
    const controller = new AbortController()
    const tracker = createControlWriteTracker()
    let debounceTimer: ReturnType<typeof setTimeout> | null = null
    const scheduleControlRescan = (): void => {
      if (debounceTimer !== null) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        setRescanNonce(n => n + 1)
      }, CONTROL_RESCAN_DEBOUNCE_MS)
    }
    prevPending.current = false
    setTrustOwner(sessionId)
    dispatch({ kind: 'reset-session' })
    void (async () => {
      try {
        for await (const { frame, events } of followMonotonicEvents(follow, sessionId, controller.signal)) {
          const wasPending = prevPending.current
          if (frame.kind === 'history') {
            tracker.observeHistory(events)
          } else if (tracker.observeEvent(frame.event)) {
            scheduleControlRescan()
          }
          const next = foldHitlPending(events)
          prevPending.current = next.pending
          if (frame.kind === 'event' && wasPending !== next.pending) {
            scheduleControlRescan()
          }
          const nextTrust = bindingTrust(events, cwd)
          dispatch({
            kind: 'journal-frame',
            events,
            hitl: next,
            trust: nextTrust,
          })
          wasObservingRef.current = nextTrust.kind !== 'unbound' || prevPending.current
        }
      } catch (cause) {
        if (!controller.signal.aborted) dispatch({ kind: 'journal-error', message: String(cause) })
      }
    })()
    return () => {
      controller.abort()
      if (debounceTimer !== null) clearTimeout(debounceTimer)
    }
  }, [sessionId, follow, cwd])

  // 切换会话时重开状态页签（F1）：仅在"上一个会话正被观察"时触发。
  useEffect(() => {
    const prev = prevSidRef.current
    const wasObserving = wasObservingRef.current
    if (prev !== undefined && prev !== sessionId) {
      wasObservingRef.current = false
      if (wasObserving) revealStatusTab()
    }
    prevSidRef.current = sessionId
  }, [sessionId, revealStatusTab])

  // ⑦ 队员动作流（member-activity-stream）：roster 变化即重开多路 follow。
  useMemberActivity({
    memberIds,
    sessionId,
    follow,
    t,
    setMemberSummaries,
  })

  // ② bundle 渐进面扫描（逻辑已下沉至 status-scan.ts）。
  useEffect(() => {
    if (sessionId === undefined || activeTrust.kind !== 'bound') {
      dispatch({ kind: 'unsettled-trust', trust: activeTrust })
      return
    }
    dispatch({ kind: 'scan-started' })
    const boundSlug = activeTrust.slug
    let stopped = false
    let scanController: AbortController | null = null
    const scan = async (): Promise<void> => {
      scanController?.abort()
      const currentController = new AbortController()
      scanController = currentController
      try {
        const outcome = await scanRunBundle(runSource(sessionId), boundSlug, currentController.signal)
        if (stopped || currentController.signal.aborted || outcome.kind === 'aborted') return
        if (outcome.kind === 'bundle-failed') {
          dispatch({ kind: 'scan-bundle-failed', reads: outcome.reads })
          return
        }
        dispatch({
          kind: 'scan-succeeded',
          receiptDelivery: outcome.receiptDelivery,
          receiptDangling: outcome.receiptDangling,
          reviewVerdict: outcome.reviewVerdict,
          reviewDetail: outcome.reviewDetail,
          reads: outcome.reads,
          face: outcome.face,
        })
      } catch (cause) {
        if (stopped || currentController.signal.aborted) return
        console.error('[research-status] scan 异常', String(cause))
        dispatch({ kind: 'scan-threw' })
      }
    }
    void scan()
    const timer = setInterval(() => { void scan() }, REFRESH_MS)
    return () => { stopped = true; clearInterval(timer); scanController?.abort() }
  }, [sessionId, activeTrust, journalSeen, runSource, retryNonce, rescanNonce])

  const activeBoundSlug = activeTrust.kind === 'bound' ? activeTrust.slug : null
  const availabilityFacts = useFinalAvailability(props.finalAvailability)
  const rows = useMemo(() => foldActivityRows(journalEvents, t), [journalEvents, t])
  const streamFailure = useMemo(() => streamFailureOf(journalEvents), [journalEvents])
  useEffect(() => {
    const timer = setInterval(() => { setNowTick(Date.now()) }, 30_000)
    return () => { clearInterval(timer) }
  }, [])
  const health = useMemo(() => (journalEvents.length === 0 ? null : runHealthOf(journalEvents, { now: nowTick })), [journalEvents, nowTick])
  const { delivery, finalMissing, versionFace, face, anchors } = useMemo(
    () => deriveStatusFeedProjection({
      activeBoundSlug,
      journalEvents,
      cwd,
      rawFace,
      receiptDelivery,
      availabilityFacts,
      sessionId,
      t: props.t,
    }),
    [activeBoundSlug, journalEvents, cwd, rawFace, receiptDelivery, availabilityFacts, sessionId, props.t],
  )

  return {
    rows, hitl, journalEvents, face, unbound, trust: activeTrust, journalSeen, sessionRunning, kickoffHold, error, reads,
    reviewVerdict, reviewDetail, scanSettled, scanStarted, retrying, retryFeedback, retry,
    memberSummaries, team, members, delivery, streamFailure, anchors, health, versionFace, receiptDangling, finalMissing,
  }
}
