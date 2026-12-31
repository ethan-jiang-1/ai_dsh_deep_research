/**
 * hitl-resolver.ts — V2 三级 HITL 决策引擎（判型只认结构化 `question.id`，文本锚点不作自动决策依据；单一裁决真源 = `dsh-deep-research-pack/domain`）。
 *
 * V2 核心修正（D2/D6/N15/N18）：
 *   1. 删除影子 `readiness.json` 解析器，全部经 `artifacts.ts` → `dsh-deep-research-pack/domain` 解析（含 v2 闭集、重复键、BUG-872 与散文冲突对账）；
 *   2. `clarification` 卡片禁用 `fallbackToFirst`（无显式推荐文案时 `recommendedAnswers: []`）并标记 `mustAskUser: true`，彻底堵死下游盲调 `use_recommended` 击穿 N3；
 *   3. 中英双语偏好匹配（`method`/`depth`/`language`/`audience`）全部走 `dsh-deep-research-pack/domain` 别名表；
 *   4. HITL2 `readiness` fail-closed：仅 `verdict === 'pass'`（或 `quick_factual` 明确豁免且 `verdict === 'absent'`）才自动放行定稿；
 *      `fail` 有界补研耗尽、或非快查任务的 `absent`/`unconfirmed`/`conflict` 均收口为 `finalize_partial`（绝不盲放行撞碎 `validatePresentGuard`）。
 *   5. BUG-962：语义卡（plan / rerun / finalize）只在锚点选项确实命中时回复，绝不 fallback 到 `options[0]`；锚点缺失 → suspend。
 *   6. BUG-963：MCP 侧判型只信结构化 `question.id`，文本锚点只能算 clarification（不得自动代答）。
 *   7. BUG-964：推荐项必须逐题非空；optionless / 推荐不完整时 suspend（不产生 `selected: []` 的空推荐）。
 *   8. BUG-965：推荐锚点是否定感知的（「不推荐」「Not recommended」「非默认」不算推荐）。
 */
import {
  approvalLabelOf,
  STANDARD_HITL1_INTAKE_IDS,
  STANDARD_HITL1_PLAN_ID,
  STANDARD_HITL2_DELIVERY_ID,
  type HitlCardKind,
} from 'dsh-deep-research-pack/hitl'
import {
  buildAudienceOptionMatchers,
  buildDepthOptionMatchers,
  buildLanguageOptionMatchers,
  buildMethodOptionMatchers,
  type DomainReviewVerdict,
  type DomainRunType,
} from 'dsh-deep-research-pack/domain'
import { inspectBundleState } from './artifacts.ts'
import type { CallerPreferences, HitlMode, QuestionAnswerItem, QuestionItem, ReadinessDetails } from './types.ts'

/** 盘上 Critic `review/readiness.json` 读取快照（零影子契约：由 `dsh-deep-research-pack/domain` 派生）。 */
export interface ReadinessSnapshot {
  readonly status: 'PASS' | 'FAIL' | 'UNKNOWN'
  readonly verdict: DomainReviewVerdict
  readonly runType: DomainRunType
  /** quick 且协议无 Critic 审查义务；缺省 undefined = 不得自动定稿（fail-closed）。 */
  readonly reviewExempt?: boolean
  readonly path: string | null
  readonly critical: number
  readonly major: number
  readonly minor: number
  readonly unverified: number
  readonly recheckedUrls: number
  readonly summary: string
  readonly details: ReadinessDetails
}

/** `HitlResolver.resolve` 的三态确定性裁决。 */
export type HitlDecision =
  | {
      readonly action: 'reply'
      readonly cardKind: HitlCardKind
      readonly answers: readonly QuestionAnswerItem[]
      readonly nextAutoReruns: number
      readonly detail: string
    }
  | {
      readonly action: 'suspend'
      readonly cardKind: HitlCardKind
      readonly mustAskUser: boolean
      readonly recommendedAnswers: readonly QuestionAnswerItem[]
      readonly reason: string
    }
  | {
      readonly action: 'finalize_partial'
      readonly cardKind: HitlCardKind
      readonly readiness: ReadinessSnapshot
      readonly reason: string
    }

