// useStatusFeed.ts —— 「研究状态」页签的**数据装配**（journal follow / bundle 扫描 / 绑定可信性 /
// 锚点与版本面折算），从 480 行的页签体里切出（2026-10-28 卫生轮 维度2）。
//
// 切这条缝的理由：页签体此前把"取数"与"画"混在一个函数里——改一次扫描节奏要在 480 行里找
// effect，改一次渲染又要越过 200 行 effect。现在本 hook 独占数据面，页签体只读它返回的事实并
// 渲染；折算仍全部住 `纯函数层` 纯函数（本层只做编排与 setState）。
//
// 失败语义不变：读不到一律降级为 null / 空态（fail-soft），控制台留因（console.error），
// 不把"读失败"渲染成"没有数据"——那是各视图自己的措辞责任（BUG-045 的原则）。
import { followMonotonicEvents } from '../contract/session-follow.ts'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type SetStateAction } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { deriveAnchors, foldHitlPending, type HitlState } from '../../lib/events/hitl-fold.ts'
import { deriveSteps, latestRunVersion, type RunStepInputs } from '../../lib/run/run-fold.ts'
import { assertNever, artifactBodyIssueOf, readArtifact, readStateOf, type StatusReads } from '../../lib/run/artifact-read.ts'
import { foldEvidenceMatrix, isGapCardText, resolveRunLenses, type EvidenceCardSample } from '../../lib/run/evidence-matrix.ts'
import { argsObjectOf, toolWritePathsOf, WRITE_TOOLS } from '../../lib/events/journal-wire.ts'
import { readProtocolContract } from '../../lib/run/protocol-fold.ts'
import { hasBodyText, isEvidenceCard, isEvidenceCardName, questionBodyLineOf } from '../../lib/run/artifact-content.ts'
import { foldActivityRows, type ActivityRow } from '../../lib/events/activity-fold.ts'
import type { MemberActivitySummary } from '../../lib/events/member-activity.ts'
import { bindingTrust, type BindingTrust } from '../../lib/run/binding-trust.ts'
import { openRun } from '../../lib/run/run-context.ts'
import { foldResearchRunEvents, isProjectionReopened } from '../../lib/events/research-projection.ts'
import { streamFailureOf } from '../../lib/events/stream-failure.ts'
import { decodeDeliveredReceipt, deliveryFromReceipt, finalVersionOfPath, latestFinalDeliveryForSlug, latestPresentedFinalVersionForSlug, receiptDeclaredVersionOf } from '../../lib/run/final-target.ts'
import { runHealthOf } from '../../lib/run/health.ts'
import { finalAvailabilityOf, useFinalAvailability } from '../contract/final-availability-store.ts'
import { isRerunPendingDelivery, runVersionFaceOf, type RunVersionFace } from '../../lib/run/run-version.ts'
import {
  parseReadinessDeclaration,
  readinessOfSources,
  reviewVerdictOf,
  sha256HexOfBytes,
  withReadinessFinalBinding,
  type ReviewVerdict,
} from '../../lib/review/review-readiness.ts'
import type { TeamProjection } from '@deepseek-ai/dsh-agent-team/client'
import { canOpenMemberSession, deriveTeamMembers, type DerivedTeamMember } from '../../lib/events/team-members.ts'
import { useMemberActivity } from './useMemberActivity.ts'
import { ABSENT_READS, INITIAL_STATUS_FEED_STATE, reduceStatusFeed } from './status-state.ts'
import { useObservedSessionId } from '../contract/session-observation.ts'
import type { BundleFace, ResearchStatusTabProps } from '../contract/status-types.ts'

/** 30s 重扫间隔（bundle 文件变化不高频；团队面板同款节奏）。 */
const REFRESH_MS = 30_000
const CONTROL_RESCAN_DEBOUNCE_MS = 150
const CONTROL_FILE_RE = new RegExp(
  '(?:^|/)(?:protocol\\.json|topics\\.md|plan\\.md|question\\.md|review\\.md|'
  + 'delivered\\.json|review/readiness\\.json|final(?:/[^/]+)?\\.md)$',
  'i',
)

