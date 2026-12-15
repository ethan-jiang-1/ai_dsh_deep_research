// status-state.ts — 「研究状态」页签纯状态机与通知列表派生（从 useStatusFeed / ResearchStatusTab 抽出）。
//
// 让状态复位、scan 升降级、trust 防抖比对与警告横幅列表脱离 React Hook / JSX 壳，可无浏览器单测。
import type { SetStateAction } from 'react'
import type { ActivityRow } from '../../lib/events/activity-fold.ts'
import type { HitlState } from '../../lib/events/hitl-fold.ts'
import type { MemberActivitySummary } from '../../lib/events/member-activity.ts'
import type { ReviewVerdict } from '../../lib/review/review-readiness.ts'
import { assertNever, artifactReadIssueOf, type ArtifactState, type StatusReads } from '../../lib/run/artifact-read.ts'
import type { BindingTrust } from '../../lib/run/binding-trust.ts'
import type { deliveryFromReceipt } from '../../lib/run/final-target.ts'
import { isActivePlanNode, planIndex } from '../../lib/plan/plan-index.ts'
import type { TopicSpec } from '../../lib/run/evidence-matrix.ts'
import type { DeepResearchPackLocaleKey } from '../locales.ts'
import type { BundleFace } from '../contract/status-types.ts'

/** 初始/无绑定时的读取态：十个观测工件都还没有读到。 */
export const ABSENT_READS: StatusReads = {
  bundle: 'absent', question: 'absent', review: 'absent', readiness: 'absent', evidence: 'absent', plan: 'absent', leads: 'absent', findings: 'absent', final: 'absent', receipt: 'absent',
}

/** 绑定可信性的值键（状态页全值比对用：kind/slug/reason/boundBy 任一变化都要重扫）。 */
export function trustKey(trust: BindingTrust): string {
  if (trust.kind === 'bound') return `bound:${trust.slug}:${trust.boundBy}`
  if (trust.kind === 'suppressed') return `suppressed:${trust.slug}:${trust.reason}`
  return 'unbound'
}

export interface StatusFeedState {
  readonly rows: readonly ActivityRow[]
  readonly hitl: HitlState
  readonly journalEvents: readonly unknown[]
  readonly face: BundleFace | null
  readonly unbound: boolean
  readonly trust: BindingTrust
  readonly journalSeen: boolean
  readonly receiptDelivery: ReturnType<typeof deliveryFromReceipt> | null
  /** 回执声明的终稿版本不在盘上（声称 ≠ 事实，BUG-424）——视图用显性告警替代「已交付」。 */
  readonly receiptDangling: boolean
  readonly kickoffHold: boolean
  readonly error: string | null
  readonly reads: StatusReads
  readonly reviewVerdict: ReviewVerdict
  readonly reviewDetail: string | null
  readonly scanSettled: boolean
  readonly scanStarted: boolean
  readonly retrying: boolean
  readonly retryFeedback: 'checked' | 'failed' | null
  readonly memberSummaries: Readonly<Record<string, MemberActivitySummary>>
}

export const INITIAL_STATUS_FEED_STATE: StatusFeedState = {
  rows: [],
  hitl: { pending: false, since: undefined },
  journalEvents: [],
  face: null,
  unbound: false,
  trust: { kind: 'unbound' },
  journalSeen: false,
  receiptDelivery: null,
  receiptDangling: false,
  kickoffHold: false,
  error: null,
  reads: ABSENT_READS,
  reviewVerdict: 'absent',
  reviewDetail: null,
  scanSettled: false,
  scanStarted: false,
  retrying: false,
  retryFeedback: null,
  memberSummaries: {},
}

export type StatusFeedAction =
  | { readonly kind: 'reset-session' }
  | {
    readonly kind: 'journal-frame'
    readonly events: readonly unknown[]
    readonly rows?: readonly ActivityRow[]
    readonly hitl: HitlState
    readonly trust: BindingTrust
  }
  | { readonly kind: 'journal-error'; readonly message: string }
  | { readonly kind: 'unsettled-trust'; readonly trust: BindingTrust }
  | { readonly kind: 'scan-started' }
  | { readonly kind: 'scan-bundle-failed'; readonly reads: StatusReads }
  | {
    readonly kind: 'scan-succeeded'
    readonly reads: StatusReads
    readonly face: BundleFace
    readonly receiptDelivery: ReturnType<typeof deliveryFromReceipt> | null
    readonly receiptDangling?: boolean
    readonly reviewVerdict: ReviewVerdict
    readonly reviewDetail: string | null
  }
  | { readonly kind: 'scan-threw' }
  | { readonly kind: 'retry-requested' }
  | { readonly kind: 'member-summaries'; readonly value: SetStateAction<Readonly<Record<string, MemberActivitySummary>>> }