/** 扫描工作区内最新（或指定 `preferredSlug`）`drt_<slug>/` 的权威 Critic 裁决（零影子解析）。 */
export function inspectWorkspaceReadiness(workspaceDir: string, preferredSlug?: string | null): ReadinessSnapshot {
  const inspected = inspectBundleState(workspaceDir, { preferredSlug: preferredSlug ?? null })
  const d = inspected.readinessDetails
  const legacyStatus: 'PASS' | 'FAIL' | 'UNKNOWN' = d.verdict === 'pass'
    ? 'PASS'
    : (d.verdict === 'fail' ? 'FAIL' : 'UNKNOWN')
  return {
    status: legacyStatus,
    verdict: d.verdict,
    runType: inspected.runType,
    reviewExempt: inspected.reviewExempt,
    path: inspected.readinessPath,
    critical: d.counts?.critical ?? 0,
    major: d.counts?.major ?? 0,
    minor: d.counts?.minor ?? 0,
    unverified: d.counts?.unverified ?? 0,
    recheckedUrls: d.counts?.rechecked_urls ?? 0,
    summary: d.summary,
    details: d,
  }
}

type OptionTextMatcher = RegExp | ((text: string) => boolean)

const RECOMMENDATION_TOKEN_RE = /(?<!un)(?:推荐|recommended|default|默认)/gi
const NEGATED_RECOMMENDATION_PREFIX_RE =
  /(?:(?:不|非|并非|不是|不再|未|无|没有|没|勿|别)(?:是|要|能|需|用|允许|应该|建议|推荐|打算)?|(?<![a-z])(?:not(?:\s+(?:yet|to\s+be))?|cannot(?:\s+be)?|no\s+longer|never|no|non|without|isn't|aren't|wasn't|don't|doesn't)(?:\s+(?:the|a|an|our|your|actually|really|good))*\b)[\s,，:：;；、-]*$/i
const NEGATED_OPTION_PREFIX_RE =
  /(?:(?:不|非|并非|不是|不再|未|无|没有|没|勿|别|暂缓|暂不|先不|跳过|取消|放弃|先修订|稍后)(?:是|要|能|需|用|允许|应该|建议|打算)?|(?<![a-z])(?:not(?:\s+(?:yet|to\s+be))?|cannot(?:\s+be)?|no\s+longer|never|no|non|without|skip|cancel|defer|postpone|later|isn't|aren't|don't|doesn't)(?:\s+(?:the|a|an|our|your|actually))?\b)[\s,，:：;；、-]*$/i
// BUG-1224：整段标签层面的推荐否定——不能因同一 label 里还有「默认」等正向 token 就推荐它。
const NEGATED_RECOMMENDATION_LABEL_RE =
  /(?:不推荐|不建议|不是推荐|并非推荐|非推荐|未推荐|无推荐|unrecommended|un[-\s]+recommended|not\s+(?:a\s+|an\s+|the\s+)?recommended|no\s+longer\s+recommended|never\s+recommended|non[-\s]?recommended)/i
const HIGH_RISK_CONFLICT_RE =
  /(?:暂缓|暂不|先不|跳过|取消|放弃|先修订|稍后再|稍后|不执行|终止|拒绝|否决|\b(?:skip|cancel|defer|postpone|later|hold\s+off|do\s+not\s+execute|reject|abort)\b)/i
const STANDARD_HITL1_INTAKE_SLOT_IDS = new Set([
  'research_type', 'method', 'depth', 'effort', 'language', 'lang', 'audience', 'reader', 'output', 'output_shape', 'sources',
])
const normalizeMatchText = (raw: string): string => raw.normalize('NFKC').replace(/\p{Cf}/gu, '')

/**
 * BUG-965 / BUG-1078 / BUG-1144：推荐锚点必须是否定感知且经过 NFKC 与零宽归一。
 */
function hasRecommendedMarker(rawText: string): boolean {
  const text = normalizeMatchText(rawText)
  if (NEGATED_RECOMMENDATION_LABEL_RE.test(text)) return false
  for (const match of text.matchAll(RECOMMENDATION_TOKEN_RE)) {
    const start = match.index
    const prefix = text.slice(Math.max(0, start - 32), start)
    if (!NEGATED_RECOMMENDATION_PREFIX_RE.test(prefix)) return true
  }
  return false
}

function optionTextMatches(matcher: OptionTextMatcher, rawText: string): boolean {
  const text = normalizeMatchText(rawText)
  // BUG-1225：冲突动词过滤是所有 matcher 的公共前置——函数型 matcher（hasRecommendedMarker）
  // 不能早返回绕过它（「推荐，暂缓确认」不得自动选中）。
  if (HIGH_RISK_CONFLICT_RE.test(text)) return false
  if (typeof matcher === 'function') return matcher(text)
  const flags = matcher.flags.includes('g') ? matcher.flags : `${matcher.flags}g`
  const re = new RegExp(matcher.source, flags)
  for (const match of text.matchAll(re)) {
    const prefix = text.slice(Math.max(0, match.index - 24), match.index)
    if (!NEGATED_OPTION_PREFIX_RE.test(prefix)) return true
  }
  return false
}

/**
 * BUG-963：MCP 侧只信结构化 `question.id`（`research_type`/`hitl1_plan`/`hitl2_delivery`）。
 * `classifyHitlCard` 的文本锚点会把含「finalize / 修订计划 / 研究类型」的普通澄清误判成 HITL 卡并自动代答。
 */
function hitlCardKindOf(questions: readonly QuestionItem[]): HitlCardKind {
  const ids = new Set(questions.map(item => item.id.trim()))
  if (ids.has(STANDARD_HITL2_DELIVERY_ID)) return 'hitl2_delivery'
  if (ids.has(STANDARD_HITL1_PLAN_ID)) return 'hitl1_plan'
  if (STANDARD_HITL1_INTAKE_IDS.some(id => ids.has(id))) return 'hitl1_intake'
  return 'clarification'
}

function pickOptionLabel(
  item: QuestionItem,
  matchers: readonly OptionTextMatcher[],
  fallbackToFirst: boolean,
  opts: { readonly labelOnly?: boolean; readonly rejectConflict?: boolean; readonly requireUnique?: boolean } = {},
): string | null {
  const options = item.options ?? []
  const allowed = opts.rejectConflict === true
    ? options.filter(opt => !HIGH_RISK_CONFLICT_RE.test(opt.label))
    : options
  // BUG-1070 / BUG-1122：高风险决策仅匹配 opt.label 且拒收含冲突/暂缓/跳过动词选项。
  if (opts.requireUnique === true) {
    // BUG-1222：多个选项都命中锚点 = 歧义，必须 suspend，绝不能按数组顺序取第一个。
    const matched = new Set<string>()
    for (const matcher of matchers) {
      for (const opt of allowed) {
        const hit = optionTextMatches(matcher, opt.label)
          || (opts.labelOnly !== true && typeof opt.description === 'string' && optionTextMatches(matcher, opt.description))
        if (hit) matched.add(opt.label)
      }
    }
    return matched.size === 1 ? [...matched][0] ?? null : null
  }
  for (const matcher of matchers) {
    const labelHit = allowed.find(opt => optionTextMatches(matcher, opt.label))
    if (labelHit !== undefined) return labelHit.label
    if (opts.labelOnly !== true) {
      const descHit = allowed.find(opt => typeof opt.description === 'string' && optionTextMatches(matcher, opt.description))
      if (descHit !== undefined) return descHit.label
    }
  }
  if (fallbackToFirst && allowed.length > 0 && allowed[0] !== undefined) {
    return allowed[0].label
  }
  return null
}

/** BUG-962 / BUG-1122：高风险语义卡只在 label 锚点逐题唯一命中且无冲突动词时回复；否则 suspend。 */
function buildAnchoredAnswers(
  questions: readonly QuestionItem[],
  matchers: readonly OptionTextMatcher[],
): QuestionAnswerItem[] | null {
  const answers: QuestionAnswerItem[] = []
  for (const item of questions) {
    const label = pickOptionLabel(item, matchers, false, { labelOnly: true, rejectConflict: true, requireUnique: true })
    if (label === null) return null
    answers.push({ id: item.id, selected: [label] })
  }
  return answers
}

/** detail 记实际选中的标签（BUG-962：不再写死「已批准/已补研」而与答案矛盾）。 */
function selectedLabelDetail(answers: readonly QuestionAnswerItem[]): string {
  return [...new Set(answers.flatMap(a => a.selected))].join(' / ')
}

function isStandardHitl1IntakeSlot(id: string): boolean {
  const normalized = id.trim().toLowerCase()
  return STANDARD_HITL1_INTAKE_SLOT_IDS.has(normalized)
}

function buildRecommendedAnswers(
  questions: readonly QuestionItem[],
  preferences: CallerPreferences,
  options: { readonly fallbackToFirst: boolean; readonly applyPreferences: boolean; readonly onlyStandardFallback?: boolean },
): QuestionAnswerItem[] {
  const out: QuestionAnswerItem[] = []
  for (const item of questions) {
    const headerAndText = `${item.id} ${item.header ?? ''} ${item.question}`.toLowerCase()
    const matchers: OptionTextMatcher[] = []
    if (options.applyPreferences) {
      if (/method|方法|research_type|研究类型|打法/.test(headerAndText) && preferences.method) {
        matchers.push(...buildMethodOptionMatchers(preferences.method))
      }
      if (/depth|effort|深度|投入/.test(headerAndText) && preferences.depth) {
        matchers.push(...buildDepthOptionMatchers(preferences.depth))
      }
      if (/lang|语言/.test(headerAndText) && preferences.language) {
        matchers.push(...buildLanguageOptionMatchers(preferences.language))
      }
      if (/audience|reader|受众|读者/.test(headerAndText) && preferences.audience) {
        matchers.push(...buildAudienceOptionMatchers(preferences.audience))
      }
    }
    matchers.push(hasRecommendedMarker)
    // BUG-1071 / BUG-1123：混在 HITL1 卡里的非标准澄清子题（如 data_scope）严禁自动推荐或猜选。
    if (options.onlyStandardFallback === true && !isStandardHitl1IntakeSlot(item.id)) continue
    const allowFallback = options.fallbackToFirst && (options.onlyStandardFallback !== true || isStandardHitl1IntakeSlot(item.id))
    const label = pickOptionLabel(item, matchers, allowFallback, { rejectConflict: true })
    if (label !== null) {
      out.push({ id: item.id, selected: [label] })
    }
  }
  return out
}

/** 构造单次 `HitlResolver` 求值输入。 */
export interface ResolveHitlInput {
  readonly questions: readonly QuestionItem[]
  readonly hitlMode: HitlMode
  readonly preferences: CallerPreferences
  readonly autoReruns: number
  readonly maxAutoReruns: number
  readonly readiness?: ReadinessSnapshot
}

function fallbackUnknownReadiness(): ReadinessSnapshot {
  return {
    status: 'UNKNOWN',
    verdict: 'absent',
    runType: null,
    reviewExempt: false,
    path: null,
    critical: 0,
    major: 0,
    minor: 0,
    unverified: 0,
    recheckedUrls: 0,
    summary: 'no readiness.json',
    details: {
      status: 'ABSENT',
      verdict: 'absent',
      conditional: false,
      counts: null,
      summary: 'no readiness.json',
    },
  }
}

/**
 * 纯函数式三级 HITL 决策器（无副作用、确定性可 PBT 穷举）。
 */
export function resolveHitlQuestion(input: ResolveHitlInput): HitlDecision {
  const cardKind = hitlCardKindOf(input.questions)

  // N3 + D2 红线：任意未知/歧义 clarification 绝不猜答、且禁止伪造推荐项（fallbackToFirst = false）
  if (cardKind === 'clarification') {
    const explicitRecommended = buildRecommendedAnswers(input.questions, input.preferences, {
      fallbackToFirst: false,
      applyPreferences: false,
    })
    return {
      action: 'suspend',
      cardKind,
      mustAskUser: true,
      recommendedAnswers: explicitRecommended,
      reason: 'unclassified_clarification_requires_caller',
    }
  }

  const recommendedAnswers = buildRecommendedAnswers(input.questions, input.preferences, {
    // BUG-962 / BUG-1071：fallbackToFirst 只保留给标准 HITL1 intake 槽位；混卡里的未知澄清子题绝不猜选。
    fallbackToFirst: cardKind === 'hitl1_intake',
    onlyStandardFallback: true,
    applyPreferences: true,
  })

  // interactive_bridge 模式：所有 HITL 卡片均交还调用方决策
  if (input.hitlMode === 'interactive_bridge') {
    return {
      action: 'suspend',
      cardKind,
      mustAskUser: recommendedAnswers.length < input.questions.length,
      recommendedAnswers,
      reason: 'interactive_bridge_mode',
    }
  }

  if (cardKind === 'hitl1_intake') {
    const hasNonStandardSubQuestion = input.questions.some(q => !isStandardHitl1IntakeSlot(q.id))
    if (hasNonStandardSubQuestion || recommendedAnswers.length < input.questions.length) {
      // BUG-964 / BUG-1123：混合卡含任意非标准澄清子题或无完整推荐选项 → 必须挂起交由人工决策。
      return {
        action: 'suspend',
        cardKind,
        mustAskUser: true,
        recommendedAnswers,
        reason: hasNonStandardSubQuestion
          ? 'hitl1_intake_mixed_with_clarification_subquestion'
          : 'hitl1_intake_no_complete_recommended_answer',
      }
    }
    return {
      action: 'reply',
      cardKind,
      answers: recommendedAnswers,
      nextAutoReruns: input.autoReruns,
      detail: 'auto_hitl1_intake',
    }
  }

  if (cardKind === 'hitl1_plan') {
    const hasMixedSubQuestion = input.questions.some(q => q.id !== 'hitl1_plan')
    if (hasMixedSubQuestion) {
      return {
        action: 'suspend',
        cardKind,
        mustAskUser: true,
        recommendedAnswers,
        reason: 'hitl1_plan_mixed_with_clarification_subquestion',
      }
    }
    const answers = buildAnchoredAnswers(input.questions, [/按计划开跑|run as planned/i, /确认|proceed|start/i])
    if (answers === null) {
      return {
        action: 'suspend',
        cardKind,
        mustAskUser: true,
        recommendedAnswers,
        reason: 'hitl1_plan_no_anchored_option',
      }
    }
    return {
      action: 'reply',
      cardKind,
      answers,
      nextAutoReruns: input.autoReruns,
      detail: `auto_hitl1_plan_approved: ${selectedLabelDetail(answers)}`,
    }
  }

  // cardKind === 'hitl2_delivery'
  const hasMixedHitl2SubQuestion = input.questions.some(q => q.id !== 'hitl2_delivery')
  if (hasMixedHitl2SubQuestion) {
    return {
      action: 'suspend',
      cardKind,
      mustAskUser: true,
      recommendedAnswers,
      reason: 'hitl2_delivery_mixed_with_clarification_subquestion',
    }
  }
  if (input.hitlMode === 'auto_hitl1_only') {
    return {
      action: 'suspend',
      cardKind,
      mustAskUser: false,
      recommendedAnswers,
      reason: 'auto_hitl1_only_pauses_at_hitl2',
    }
  }

  const readiness = input.readiness ?? fallbackUnknownReadiness()
  const effectiveVerdict: DomainReviewVerdict = readiness.verdict

  if (effectiveVerdict === 'fail') {
    if (input.autoReruns < input.maxAutoReruns) {
      const anchored = buildAnchoredAnswers(input.questions, [/补研究|rerun|expand|supplement/i])
      if (anchored === null) {
        return {
          action: 'suspend',
          cardKind,
          mustAskUser: true,
          recommendedAnswers,
          reason: 'hitl2_rerun_no_anchored_option',
        }
      }
      const answers = anchored.map(item => ({
        ...item,
        custom: `自动补研（第 ${input.autoReruns + 1}/${input.maxAutoReruns} 轮）：Critic readiness=FAIL（${readiness.summary}），请直接针对缺失证据/critical/major 项补查并复核，无需再次发 rerun-triage 确认卡。`,
      }))
      return {
        action: 'reply',
        cardKind,
        answers,
        nextAutoReruns: input.autoReruns + 1,
        detail: `auto_hitl2_rerun_${input.autoReruns + 1}: ${selectedLabelDetail(anchored)}`,
      }
    }
    return {
      action: 'finalize_partial',
      cardKind,
      readiness,
      reason: `readiness_fail_after_${input.autoReruns}_auto_reruns`,
    }
  }

  // D6/N15 fail-closed：仅 Critic 明确 PASS，或 quick_factual 显式豁免且无冲突/未确认时才自动放行定稿
  const canAutoFinalize = effectiveVerdict === 'pass'
    || (effectiveVerdict === 'absent' && readiness.runType === 'quick_factual' && readiness.reviewExempt === true)

  if (!canAutoFinalize) {
    return {
      action: 'finalize_partial',
      cardKind,
      readiness,
      reason: `readiness_${effectiveVerdict}_cannot_auto_finalize`,
    }
  }

  const finalizeAnswers = buildAnchoredAnswers(
    input.questions,
    [(text: string) => approvalLabelOf(text) !== null],
  )
  if (
    finalizeAnswers === null
    || finalizeAnswers.some(ans => ans.selected.length === 0 || ans.selected.some(label => approvalLabelOf(label) === null))
  ) {
    return {
      action: 'suspend',
      cardKind,
      mustAskUser: true,
      recommendedAnswers,
      reason: 'hitl2_finalize_no_anchored_option',
    }
  }
  return {
    action: 'reply',
    cardKind,
    answers: finalizeAnswers,
    nextAutoReruns: input.autoReruns,
    detail: `${effectiveVerdict === 'pass' ? 'auto_hitl2_finalize_pass' : 'auto_hitl2_finalize_quick_factual'}: ${selectedLabelDetail(finalizeAnswers)}`,
  }
}