function resultCallIdOf(data: Record<string, unknown> | undefined): string | null {
  if (data === undefined) return null
  const msg = argsObjectOf(data.message)
  if (typeof msg?.toolCallId === 'string' && msg.toolCallId !== '') return msg.toolCallId
  const src = argsObjectOf(msg?.source)
  if (typeof src?.callId === 'string' && src.callId !== '') return src.callId
  return typeof data.callId === 'string' && data.callId !== '' ? data.callId : null
}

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
  // BUG-653：队员子会话没有自己的 journal / run bundle；观察面统一回溯持久父 Lead 会话，
  // 否则 `follow(childId)` 直接被 host 守卫拒（subagent Sessions require their durable parent address）。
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
  // 观察连续性（UX 清扫 F1，2026-09-30）：vendor 在切换会话时收起右栏——观察面板每次
  // 切换丢失。旧会话正被观察（绑定/挂起）时，切换后重开状态页签（revealStatusTab）。
  const prevSidRef = useRef<string | undefined>(undefined)
  const wasObservingRef = useRef(false)
  // ⑦ 队员 roster（agentTeam 投影——**按当前 sessionId 显式取**；队员会话 id 的唯一发现源，
  //    通道探明材料实证：spawn_teammate 返回不带 id）。2026-10-21 复跑实红：`useProjection`
  //    在切到没有 agentTeam 的会话时会保留上一条投影（活动流已切、队员区仍是别家的 roster）；
  //    改用 `useSessions` 按 sessionId 取，缺席即 undefined，不冒充。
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
  // external 子代理没有本地子会话（0.2.2 projection-types 契约），不发起 session/follow。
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
    const controlWriteCalls = new Set<string>()
    let debounceTimer: ReturnType<typeof setTimeout> | null = null
    const scheduleControlRescan = (): void => {
      if (debounceTimer !== null) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        setRescanNonce(n => n + 1)
      }, CONTROL_RESCAN_DEBOUNCE_MS)
    }
    const inspectEventForControl = (ev: unknown, triggerOnResult: boolean): void => {
      const rec = argsObjectOf(ev)
      if (rec === null) return
      const data = argsObjectOf(rec.data) ?? undefined
      if (rec.type === 'tool/call' && data !== undefined) {
        const name = typeof data.name === 'string' ? data.name : ''
        if (WRITE_TOOLS.has(name) && toolWritePathsOf(name, data.arguments).some(p => CONTROL_FILE_RE.test(p.replace(/\\/g, '/')))) {
          const cid = typeof data.callId === 'string' && data.callId !== '' ? data.callId : null
          if (cid !== null) controlWriteCalls.add(cid)
          else if (triggerOnResult) scheduleControlRescan()
        }
        return
      }
      if (rec.type === 'tool/result') {
        const cid = resultCallIdOf(data)
        if (cid !== null && controlWriteCalls.has(cid)) {
          controlWriteCalls.delete(cid)
          if (triggerOnResult) scheduleControlRescan()
        }
      }
    }
    prevPending.current = false
    // 切换会话同步复位 journal 与 policy state（BUG-087/117）：旧 trust 会驱动新 session 的 bundle 扫描。
    setTrustOwner(sessionId)
    dispatch({ kind: 'reset-session' })
    void (async () => {
      try {
        for await (const { frame, events } of followMonotonicEvents(follow, sessionId, controller.signal)) {
          const wasPending = prevPending.current
          if (frame.kind === 'history') {
            controlWriteCalls.clear()
            for (const ev of events) inspectEventForControl(ev, false)
          } else {
            inspectEventForControl(frame.event, true)
          }
          const next = foldHitlPending(events)
          // V6.0 S4：挂起到达不再自动抢跳（用户在读什么就留在哪里）——
          // 信号 = 侧栏 HITL 卡置顶 + 右栏胶囊「等你确认」+ 全屏阅读时的终稿顶部提示；问卡本身在对话里。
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
          // 观察连续性的采样点：旧会话的末态（绑定/抑制）在切换那一刻经此 ref 供切换效应读。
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
  }, [sessionId, follow, revealStatusTab, cwd])

  // 切换会话时重开状态页签（F1）：仅在"上一个会话正被观察"时触发；初始挂载与
  // 未观察会话之间的切换不动作（不覆盖用户刻意收起的常态——只在观察被切断时续上）。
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

  // ② bundle 渐进面（绑定本会话的 run；slug 变化即扫 + 30s 定时——文件在场性不高频）
  // G4（RFC cockpit-flow-face）：read 弱绑定在挂起期不作渐进面依据——立项预检读取旧 bundle
  // 会错绑（2026-09-28 首跑实证）；挂起 + 仅读绑定 → 抑制面（此刻本 run 的 bundle 多半未
  // 实例化），写命中后 boundBy 变 write 自然恢复。恢复会话只读查询（无挂起）不受影响。
  // BUG-001（2026-09-30 用户报告）补第二窗口：非挂起期的立项轨道（预检读取 → ask 发出前、
  // ask 拍板后 → 落笔前）同样错呈旧 run——kickoffSeen（ask_user_question 调用或
  // research-brief skill 加载 = 本会话在开新 run）把整个立项轨道的仅读绑定都抑制。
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
      const { signal } = currentController
      try {
        const opened = await openRun(runSource(sessionId), `drt_${boundSlug}`, { signal })
        if (stopped || signal.aborted) return
        if (!opened.ok) {
          dispatch({ kind: 'scan-bundle-failed', reads: { ...ABSENT_READS, bundle: readStateOf(opened) } })
          return
        }
        const view = opened.value
        const names = view.names
        const [
          evidenceDir,
          topicsArt,
          protocolArt,
          finalDir,
          leadsArt,
          findingsArt,
          receiptArt,
          planArt,
          planDir,
          reviewArt,
          readinessArt,
          questionArt,
          finalArt,
        ] = await Promise.all([
          names.has('evidence') ? view.list('evidence', { signal }) : Promise.resolve(null),
          names.has('topics.md') ? readArtifact(view, 'topics.md', { signal }) : Promise.resolve({ state: 'absent' as const, text: null }),
          names.has('protocol.json')
            ? readProtocolContract(view, signal)
            : Promise.resolve({ state: 'absent' as const, text: null, value: null }),
          names.has('final') ? view.list('final', { signal }) : Promise.resolve(null),
          readArtifact(view, 'leads.md', { signal }),
          readArtifact(view, 'findings.md', { signal }),
          readArtifact(view, 'delivered.json', { signal, decoder: decodeDeliveredReceipt }),
          readArtifact(view, 'plan.md', { signal }),
          names.has('plan') ? view.list('plan', { signal }) : Promise.resolve(null),
          readArtifact(view, 'review.md', { signal }),
          readArtifact(view, 'review/readiness.json', { signal, decoder: (_raw, rawText) => parseReadinessDeclaration(rawText) }),
          readArtifact(view, 'question.md', { signal }),
          readArtifact(view, 'final.md', { signal }),
        ])
        const isAborted = (): boolean => stopped || signal.aborted
        if (isAborted()) return
        const evidenceState = readStateOf(evidenceDir)
        const evidenceEntries = evidenceState === 'ok' && evidenceDir !== null && evidenceDir.ok
          ? evidenceDir.value.filter(entry => entry.type === 'file')
          : []
        const evidenceFailedLog = evidenceEntries.some(entry => entry.name === '_failed.md')
        const cardEntries = evidenceEntries.filter(item => isEvidenceCardName(item.name))
        const cardReads = await Promise.all(
          cardEntries.map(async entry => ({
            entry,
            card: await readArtifact(view, `evidence/${entry.name}`, { signal }),
          })),
        )
        if (isAborted()) return
        let evidenceCount = 0
        let evidenceEmptyCount = 0
        let evidenceGapCount = 0
        let evidenceUnreadableCount = 0
        const evidenceSamples: EvidenceCardSample[] = []
        for (const { entry, card } of cardReads) {
          evidenceSamples.push({ name: entry.name, state: card.state, text: card.text })
          if (card.state === 'ok' && card.text !== null && isEvidenceCard(card.text) && !isGapCardText(card.text)) evidenceCount += 1
          else if (card.state === 'ok' && card.text !== null && isGapCardText(card.text)) evidenceGapCount += 1
          else if (card.state === 'unreadable' || card.state === 'invalid') evidenceUnreadableCount += 1
          else evidenceEmptyCount += 1
        }
        const evidenceMatrix = foldEvidenceMatrix({
          topicsState: topicsArt.state,
          topicsText: topicsArt.text,
          evidenceState,
          cards: evidenceSamples,
        })
        const resolvedLenses = resolveRunLenses({
          topicsState: topicsArt.state,
          topicsText: topicsArt.text,
          questionState: questionArt.state,
          questionText: questionArt.text,
        })
        const finalState = readStateOf(finalDir)
        const finalFileNames = finalDir !== null && finalDir.ok
          ? finalDir.value.filter(entry => entry.type === 'file').map(entry => entry.name)
          : []
        // 回执的「声称」必须用盘上在场事实核对（BUG-424）：声明了 final/vN 而该版本不在场，
        // 不得宣布已交付——回执只能自证「曾这样写」，不能自证「文件还在」。
        // 仅在 final/ 目录可读（finalState === 'ok'）时判定悬空（BUG-475）：读失败不得折成空列表误报。
        const receiptDeliveryAtScan = receiptArt.state === 'ok' ? deliveryFromReceipt(receiptArt.value, boundSlug) : null
        const declaredVersion = receiptArt.state === 'ok' ? receiptDeclaredVersionOf(receiptArt.value) : null
        // BUG-887 / BUG-1103：仅路径回执（present.path 但无 version）也要从路径推出版本；
        // 根 final.md 交付按 bundle 根目录存在性核验，不得拿 final/ 子目录文件列表误报悬空。
        const bundlePrefix = `drt_${boundSlug}/`
        const receiptRelIdx = receiptDeliveryAtScan === null ? -1 : receiptDeliveryAtScan.path.lastIndexOf(bundlePrefix)
        const receiptRel = receiptDeliveryAtScan === null
          ? null
          : (receiptRelIdx >= 0 ? receiptDeliveryAtScan.path.slice(receiptRelIdx + bundlePrefix.length) : receiptDeliveryAtScan.path)
        const receiptIsRootFinal = receiptRel === 'final.md'
        const declaredFinalName = receiptDeliveryAtScan?.path.split('/').at(-1)
          ?? (declaredVersion === null ? null : `v${declaredVersion}.md`)
        const rootFinalOnDisk = names.has('final.md')
        const danglingReceipt = receiptArt.state === 'ok'
          && declaredFinalName !== null
          && (receiptIsRootFinal
            ? !rootFinalOnDisk
            : ((finalState === 'ok' || finalState === 'absent') && !finalFileNames.includes(declaredFinalName)))
        const nextReceiptDelivery = receiptArt.state === 'ok' && !danglingReceipt ? receiptDeliveryAtScan : null
        const versions = latestRunVersion(finalFileNames)
        const planText = planArt.state === 'ok' ? planArt.text : null
        const planSnapshotNames = planDir !== null && planDir.ok
          ? planDir.value.filter(entry => entry.type === 'file').map(entry => entry.name)
          : []
        const reviewText = reviewArt.state === 'ok' ? reviewArt.text : null
        const declarationText = readinessArt.state === 'ok' ? readinessArt.text : null
        const reading = readinessOfSources({ reviewText, declarationText, hasReviewDir: names.has('review') })
        const needsFinalBinding = readinessArt.state === 'ok' && readinessArt.value?.version === 3 && reading.pass === true
        let actualFinalSha256: string | null = null
        if (needsFinalBinding && view.readBytes !== undefined) {
          const bytes = await view.readBytes('final.md', { signal })
          if (isAborted()) return
          if (bytes.ok) actualFinalSha256 = await sha256HexOfBytes(bytes.value)
          if (isAborted()) return
        }
        const reviewReading = withReadinessFinalBinding({
          reading,
          declaration: readinessArt.state === 'ok' ? readinessArt.value : null,
          actualFinalSha256,
        })
        // 结论未定：空/读失败的 review 或 readiness 声明；或 readiness 的 missing/invalid/mismatch/ambiguous。
        // 不把非 declaration/prose 的 source 折成 null 后让步骤条按 read ok 给 ✓（BUG-363/366）。
        const nextReviewVerdict = reviewVerdictOf(reviewReading, { review: reviewArt.state, readiness: readinessArt.state })
        const reviewFail = (() => {
          switch (nextReviewVerdict) {
            case 'fail': return true
            case 'pass': return false
            case 'conflict':
            case 'unconfirmed':
            case 'absent':
              return null
            default:
              return assertNever(nextReviewVerdict)
          }
        })()
        const questionText = questionArt.state === 'ok' ? questionArt.text : null
        const questionBody = questionBodyLineOf(questionText)
        const raw = questionBody
        const flat = raw
        const firstLine = flat === null || flat === '' ? null : flat.length > 72 ? `${flat.slice(0, 72)}…` : flat
        const questionIssue = artifactBodyIssueOf(questionArt.state, questionBody !== null)
        const leadsBody = leadsArt.state === 'ok' && hasBodyText(leadsArt.text)
        const findingsBody = findingsArt.state === 'ok' && hasBodyText(findingsArt.text)
        const finalBody = finalArt.state === 'ok' && hasBodyText(finalArt.text)
        const leadsIssue = artifactBodyIssueOf(leadsArt.state, leadsBody)
        const findingsIssue = artifactBodyIssueOf(findingsArt.state, findingsBody)
        const evidenceIssue = evidenceState === 'unreadable'
          ? 'unreadable'
          : evidenceCount === 0 && evidenceGapCount === 0 && (evidenceEntries.length > 0 || evidenceFailedLog)
            ? (evidenceUnreadableCount > 0 ? 'unreadable' : evidenceFailedLog && evidenceEmptyCount === 0 ? 'failed-only' : 'empty')
            : null
        const finalBodyIssue = artifactBodyIssueOf(finalArt.state, finalBody)
        const stepInputs: RunStepInputs = {
          question: questionIssue !== null ? 'unknown' : (questionArt.state === 'ok' && questionBody !== null ? 'present' : 'absent'),
          team: questionArt.state === 'ok' && questionBody !== null ? 'present' : 'absent',
          leads: leadsIssue !== null ? 'unknown' : (leadsBody ? 'present' : 'absent'),
          evidence: evidenceIssue !== null ? 'unknown' : evidenceCount,
          findings: findingsIssue !== null ? 'unknown' : (findingsBody ? 'present' : 'absent'),
          review: nextReviewVerdict === 'unconfirmed' || nextReviewVerdict === 'conflict'
            ? 'unknown'
            : (nextReviewVerdict === 'pass' || nextReviewVerdict === 'fail' ? 'present' : 'absent'),
          final: finalBodyIssue !== null ? 'unknown' : (finalBody ? 'present' : 'absent'),
        }
        dispatch({
          kind: 'scan-succeeded',
          receiptDelivery: nextReceiptDelivery,
          receiptDangling: danglingReceipt,
          reviewVerdict: nextReviewVerdict,
          reviewDetail: reviewReading.detail ?? null,
          reads: {
            bundle: 'ok',
            question: questionArt.state,
            review: reviewArt.state,
            readiness: readinessArt.state,
            evidence: evidenceState,
            plan: planArt.state,
            leads: leadsArt.state,
            findings: findingsArt.state,
            final: finalState,
            receipt: receiptArt.state,
          },
          // G3（RFC cockpit-flow-face）：剥 markdown 强调符再截断——`**` 与反引号是源文件
          // 标记不是内容；截断补省略号，不在字中间装作完整句。
          face: {
            questionLine: firstLine,
            questionIssue,
            hasQuestion: questionArt.state === 'ok' && questionBody !== null,
            leadsIssue,
            findingsIssue,
            evidenceIssue,
            // 部分卡读失败不得因为「至少有一张可读」被吞掉（BUG-388）：计数照给可读卡，另记缺口数。
            evidenceUnreadable: evidenceUnreadableCount,
            finalBodyIssue,
            steps: deriveSteps(stepInputs),
            stepInputs,
            evidenceCount,
            delivered: finalBody,
            versions,
            reviewFail,
            planText,
            planSnapshotNames,
            questionText,
            finalFileNames,
            hasFinal: finalBody,
            runDir: view.dir,
            protocol: { state: protocolArt.state, contract: protocolArt.value },
            evidenceMatrix,
            resolvedLenses,
          },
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

  // 交付事实（issue 2026-10-19）：`present` 声明 = 交付的机械判据（node-gate 门②）；`final.md`
  // 在场只说明"有终稿可审"（综合步就落盘），两者不可互相顶替——⑤ 的措辞与门都由此分流。
  // 作用域仅限当前 boundSlug（跨 run 不继承旧交付），且 v2+ rerun 在飞期间不得以旧交付假绿并吞报错（BUG-601）。
  const activeBoundSlug = activeTrust.kind === 'bound' ? activeTrust.slug : null
  const rawDelivery = useMemo(
    () => (activeBoundSlug === null ? null : (latestFinalDeliveryForSlug(journalEvents, cwd, activeBoundSlug) ?? receiptDelivery)),
    [journalEvents, cwd, activeBoundSlug, receiptDelivery],
  )
  const rawDeliveredVersion = useMemo(
    () => (activeBoundSlug === null
      ? null
      : (latestPresentedFinalVersionForSlug(journalEvents, cwd, activeBoundSlug) ?? finalVersionOfPath(rawDelivery?.path))),
    [journalEvents, cwd, activeBoundSlug, rawDelivery],
  )

  // BUG-906：终稿可用性 = missing 时，交付态在一切派生投影（anchor/步骤/版本面）上都不成立；
  // 只有 delivery 本身保留，供视图显示「终稿缺失」横幅。
  const availabilityFacts = useFinalAvailability(props.finalAvailability)
  const finalMissing = rawDelivery !== null
    && finalAvailabilityOf(availabilityFacts, sessionId ?? '', rawDelivery.path) === 'missing'
  const rawDelivered = rawDelivery !== null && !finalMissing

  const rows = useMemo(() => foldActivityRows(journalEvents, t), [journalEvents, t])
  const streamFailure = useMemo(() => streamFailureOf(journalEvents), [journalEvents])
  useEffect(() => {
    const timer = setInterval(() => { setNowTick(Date.now()) }, 30_000)
    return () => { clearInterval(timer) }
  }, [])
  const health = useMemo(() => (journalEvents.length === 0 ? null : runHealthOf(journalEvents, { now: nowTick })), [journalEvents, nowTick])
  const rawAnchors = useMemo(
    () => deriveAnchors(
      journalEvents,
      rawFace !== null ? { question: rawFace.hasQuestion, delivered: rawDelivered } : undefined,
      t,
    ),
    [journalEvents, rawFace, rawDelivered, t],
  )

  // rerun 版本面（只读投影）：交付版本由 present 见证 + `final/vN` 版本账推定；
  // `final.md` 是工作稿，不冒充已交付；交付由 `deliverables/presented` + final/vN 见证（D28）。
  const hitl2Pending = rawAnchors.find(a => a.key === 'anchor-2')?.state === 'pending'
  const versionFace: RunVersionFace | null = useMemo(
    () => rawFace === null
      ? null
      : runVersionFaceOf({
        planText: rawFace.planText,
        planSnapshotNames: rawFace.planSnapshotNames,
        finalFileNames: rawFace.finalFileNames,
        questionText: rawFace.questionText,
        delivered: rawDelivered,
        deliveredVersion: rawDeliveredVersion,
        hitlPending: hitl2Pending,
        draftPresent: rawFace.hasFinal,
      }, props.t),
    [rawFace, rawDelivered, rawDeliveredVersion, hitl2Pending, props.t],
  )
  const projectionReopened = useMemo(
    () => {
      if (journalEvents.length === 0) return false
      const proj = foldResearchRunEvents(journalEvents, cwd === undefined ? undefined : { cwd })
      return isProjectionReopened(proj)
    },
    [journalEvents, cwd],
  )
  const rerunPending = projectionReopened
    || (versionFace !== null && isRerunPendingDelivery(rawFace?.questionText, versionFace.deliveredFinalVersion))
  const delivery = rerunPending ? null : rawDelivery
  const delivered = delivery !== null && !finalMissing
  const face = useMemo(
    () => (rawFace === null
      ? null
      : rawFace.stepInputs === undefined
        ? rawFace
        : { ...rawFace, steps: deriveSteps(rawFace.stepInputs, t, { delivered }) }),
    [rawFace, t, delivered],
  )
  const anchors = useMemo(
    () => deriveAnchors(journalEvents, face !== null ? { question: face.hasQuestion, delivered } : undefined, t),
    [journalEvents, face, delivered, t],
  )

  return {
    rows, hitl, journalEvents, face, unbound, trust, journalSeen, sessionRunning, kickoffHold, error, reads,
    reviewVerdict, reviewDetail, scanSettled, scanStarted, retrying, retryFeedback, retry,
    memberSummaries, team, members, delivery, streamFailure, anchors, health, versionFace, receiptDangling, finalMissing,
  }
}