/** 状态流状态机的唯一纯转移函数：切会话、流事件、绑定与扫描降级都在此显性收口。 */
export function reduceStatusFeed(state: StatusFeedState, action: StatusFeedAction): StatusFeedState {
  switch (action.kind) {
    case 'reset-session':
      return INITIAL_STATUS_FEED_STATE
    case 'journal-frame':
      return {
        ...state,
        journalEvents: action.events,
        journalSeen: true,
        rows: action.rows ?? state.rows,
        hitl: action.hitl,
        trust: trustKey(action.trust) === trustKey(state.trust) ? state.trust : action.trust,
      }
    case 'journal-error':
      return { ...state, error: action.message }
    case 'unsettled-trust':
      return {
        ...state,
        face: null,
        receiptDelivery: null,
        receiptDangling: false,
        reads: ABSENT_READS,
        reviewVerdict: 'absent',
        reviewDetail: null,
        error: null,
        scanSettled: false,
        retrying: false,
        retryFeedback: null,
        unbound: action.trust.kind === 'unbound' && state.journalSeen,
        kickoffHold: action.trust.kind === 'suppressed' && action.trust.reason === 'kickoff',
      }
    case 'scan-started':
      return { ...state, scanStarted: true, unbound: false, kickoffHold: false }
    case 'scan-bundle-failed':
      return {
        ...state,
        face: null,
        receiptDelivery: null,
        receiptDangling: false,
        reads: action.reads,
        reviewVerdict: 'absent',
        reviewDetail: null,
        scanSettled: true,
        retrying: false,
        retryFeedback: state.retrying ? 'failed' : state.retryFeedback,
      }
    case 'scan-succeeded':
      return {
        ...state,
        face: action.face,
        receiptDelivery: action.receiptDelivery,
        receiptDangling: action.receiptDangling === true,
        reads: action.reads,
        reviewVerdict: action.reviewVerdict,
        reviewDetail: action.reviewDetail,
        scanSettled: true,
        retrying: false,
        retryFeedback: state.retrying ? 'checked' : state.retryFeedback,
      }
    case 'scan-threw':
      return {
        ...state,
        face: null,
        receiptDelivery: null,
        receiptDangling: false,
        reads: { ...ABSENT_READS, bundle: 'unreadable' },
        reviewVerdict: 'absent',
        reviewDetail: null,
        scanSettled: true,
        retrying: false,
        retryFeedback: state.retrying ? 'failed' : state.retryFeedback,
      }
    case 'retry-requested':
      return { ...state, scanSettled: false, retrying: true, retryFeedback: null }
    case 'member-summaries':
      return {
        ...state,
        memberSummaries: typeof action.value === 'function' ? action.value(state.memberSummaries) : action.value,
      }
    default:
      return assertNever(action)
  }
}

export interface StatusNotice {
  readonly id: 'question' | 'leads' | 'findings' | 'evidence' | 'review' | 'plan' | 'final'
  readonly key: DeepResearchPackLocaleKey
  /** 具体读失败/非法明细（如 readiness version/counts），有则显性展示（BUG-755）。 */
  readonly detail?: string
  /** 可翻译的明细 key（计划/回执非法原因，BUG-765/764）。 */
  readonly detailKey?: DeepResearchPackLocaleKey
}

export function receiptIssueKeyOf(receipt: ArtifactState): DeepResearchPackLocaleKey | null {
  if (receipt === 'unreadable' || receipt === 'empty') return 'statusReceiptReadFailed'
  if (receipt === 'invalid') return 'statusReceiptInvalid'
  return null
}

export function planIssueKeyOf(plan: ArtifactState, planText?: string | null): DeepResearchPackLocaleKey | null {
  const issue = artifactReadIssueOf(plan)
  if (issue === 'unreadable') return 'statusPlanReadFailed'
  if (issue === 'empty') return 'statusPlanEmpty'
  if (plan === 'ok' && planText !== undefined && planText !== null && planIndex(planText).table.status === 'invalid') {
    return 'statusPlanInvalid'
  }
  return null
}

