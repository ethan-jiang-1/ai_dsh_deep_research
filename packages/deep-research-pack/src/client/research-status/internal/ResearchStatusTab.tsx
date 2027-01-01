/**
 * 「研究状态」页签体（V5.5 一眼三看高管态势台 + 内置推理脉络切换）。
 * 三看：免打扰安心条/自愈/自救 + 2A 继承基线/2B 顾问蓝图 + 信源含金量比例条与真议题矩阵 + 折叠动态流与嵌入式推理脉络。
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, IconWarningOutlineRegular, SegmentedControl, StateDot, Tag, TextShimmer, type TagTone } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { deriveSteps, statusFaceMarker } from '../../../lib/run/client-run.ts'
import { assertNever } from '../../../lib/run/bundle.ts'
import { deriveBusinessBrief, type BriefHitlState, type BriefQuestionState, type BriefReviewState, type BusinessBrief } from '../../../lib/run/brief-fold.ts'
import { countText } from '../../../lib/shared/i18n.ts'
import { stalledBannerOf } from '../../../lib/run/health.ts'
import type {
  ResearchStatusTabProps,
  ResearchStatusTitleInjected,
} from '../../contract/status-types.ts'
import { TrackRail } from './TrackRail.tsx'
import { InheritedBaselineCard } from './InheritedBaselineCard.tsx'
import { ProtocolCard } from './ProtocolCard.tsx'
import { QualityRadar } from './QualityRadar.tsx'
import { StatusActivitySection } from './StatusActivitySection.tsx'
import { StatusRecoveryBanners } from './StatusRecoveryBanners.tsx'
import { blueprintTracksOf, collectStatusNotices, criticHealingStateOf, planIssueKeyOf, receiptIssueKeyOf } from '../status-state.ts'
import { useStatusFeed } from '../useStatusFeed.ts'
import { useObservedSessionId } from '../../contract/session-observation.ts'
import { useRunSession } from '../../contract/run-session-store.ts'
import { isDockedFullscreenTabInfo, useOptionalTabInfo } from '../../contract/rightbar-nav.ts'
import { appendPayloadOf, insertDraftText, useOptionalDraft } from '../../contract/prefill.ts'
import { installFinalPrintStyles } from '../../contract/styles.ts'
import { notifyReceiptRepaired, receiptRepairFeedbackOf, subscribeReceiptRepaired } from '../../contract/receipt-repair.ts'
import css from '../status.module.css'
export type {
  EmbeddedGraphTabSlotProps,
  FollowTarget,
  JournalFrame,
  RequestedStatusViewStore,
  ResearchStatusTabInjected,
  ResearchStatusTabProps,
  ResearchStatusTitleInjected,
  StatusViewRequest,
} from '../../contract/status-types.ts'

type FocusPhase = 'hitl1' | 'hitl2' | 'hitl_other' | 'delivered' | 'running' | 'idle'
type StatusSubView = 'overview' | 'graph'

/**
 * 「研究状态」页签体。
 * @param props 槽 props + 注入面。
 * @returns 研究状态面板。
 */
