/**
 * hitl-resolver.ts — V2 三级 HITL 决策引擎（单一分类真源 = `dsh-deep-research-pack/hitl`，单一裁决真源 = `dsh-deep-research-pack/domain`）。
 *
 * V2 核心修正（D2/D6/N15/N18）：
 *   1. 删除影子 `readiness.json` 解析器，全部经 `artifacts.ts` → `dsh-deep-research-pack/domain` 解析（含 v2 闭集、重复键、BUG-872 与散文冲突对账）；
 *   2. `clarification` 卡片禁用 `fallbackToFirst`（无显式推荐文案时 `recommendedAnswers: []`）并标记 `mustAskUser: true`，彻底堵死下游盲调 `use_recommended` 击穿 N3；
 *   3. 中英双语偏好匹配（`method`/`depth`/`language`/`audience`）全部走 `dsh-deep-research-pack/domain` 别名表；
 *   4. HITL2 `readiness` fail-closed：仅 `verdict === 'pass'`（或 `quick_factual` 明确豁免且 `verdict === 'absent'`）才自动放行定稿；
 *      `fail` 有界补研耗尽、或非快查任务的 `absent`/`unconfirmed`/`conflict` 均收口为 `finalize_partial`（绝不盲放行撞碎 `validatePresentGuard`）。
 */
import { classifyHitlCard, type HitlCardKind } from 'dsh-deep-research-pack/hitl'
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

function pickOptionLabel(
  item: QuestionItem,
  matchers: readonly RegExp[],
  fallbackToFirst: boolean,
): string | null {
  const options = item.options ?? []
  for (const re of matchers) {
    const hit = options.find(opt => re.test(opt.label) || (typeof opt.description === 'string' && re.test(opt.description)))
    if (hit !== undefined) return hit.label
  }
  if (fallbackToFirst && options.length > 0 && options[0] !== undefined) {
    return options[0].label
  }
  return null
}

function buildRecommendedAnswers(
  questions: readonly QuestionItem[],
  preferences: CallerPreferences,
  options: { readonly fallbackToFirst: boolean; readonly applyPreferences: boolean },
): QuestionAnswerItem[] {
  const out: QuestionAnswerItem[] = []
  for (const item of questions) {
    const headerAndText = `${item.id} ${item.header ?? ''} ${item.question}`.toLowerCase()
    const matchers: RegExp[] = []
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
    matchers.push(/推荐|recommended|默认|default/i)
    const label = pickOptionLabel(item, matchers, options.fallbackToFirst)
    if (label !== null) {
      out.push({ id: item.id, selected: [label] })
    } else if (options.fallbackToFirst) {
      out.push({ id: item.id, selected: [] })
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
  const cardKind = classifyHitlCard(input.questions)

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
    fallbackToFirst: true,
    applyPreferences: true,
  })

  // interactive_bridge 模式：所有 HITL 卡片均交还调用方决策
  if (input.hitlMode === 'interactive_bridge') {
    return {
      action: 'suspend',
      cardKind,
      mustAskUser: false,
      recommendedAnswers,
      reason: 'interactive_bridge_mode',
    }
  }

  if (cardKind === 'hitl1_intake') {
    return {
      action: 'reply',
      cardKind,
      answers: recommendedAnswers,
      nextAutoReruns: input.autoReruns,
      detail: 'auto_hitl1_intake',
    }
  }

  if (cardKind === 'hitl1_plan') {
    const answers = input.questions.map((item) => {
      const label = pickOptionLabel(item, [/按计划开跑|run as planned/i, /确认|proceed|start/i], true)
      return { id: item.id, selected: label === null ? [] : [label] }
    })
    return {
      action: 'reply',
      cardKind,
      answers,
      nextAutoReruns: input.autoReruns,
      detail: 'auto_hitl1_plan_approved',
    }
  }

  // cardKind === 'hitl2_delivery'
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
      const answers = input.questions.map((item) => {
        const label = pickOptionLabel(item, [/补研究|rerun|expand|supplement/i], true)
        return {
          id: item.id,
          selected: label === null ? [] : [label],
          custom: `自动补研（第 ${input.autoReruns + 1}/${input.maxAutoReruns} 轮）：Critic readiness=FAIL（${readiness.summary}），请直接针对缺失证据/critical/major 项补查并复核，无需再次发 rerun-triage 确认卡。`,
        }
      })
      return {
        action: 'reply',
        cardKind,
        answers,
        nextAutoReruns: input.autoReruns + 1,
        detail: `auto_hitl2_rerun_${input.autoReruns + 1}`,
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
    || (effectiveVerdict === 'absent' && readiness.runType === 'quick_factual')

  if (!canAutoFinalize) {
    return {
      action: 'finalize_partial',
      cardKind,
      readiness,
      reason: `readiness_${effectiveVerdict}_cannot_auto_finalize`,
    }
  }

  const finalizeAnswers = input.questions.map((item) => {
    const label = pickOptionLabel(item, [/定稿（按现稿交付）|按现稿定稿|finalize|deliver as[- ]is/i, /确认|交付/i], true)
    return { id: item.id, selected: label === null ? [] : [label] }
  })
  return {
    action: 'reply',
    cardKind,
    answers: finalizeAnswers,
    nextAutoReruns: input.autoReruns,
    detail: effectiveVerdict === 'pass' ? 'auto_hitl2_finalize_pass' : 'auto_hitl2_finalize_quick_factual',
  }
}