/** 数据驱动的业务摘要警告列表：取代组件内 7 段重复的 JSX 判空与按钮模板。 */
export function collectStatusNotices(input: {
  readonly face: BundleFace | null
  readonly reads: StatusReads
  readonly reviewVerdict: ReviewVerdict
  readonly reviewDetail?: string | null
}): readonly StatusNotice[] {
  const { face, reads, reviewVerdict, reviewDetail = null } = input
  const questionKey: DeepResearchPackLocaleKey | null = face?.questionIssue === 'body-empty'
    ? 'statusQuestionBodyEmpty'
    : reads.question === 'unreadable'
      ? 'statusQuestionReadFailed'
      : reads.question === 'empty' ? 'statusQuestionEmpty' : null
  const leadsKey: DeepResearchPackLocaleKey | null = face?.leadsIssue === 'unreadable'
    ? 'statusLeadsReadFailed'
    : face?.leadsIssue !== null && face?.leadsIssue !== undefined ? 'statusLeadsEmpty' : null
  const findingsKey: DeepResearchPackLocaleKey | null = face?.findingsIssue === 'unreadable'
    ? 'statusFindingsReadFailed'
    : face?.findingsIssue !== null && face?.findingsIssue !== undefined ? 'statusFindingsEmpty' : null
  const evidenceKey: DeepResearchPackLocaleKey | null = reads.evidence === 'unreadable' || face?.evidenceIssue === 'unreadable'
    ? 'statusEvidenceReadFailed'
    : face?.evidenceIssue === 'failed-only'
      ? 'statusEvidenceFailedOnly'
      : face?.evidenceIssue === 'empty'
        ? 'statusEvidenceEmpty'
        // 部分卡不可读（BUG-388）：目录可读、也有可读卡时，缺口仍必须显性。
        : (face?.evidenceUnreadable ?? 0) > 0 ? 'statusEvidencePartialUnreadable' : null
  const reviewKey: DeepResearchPackLocaleKey | null = reviewVerdict === 'conflict'
    ? 'statusReviewConflict'
    : reads.review === 'unreadable'
      ? 'statusReviewReadFailed'
      : reads.review === 'empty'
        ? 'statusReviewEmpty'
        : reviewVerdict === 'unconfirmed' ? 'statusReviewUnconfirmed' : null
  const planKey = planIssueKeyOf(reads.plan, face?.planText)
  const planDetailKey: DeepResearchPackLocaleKey | null = (() => {
    switch (reads.plan) {
      case 'invalid': return 'statusPlanInvalidDetail'
      case 'empty': return 'statusPlanEmptyDetail'
      case 'ok':
      case 'absent':
      case 'unreadable': return null
      default: return assertNever(reads.plan)
    }
  })()
  // final/ 目录读失败与工作稿 final.md 读失败是两件事（BUG-389）：目录不可读 → 版本/入口失效；
  // 工作稿不可读 → 正文暂不可用。两者都要显性。
  const finalKey: DeepResearchPackLocaleKey | null = reads.final === 'unreadable'
    ? 'statusFinalDirReadFailed'
    : face?.finalBodyIssue === 'unreadable' ? 'statusFinalReadFailed' : null

  const candidates: readonly (StatusNotice | null)[] = [
    questionKey !== null ? { id: 'question', key: questionKey } : null,
    leadsKey !== null ? { id: 'leads', key: leadsKey } : null,
    findingsKey !== null ? { id: 'findings', key: findingsKey } : null,
    evidenceKey !== null ? { id: 'evidence', key: evidenceKey } : null,
    reviewKey !== null ? { id: 'review', key: reviewKey, ...(reviewDetail !== null && reviewDetail.trim() !== '' ? { detail: reviewDetail } : {}) } : null,
    planKey !== null ? { id: 'plan', key: planKey, ...(planDetailKey !== null ? { detailKey: planDetailKey } : {}) } : null,
    finalKey !== null ? { id: 'final', key: finalKey } : null,
  ]
  return candidates.filter((notice): notice is StatusNotice => notice !== null)
}

export type CriticHealingState = 'healing' | 'none'

/**
 * 推进期 Critic `FAIL` 语境分流（V5.5 逆境自愈美学）：
 * 仅在自主推进期内（`focusPhase === 'running'` 且未交付）出现 `reviewVerdict === 'fail'` 时判为严谨自愈；
 * HITL2、已交付或 conflict/unconfirmed/absent/pass 一律返回 `'none'`（严守 fail-closed）。
 */
export function criticHealingStateOf(input: {
  readonly focusPhase: string
  readonly reviewVerdict: ReviewVerdict
  readonly delivered: boolean
  readonly sessionRunning?: boolean
  readonly activeMembers?: number
}): CriticHealingState {
  if (input.focusPhase !== 'running' || input.delivered || input.reviewVerdict !== 'fail') return 'none'
  if (input.sessionRunning === false && (input.activeMembers ?? 0) === 0) return 'none'
  return 'healing'
}

export interface BlueprintTrack {
  readonly id: string
  readonly label: string
}

const EXPLORATION_KINDS = new Set(['broad-scan', 'deep-dive', 'cross-check', 'search', 'fetch'])

/**
 * 从真实落盘的 `plan.md` 顶层调研节点提取并行调研支线（最多 4 条），缺失/无效时回退 `topics.md` 标题，绝不虚构。
 */
export function blueprintTracksOf(
  planText: string | null | undefined,
  topics: readonly TopicSpec[] | undefined,
): readonly BlueprintTrack[] {
  if (typeof planText === 'string' && planText.trim() !== '') {
    const parsed = planIndex(planText)
    if (parsed.table.status === 'decoded' && parsed.topLevel.length > 0) {
      const tracks: BlueprintTrack[] = []
      for (const node of parsed.topLevel) {
        if (!isActivePlanNode(node)) continue
        const kind = (node.kind ?? '').toLowerCase()
        if (kind !== '' && !EXPLORATION_KINDS.has(kind)) continue
        const label = (node.question ?? node.output ?? '').trim()
        if (label === '') continue
        tracks.push({ id: node.id, label })
        if (tracks.length >= 4) break
      }
      if (tracks.length > 0) return tracks
    }
  }
  if (topics !== undefined && topics.length > 0) {
    return topics
      .filter(topic => topic.title.trim() !== '')
      .slice(0, 4)
      .map(topic => ({ id: topic.id, label: topic.title.trim() }))
  }
  return []
}