export function ResearchStatusTab(props: ResearchStatusTabProps): ReactNode {
  const viewSwitchId = useId()
  // BUG-653：队员子会话观察其持久父 Lead 会话，与 useStatusFeed 保持同源解算。
  const observedSessionId = useObservedSessionId(props.useSession, props.sessionId)
  const tabInfo = useOptionalTabInfo(props)
  const isFullscreen = isDockedFullscreenTabInfo(tabInfo)
  const tabVisible = tabInfo?.tab?.visible !== false
  useEffect(() => {
    if (!tabVisible || typeof document === 'undefined') return undefined
    return installFinalPrintStyles()
  }, [tabVisible])
  const inputActions = props.inputActions
  const currentDraft = useOptionalDraft(props)
  const {
    rows, hitl, face, unbound, trust, sessionRunning, kickoffHold, error, reads, reviewVerdict, reviewDetail, scanSettled,
    scanStarted, retrying, retryFeedback, retry,
    memberSummaries, members, delivery, accepted, streamFailure, anchors, health, versionFace, receiptDangling, finalMissing,
  } = useStatusFeed(props)
  // BUG-772 / BUG-906：终稿缺失时所有交付语义投影按未交付处理；focusPhase 保留 'delivered' 供徽标展示 statusFocusFinalMissing。
  const effectiveDelivered = delivery !== null && !finalMissing
  const deliveredPath = delivery?.path ?? null
  useEffect(() => {
    if (props.finalAvailability === undefined || observedSessionId === undefined || deliveredPath === null) return
    props.finalAvailability.ensure({ sessionId: observedSessionId, deliveredPath })
  }, [props.finalAvailability, observedSessionId, deliveredPath])
  const [subView, setSubView] = useState<StatusSubView>('overview')
  const [repairingReceipt, setRepairingReceipt] = useState(false)
  const [repairFeedback, setRepairFeedback] = useState<string | null>(null)
  const [repairNeedsLead, setRepairNeedsLead] = useState(false)
  const [graphFocus, setGraphFocus] = useState<{ readonly nodeId: string | null; readonly seq: number }>({ nodeId: null, seq: 0 })
  const subViewRef = useRef<StatusSubView>('overview')
  subViewRef.current = subView
  const graphRefreshRef = useRef<(() => void) | null>(null)
  const registerGraphRefresh = useCallback((fn: (() => void) | null): void => { graphRefreshRef.current = fn }, [])
  const refreshActiveView = useCallback((): void => {
    if (subViewRef.current === 'graph' && graphRefreshRef.current !== null) graphRefreshRef.current()
    else retry()
  }, [retry])
  useEffect(() => {
    const bind = tabInfo?.tab?.actions?.bindCommands
    if (typeof bind !== 'function') return undefined
    return bind({ refresh: refreshActiveView })
  }, [tabInfo, refreshActiveView])
  const requestedView = props.requestedView
  const prevObservedSessionRef = useRef(observedSessionId)
  useEffect(() => {
    if (prevObservedSessionRef.current === observedSessionId) return
    prevObservedSessionRef.current = observedSessionId
    if (requestedView?.get() !== null) return
    setSubView('overview')
    setGraphFocus({ nodeId: null, seq: 0 })
  }, [observedSessionId, requestedView])
  useEffect(() => {
    if (requestedView === undefined) return undefined
    const applyRequest = (): void => {
      const req = requestedView.get()
      if (req === null) return
      setSubView(req.view)
      if (req.view === 'graph') setGraphFocus({ nodeId: req.nodeId ?? null, seq: req.seq })
      requestedView.clear()
    }
    applyRequest()
    return requestedView.subscribe(applyRequest)
  }, [requestedView])

  const passedCount = anchors.filter(a => a.state === 'passed').length
  const pendingAnchor = anchors.find(a => a.state === 'pending')
  const steps = face !== null
    ? face.steps
    : deriveSteps({ question: 'absent', team: 'absent', leads: 'absent', evidence: 0, findings: 'absent', review: 'absent', final: 'absent' }, props.t)
  const currentStep = face !== null ? steps.find(s => s.state === 'current') ?? null : null

  // 首帧未落定（scan 未 settle 且 face 还没到）= loading，不是 idle「未开始」。
  // businessBrief 与 phase 徽标共用此单一谓词（不然同屏一边「正在读取研究状态…」一边写「未开始」）。
  const firstReadLoading = scanStarted && !scanSettled && face === null

  const brief: BusinessBrief = useMemo(
    () => {
      const hitlInput: BriefHitlState = hitl.pending
        ? {
          kind: 'pending',
          target: pendingAnchor !== undefined ? (pendingAnchor.key === 'anchor-1' ? 'hitl1' : pendingAnchor.key === 'anchor-2' ? 'hitl2' : 'unknown') : 'unknown',
          questions: pendingAnchor?.questions ?? 0,
        }
        : { kind: 'idle' }
      const questionInput: BriefQuestionState = face?.questionIssue !== undefined && face.questionIssue !== null
        ? { kind: 'issue', reason: face.questionIssue }
        : face?.hasQuestion && face.questionLine !== null
          ? { kind: 'ok', line: face.questionLine }
          : { kind: 'absent' }
      if (kickoffHold) return deriveBusinessBrief({ kind: 'kickoff-hold', hitl: hitlInput, question: questionInput }, props.t)
      // 首帧尚未落定：不得把「还没读到」渲染成「尚未确认」（BUG-728）。
      if (firstReadLoading) return deriveBusinessBrief({ kind: 'loading', hitl: hitlInput, question: questionInput }, props.t)
      if (trust.kind !== 'bound') return deriveBusinessBrief({ kind: 'unbound', hitl: hitlInput, question: questionInput }, props.t)
      if (scanSettled && reads.bundle !== 'ok') {
        return deriveBusinessBrief({
          kind: 'bundle-error',
          failure: reads.bundle === 'unreadable' ? 'unreadable' : 'missing',
          hitl: hitlInput,
          question: questionInput,
        }, props.t)
      }
      const reviewInput: BriefReviewState = (() => {
        switch (reviewVerdict) {
          case 'pass': return { kind: 'pass' }
          case 'fail': return { kind: 'fail' }
          case 'unconfirmed': return { kind: 'unconfirmed' }
          case 'conflict': return { kind: 'conflict' }
          case 'absent': return { kind: 'absent' }
          default: return assertNever(reviewVerdict)
        }
      })()
      return deriveBusinessBrief({
        kind: 'bound',
        hitl: hitlInput,
        question: questionInput,
        review: reviewInput,
        currentStage: currentStep?.label ?? null,
        findingsPresent: face?.steps.find(s => s.key === 'findings')?.state === 'done',
        delivered: effectiveDelivered,
        versions: face?.versions ?? 0,
        lastDecisionKind: null,
        openItems: [],
        streamDead: streamFailure.dead,
        finalMissing,
      }, props.t)
    },
    [trust, kickoffHold, hitl.pending, pendingAnchor, face, currentStep, effectiveDelivered,
      reads, reviewVerdict, scanSettled, firstReadLoading, streamFailure.dead, finalMissing, props.t],
  )

  const focusPhase: FocusPhase = (() => {
    if (hitl.pending) {
      if (pendingAnchor?.key === 'anchor-1') return 'hitl1'
      if (pendingAnchor?.key === 'anchor-2') return 'hitl2'
      return 'hitl_other'
    }
    if (delivery !== null) return 'delivered'
    if (trust.kind === 'bound' && face !== null) return 'running'
    return 'idle'
  })()

  const activeMembers = members.filter(m => m.phase === 'active')
  const criticHealing = criticHealingStateOf({
    focusPhase,
    reviewVerdict,
    delivered: effectiveDelivered,
    sessionRunning,
    activeMembers: activeMembers.length,
    streamDead: streamFailure.dead,
    finalMissing,
  })

  const phaseBadge: { readonly label: string; readonly tone: TagTone } = (() => {
    if (firstReadLoading) return { label: props.t('reading'), tone: 'neutral' }
    if (criticHealing === 'healing') return { label: props.t('statusCriticHealingTag'), tone: 'warning' }
    switch (focusPhase) {
      case 'hitl1': return { label: props.t('statusFocusHitl1'), tone: 'warning' }
      case 'hitl2': return { label: props.t('statusFocusHitl2'), tone: 'warning' }
      case 'hitl_other': return { label: props.t('statusFocusHitlOther'), tone: 'warning' }
      case 'delivered': return finalMissing
        ? { label: props.t('statusFocusFinalMissing'), tone: 'warning' }
        : accepted
          ? { label: props.t('statusFocusDelivered'), tone: 'success' }
          : { label: props.t('statusFocusDeliveredPendingAcceptance'), tone: 'warning' }
      case 'running': return { label: currentStep?.label ?? props.t('statusFocusRunning'), tone: 'info' }
      case 'idle': return { label: props.t('statusFocusIdle'), tone: 'neutral' }
    }
  })()

  const receiptIssue = receiptDangling ? 'statusReceiptDangling' : receiptIssueKeyOf(reads.receipt)
  const planIssueKey = planIssueKeyOf(reads.plan, face?.planText)
  const statusNotices = collectStatusNotices({ face, reads, reviewVerdict, reviewDetail })
  const hasEvidenceNotice = statusNotices.some(n => n.id === 'evidence')
  const guardBlock = health?.blockedByGuard ?? null
  const stalledBanner = stalledBannerOf(
    { health, bound: trust.kind === 'bound', delivered: effectiveDelivered, hitlPending: hitl.pending },
    props.t,
  )
  const activityRunning = focusPhase === 'running'
    && (sessionRunning || activeMembers.length > 0)
    && !streamFailure.dead
    && stalledBanner === null
    && error === null
    && !unbound
    && guardBlock === null
  const pausedIdle = focusPhase === 'running'
    && !sessionRunning
    && activeMembers.length === 0
    && !streamFailure.dead
    && stalledBanner === null
    && error === null
    && !unbound
    && guardBlock === null
    && criticHealing === 'none'
  const activityDotState = finalMissing
    ? 'warning'
    : delivery !== null
      ? 'done'
      : (hitl.pending || streamFailure.dead || stalledBanner !== null || error !== null || criticHealing === 'healing' || guardBlock !== null)
        ? 'warning'
        : activityRunning
          ? 'ongoing'
          : 'idle'
  const retryLabel = props.t(retrying ? 'retrying' : 'retry')
  const retryFeedbackText = (() => {
    if (retrying || retryFeedback === null) return null
    if (retryFeedback === 'failed') return props.t('statusRetryFailed')
    if (receiptIssue === 'statusReceiptInvalid') return props.t('statusRetryStillInvalid')
    if (receiptIssue !== null || statusNotices.length > 0) return props.t('statusRetryUnchanged')
    if (effectiveDelivered) return props.t('statusRetryDelivered')
    return props.t('statusRetryRecovered')
  })()
  const runDir = face?.runDir ?? (trust.kind === 'bound' ? `drt_${trust.slug}` : null)
  const observedSessionRef = useRef(observedSessionId)
  observedSessionRef.current = observedSessionId
  useEffect(() => {
    setRepairingReceipt(false)
    setRepairFeedback(null)
    setRepairNeedsLead(false)
  }, [observedSessionId])
  useEffect(() => subscribeReceiptRepaired(() => { retry() }), [retry])
  const handleRepairReceipt = useCallback(async (): Promise<void> => {
    if (props.repairReceipt === undefined || observedSessionId === undefined || runDir === null || repairingReceipt) return
    const requestSession = observedSessionId
    setRepairingReceipt(true)
    setRepairFeedback(null)
    setRepairNeedsLead(false)
    try {
      const outcome = await props.repairReceipt(observedSessionId, runDir)
      if (observedSessionRef.current !== requestSession) return
      setRepairFeedback(receiptRepairFeedbackOf(props.t, outcome))
      setRepairNeedsLead(outcome.kind === 'unrepairable' || outcome.kind === 'failed')
      if (outcome.kind === 'repaired' || outcome.kind === 'already-valid') notifyReceiptRepaired()
    } catch (err) {
      if (observedSessionRef.current !== requestSession) return
      setRepairFeedback(receiptRepairFeedbackOf(props.t, {
        kind: 'failed',
        detail: err instanceof Error ? err.message : String(err),
      }))
      setRepairNeedsLead(true)
    } finally {
      if (observedSessionRef.current === requestSession) setRepairingReceipt(false)
    }
  }, [props, observedSessionId, runDir, repairingReceipt])
  const reviewDraftPath = face !== null && face.hasFinal && runDir !== null ? `${runDir}/final.md` : null
  const showReviewFinal = focusPhase === 'hitl2' && reviewDraftPath !== null && observedSessionId !== undefined
  const openFinalTarget = !showReviewFinal && !finalMissing && observedSessionId !== undefined && delivery !== null
    ? { sessionId: observedSessionId, path: delivery.path }
    : null
  const blueprintTracks = useMemo(
    () => blueprintTracksOf(face?.planText, face?.evidenceMatrix?.topics),
    [face?.planText, face?.evidenceMatrix?.topics],
  )

  // Act 4A 单次跨幕自动直达预审终稿（主权铁律 1 & 2）：
  // 仅当本会话已就绪并从非 HITL2 态实时推进到 HITL2 时自动展开预审终稿一次（历史会话打开/手动切回状态页签不反抢；窄屏 <768px 不抢占决策卡）。
  const hitl2AutoOpenedRef = useRef<string | null>(null)
  const hitl2ArmedSessionRef = useRef<string | null>(null)
  const openFinalRef = useRef(props.openFinal)
  openFinalRef.current = props.openFinal
  useEffect(() => {
    if (observedSessionId === undefined) return
    if (hitl2ArmedSessionRef.current !== null && hitl2ArmedSessionRef.current !== observedSessionId) {
      hitl2ArmedSessionRef.current = null
    }
    if (!showReviewFinal) {
      if (scanSettled) hitl2ArmedSessionRef.current = observedSessionId
      return
    }
    if (hitl2ArmedSessionRef.current !== observedSessionId) return
    const key = `${observedSessionId}:${reviewDraftPath}:${hitl.since ?? ''}:${String(face?.versions ?? 0)}`
    if (hitl2AutoOpenedRef.current === key) return
    hitl2AutoOpenedRef.current = key
    if (typeof window !== 'undefined' && window.innerWidth < 768) return
    openFinalRef.current(observedSessionId, reviewDraftPath, props.sessionId)
  }, [showReviewFinal, scanSettled, reviewDraftPath, hitl.since, face?.versions, observedSessionId, props.sessionId])

  const askLeadForStatus = useCallback((): void => {
    if (!insertDraftText(inputActions, appendPayloadOf(currentDraft, props.t('statusRecoveryAskPrompt')))) return
    if (isFullscreen) props.toggleFullscreen?.()
  }, [currentDraft, inputActions, isFullscreen, props])

  const askLeadForReceipt = useCallback((): void => {
    if (runDir === null) return
    if (!insertDraftText(inputActions, appendPayloadOf(currentDraft, props.t('statusRepairReceiptAskLeadPrompt', { bundle: runDir })))) return
    if (isFullscreen) props.toggleFullscreen?.()
  }, [currentDraft, inputActions, isFullscreen, props, runDir])

  const continueResearchDraft = useCallback((): void => {
    const promptKey = guardBlock === 'circuit_open'
      ? 'statusGuardUnlockPrompt'
      : guardBlock === 'present_prereq'
        ? 'statusGuardPresentPrompt'
        : 'statusPausedContinuePrompt'
    if (!insertDraftText(inputActions, appendPayloadOf(currentDraft, props.t(promptKey)))) return
    if (isFullscreen) props.toggleFullscreen?.()
  }, [guardBlock, currentDraft, inputActions, isFullscreen, props])

  const showViewToggle = trust.kind === 'bound' || subView === 'graph'

  return (
    <div
      data-research-face={statusFaceMarker({ trust, unbound, kickoffHold, hasError: error !== null || (scanSettled && trust.kind === 'bound' && reads.bundle !== 'ok'), hasFace: face !== null })}
      className={css.root}
    >
      {showViewToggle && (
        <div className={css.subViewBar} data-testid="status-view-switch">
          <SegmentedControl<StatusSubView>
            id={`research-status-subview-${viewSwitchId}`}
            label={props.t('statusViewSwitchAria')}
            className={css.subViewControl ?? ''}
            value={subView}
            options={[
              { value: 'overview', label: props.t('statusViewOverview') },
              { value: 'graph', label: props.t('statusViewGraph') },
            ]}
            onChange={(next) => { setSubView(next) }}
          />
        </div>
      )}

      {subView === 'graph' ? (
        <div className={css.embeddedGraphWrap} data-testid="status-embedded-graph">
          {props.renderGraphTab?.({
            runtimeProps: props,
            onRegisterRefresh: registerGraphRefresh,
            focusNodeId: graphFocus.nodeId,
            focusRevision: graphFocus.seq,
            delivered: effectiveDelivered,
          }) ?? null}
        </div>
      ) : (
        <>
          <StatusRecoveryBanners
            hitlPending={hitl.pending}
            pendingLabel={pendingAnchor?.label ?? props.t('decideLabel')}
            pendingQuestions={pendingAnchor?.questions ?? 0}
            isFullscreen={isFullscreen}
            toggleFullscreen={props.toggleFullscreen}
            criticHealing={criticHealing}
            streamDead={streamFailure.dead}
            stalledBanner={stalledBanner}
            bundleReadFailed={scanSettled && trust.kind === 'bound' && reads.bundle !== 'ok'}
            retrying={retrying}
            retryLabel={retryLabel}
            retryFeedbackText={retryFeedbackText}
            onRetry={retry}
            onAskLead={askLeadForStatus}
            guardBlock={guardBlock}
            guardMessage={health?.guardMessage ?? null}
            pausedIdle={pausedIdle}
            onContinueResearch={continueResearchDraft}
            finalMissing={finalMissing}
            onRecheckFinal={props.finalAvailability === undefined || observedSessionId === undefined || deliveredPath === null
              ? undefined
              : () => { props.finalAvailability?.refresh({ sessionId: observedSessionId, deliveredPath }) }}
            t={props.t}
          />

          {activityRunning && criticHealing === 'none' && (
            <div className={css.quietReassurance} data-testid="status-quiet-reassurance">
              <StateDot state="ongoing" size={8} />
              <span>{props.t('statusQuietReassurance')}</span>
            </div>
          )}

          {/* 第一看：阶段自适应态势焦点卡 */}
          <section
            className={`${css.focusHero}${
              focusPhase === 'hitl1' || focusPhase === 'hitl2' || focusPhase === 'hitl_other' || criticHealing === 'healing'
                ? ` ${css.focusHeroWarn}`
                : focusPhase === 'delivered' && !finalMissing ? ` ${css.focusHeroSuccess}` : ''
            }`}
            data-testid="research-focus-hero"
            data-focus-phase={focusPhase}
          >
            <div className={css.focusTop}>
              <div className={css.focusBadges}>
                <Tag tone={phaseBadge.tone}>{phaseBadge.label}</Tag>
                {focusPhase === 'running' && activeMembers.length > 0 && (
                  <span className={css.focusShimmer}>
                    <TextShimmer active>{props.t('statusActiveRoleHint', { roles: activeMembers.map(m => m.name).join(' · ') })}</TextShimmer>
                  </span>
                )}
                {versionFace !== null && receiptIssue === null && reads.final !== 'unreadable' && planIssueKey === null && (face?.hasFinal || versionFace.ledgerFinalVersion >= 1) && !(effectiveDelivered && versionFace.ledgerFinalVersion < 1) && (
                  <Tag tone="outline">{versionFace.label}</Tag>
                )}
              </div>
              <div className={css.focusCta}>
                {showReviewFinal && (
                  <Button
                    variant="primary"
                    size="sm"
                    data-testid="status-hero-review-final"
                    onClick={() => { props.openFinal(observedSessionId, reviewDraftPath, props.sessionId) }}
                  >
                    {props.t('statusReviewFinal')}
                  </Button>
                )}
                {openFinalTarget !== null && (
                  <Button
                    variant="primary"
                    size="sm"
                    data-testid="status-hero-open-final"
                    onClick={() => { props.openFinal(openFinalTarget.sessionId, openFinalTarget.path, props.sessionId) }}
                  >
                    {props.t('statusOpenFinal')}
                  </Button>
                )}
              </div>
            </div>

            <div className={css.briefGoal}>{brief.goal}</div>
            <div className={css.focusMeta}>
              <span>{brief.stageLine}</span>
              <span className={css.briefKnown}>{brief.knownLine}</span>
              {brief.unknownLine !== null && criticHealing === 'none' && <span className={css.warnText}>{brief.unknownLine}</span>}
              <span className={brief.userActionNeeded ? css.briefActionUrgent : css.briefAction}>{brief.actionLine}</span>
            </div>
            {statusNotices.length > 0 && (
              <div className={css.noticeList}>
                {statusNotices.map(notice => (
                  <div key={notice.id} className={css.warnRow}>
                    <IconWarningOutlineRegular size={13} />
                    <span className={css.warnText}>{props.t(notice.key)}</span>
                    {notice.detail !== undefined && <span className={css.warnDetail} title={notice.detail}>{notice.detail}</span>}
                    {notice.detailKey !== undefined && <span className={css.warnDetail}>{props.t(notice.detailKey)}</span>}
                    <button type="button" disabled={retrying} onClick={retry} className={css.retryLink}>{retryLabel}</button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {props.defaultsStore !== undefined && observedSessionId !== undefined && delivery === null && (face === null || face.protocol === undefined || face.protocol.state === 'absent') && (
            <InheritedBaselineCard
              store={props.defaultsStore}
              sessionId={observedSessionId}
              hasQuestion={!unbound}
              onOpenDefaults={props.openDefaults !== undefined ? () => { props.openDefaults?.(observedSessionId) } : undefined}
              t={props.t}
            />
          )}

          {focusPhase === 'hitl1' && face?.protocol !== undefined && (
            <ProtocolCard
              protocol={face.protocol} hitlPending questionLine={face.questionLine} tracks={blueprintTracks}
              resolvedLenses={face.resolvedLenses} onRetry={retry} t={props.t}
            />
          )}

          {/* 第二看：7 阶微轨 + 证据摘要 + 可视化信源含金量与真议题覆盖矩阵 */}
          <TrackRail anchors={anchors} steps={steps} faceVersions={face?.versions ?? null} hitlPending={hitl.pending} t={props.t} />

          {focusPhase !== 'hitl1' && face?.protocol !== undefined && (
            <ProtocolCard
              protocol={face.protocol} hitlPending={false} questionLine={face.questionLine}
              tracks={blueprintTracks} resolvedLenses={face.resolvedLenses} onRetry={retry} t={props.t}
            />
          )}

          {passedCount > 0 && (
            <div className={css.decisionsLine}>
              {countText(props.t, passedCount, 'statusDecisionStopsOne', 'statusDecisionStopsOther')}
            </div>
          )}

          {face !== null && (
            <div className={css.evidenceBar}>
              {reads.evidence === 'unreadable' ? (
                hasEvidenceNotice ? null : (
                  <span className={css.warnText}>
                    {props.t('statusEvidenceReadFailed')}
                    <button type="button" disabled={retrying} onClick={retry} className={css.retryLink}>{retryLabel}</button>
                  </span>
                )
              ) : (
                <span className={css.evidenceMetric}>
                  {countText(props.t, face.evidenceCount, 'statusEvidenceCountOne', 'statusEvidenceCountOther')}
                  {(face.evidenceGapCount ?? 0) > 0 && (
                    <>
                      {' · '}
                      <span className={css.warnDetail} data-testid="status-evidence-gap-note">
                        {countText(props.t, face.evidenceGapCount ?? 0, 'statusEvidenceGapNoteOne', 'statusEvidenceGapNoteOther')}
                      </span>
                    </>
                  )}
                </span>
              )}
              {' '}
              {receiptIssue !== null && (
                <span className={css.warnText}>
                  {props.t(receiptIssue)}
                  {reads.receipt === 'invalid' && <span className={css.warnDetail}>{props.t('statusReceiptInvalidDetail')}</span>}
                  {reads.receipt === 'empty' && <span className={css.warnDetail}>{props.t('statusReceiptEmptyDetail')}</span>}
                  {reads.receipt === 'unreadable' && <span className={css.warnDetail}>{props.t('statusReceiptReadFailedDetail')}</span>}
                  {reads.receipt === 'invalid' && props.repairReceipt !== undefined && observedSessionId !== undefined && runDir !== null && (
                    <button
                      type="button"
                      disabled={repairingReceipt}
                      onClick={() => { void handleRepairReceipt() }}
                      data-testid="status-repair-receipt"
                      className={css.retryLink}
                      title={props.t('statusRepairReceiptHint')}
                    >
                      {props.t(repairingReceipt ? 'statusRepairReceiptBusy' : 'statusRepairReceipt')}
                    </button>
                  )}
                  <button type="button" disabled={retrying} onClick={retry} data-testid="status-receipt-retry" className={css.retryLink}>{retryLabel}</button>
                </span>
              )}
              {effectiveDelivered && receiptIssue === null && (
                <span className={css.delivered} data-testid="status-delivered-badge">
                  <StateDot state={accepted ? 'done' : 'warning'} size={8} />
                  {' '}
                  <span>{props.t(accepted ? 'statusDelivered' : 'statusDeliveredPendingAcceptance')}</span>
                </span>
              )}
              {delivery === null && receiptIssue === null && <span className={css.mutedInline}>{props.t('statusFinalAfterDelivery')}</span>}
              {retryFeedbackText !== null && (
                <span className={css.retryFeedback} data-testid="status-retry-feedback">{retryFeedbackText}</span>
              )}
              {repairFeedback !== null && (
                <span className={css.retryFeedback} data-testid="status-repair-receipt-feedback" role="status">
                  {repairFeedback}
                  {repairNeedsLead && (
                    <button
                      type="button"
                      className={css.retryLink}
                      data-testid="status-repair-receipt-ask-lead"
                      onClick={askLeadForReceipt}
                    >
                      {props.t('statusRepairReceiptAskLead')}
                    </button>
                  )}
                </span>
              )}
            </div>
          )}

          {face?.evidenceMatrix !== undefined && (
            <QualityRadar
              matrix={face.evidenceMatrix}
              onRetry={retry}
              retrying={retrying}
              {...(observedSessionId !== undefined && runDir !== null && props.openEvidence !== undefined
                ? {
                  onOpenEvidence: (cardFile: string) => {
                    props.openEvidence?.(observedSessionId, runDir, cardFile, props.sessionId)
                  },
                }
                : {})}
              t={props.t}
            />
          )}

          {kickoffHold && (
            <div className={css.kickoffHold}>
              {props.t('statusKickoffHold', { slug: trust.kind === 'suppressed' ? trust.slug : '' })}
            </div>
          )}
          {!unbound && !kickoffHold && face === null && trust.kind === 'suppressed' && trust.reason === 'pending' && (
            <div className={css.unboundHint}>{props.t('statusPendingBinding')}</div>
          )}
          {error !== null && <div className={css.errorText}>{error}</div>}

          {/* 第三看：折叠态动态流与队员直达 */}
          <StatusActivitySection
            observedSessionId={observedSessionId}
            rows={rows}
            activityDotState={activityDotState}
            activityRunning={activityRunning}
            members={members}
            memberSummaries={memberSummaries}
            openMember={props.openMember}
            idle={focusPhase === 'idle'}
            loading={firstReadLoading}
            t={props.t}
          />
        </>
      )}
    </div>
  )
}

/** 活标题（HITL 挂起时"研究状态 · ⏳ 等你拍板"）——共享 journal 流折算。 */
export function ResearchStatusTitle(
  props: PropsRuntime<'sidebar.right.pane.tab.title'> & Partial<PropsLocale<'deepResearchPack'>> & ResearchStatusTitleInjected,
): ReactNode {
  const { sessionId: ownSessionId, follow, runSessionStore } = props
  const sessionId = useObservedSessionId(props.useSession, ownSessionId)
  const { hitl } = useRunSession({ store: runSessionStore, sessionId, follow, scan: 'none' })
  const idleLabel = props.t !== undefined ? props.t('tabStatus') : (props.labels?.idle ?? '')
  const pendingLabel = props.t !== undefined ? props.t('tabStatusPending') : (props.labels?.pending ?? '')
  return hitl.pending
    ? <span className={css.tabTitlePending}>{pendingLabel}</span>
    : idleLabel
}
