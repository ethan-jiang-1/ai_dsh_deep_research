/**
 * hitl-resolver.ts — 三级 HITL 决策引擎（单一分类真源 = `dsh-deep-research-pack/hitl`）。
 *
 * 原则：
 *   - L1 自动代答：已知结构化卡片（HITL1-A 立项 / HITL1-B 计划确认 / HITL2 PASS 交付，以及有界自动补研）；
 *   - L2 结构化挂起：`clarification`（任意未知/歧义问询）、`interactive_bridge` 全卡、`auto_hitl1_only` 的 HITL2
 *     → 绝不猜答、绝不返回 `{ cancelled: true }`，交由 Runner 落盘后直接 `disposed` 关闭 worker 等待 `research_answer`；
 *   - `readiness: FAIL` 达到 `maxAutoReruns` 上限时 → 绝不强行放行 `present`，返回 `finalize_partial` 由服务采集 `partial_unverified`。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { classifyHitlCard, type HitlCardKind } from 'dsh-deep-research-pack/hitl'
import type { CallerPreferences, HitlMode, QuestionAnswerItem, QuestionItem } from './types.ts'

/** 盘上 Critic `review/readiness.json` 读取快照。 */
export interface ReadinessSnapshot {
  readonly status: 'PASS' | 'FAIL' | 'UNKNOWN'
  readonly path: string | null
  readonly critical: number
  readonly major: number
  readonly summary: string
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
      readonly recommendedAnswers: readonly QuestionAnswerItem[]
      readonly reason: string
    }
  | {
      readonly action: 'finalize_partial'
      readonly cardKind: HitlCardKind
      readonly readiness: ReadinessSnapshot
      readonly reason: string
    }

/** 扫描工作区内最新 `drt_<slug>/review/readiness.json`（只读、零副作用）。 */
export function inspectWorkspaceReadiness(workspaceDir: string): ReadinessSnapshot {
  if (!existsSync(workspaceDir)) {
    return { status: 'UNKNOWN', path: null, critical: 0, major: 0, summary: 'workspace not found' }
  }
  let entries: string[]
  try {
    entries = readdirSync(workspaceDir).filter(name => name.startsWith('drt_')).sort()
  } catch {
    return { status: 'UNKNOWN', path: null, critical: 0, major: 0, summary: 'workspace unreadable' }
  }
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const slug = entries[i]
    if (slug === undefined) continue
    const readinessPath = join(workspaceDir, slug, 'review', 'readiness.json')
    if (!existsSync(readinessPath)) continue
    try {
      const parsed = JSON.parse(readFileSync(readinessPath, 'utf8').replace(/^\uFEFF/, '')) as {
        readiness?: unknown
        counts?: { critical?: unknown; major?: unknown }
        summary?: unknown
      }
      const rawStatus = typeof parsed.readiness === 'string' ? parsed.readiness.toUpperCase() : 'UNKNOWN'
      const status = rawStatus === 'PASS' ? 'PASS' : (rawStatus === 'FAIL' ? 'FAIL' : 'UNKNOWN')
      const critical = typeof parsed.counts?.critical === 'number' ? parsed.counts.critical : 0
      const major = typeof parsed.counts?.major === 'number' ? parsed.counts.major : 0
      const summary = typeof parsed.summary === 'string' && parsed.summary.trim() !== ''
        ? parsed.summary.trim()
        : `readiness=${status} (critical=${critical}, major=${major})`
      return { status, path: readinessPath, critical, major, summary }
    } catch {
      return { status: 'UNKNOWN', path: readinessPath, critical: 0, major: 0, summary: 'malformed readiness.json' }
    }
  }
  return { status: 'UNKNOWN', path: null, critical: 0, major: 0, summary: 'no readiness.json found' }
}

function pickOptionLabel(
  item: QuestionItem,
  matchers: readonly RegExp[],
  fallbackToFirst = true,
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
): QuestionAnswerItem[] {
  return questions.map((item) => {
    const headerAndText = `${item.id} ${item.header ?? ''} ${item.question}`.toLowerCase()
    const matchers: RegExp[] = []
    if (/method|方法|research_type|研究类型/.test(headerAndText) && preferences.method) {
      matchers.push(new RegExp(escapeRegex(preferences.method), 'i'))
    }
    if (/depth|深度/.test(headerAndText) && preferences.depth) {
      matchers.push(new RegExp(escapeRegex(preferences.depth), 'i'))
    }
    if (/lang|语言/.test(headerAndText) && preferences.language) {
      matchers.push(new RegExp(escapeRegex(preferences.language), 'i'))
    }
    matchers.push(/推荐|recommended|默认|default/i)
    const label = pickOptionLabel(item, matchers, true)
    return {
      id: item.id,
      selected: label === null ? [] : [label],
    }
  })
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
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

/**
 * 纯函数式三级 HITL 决策器（无副作用、确定性可 PBT 穷举）。
 */
export function resolveHitlQuestion(input: ResolveHitlInput): HitlDecision {
  const cardKind = classifyHitlCard(input.questions)
  const recommendedAnswers = buildRecommendedAnswers(input.questions, input.preferences)

  // N3 红线：任意未知/歧义问题绝不伪造答案，强制 L2 挂起等外部调用方回答
  if (cardKind === 'clarification') {
    return {
      action: 'suspend',
      cardKind,
      recommendedAnswers,
      reason: 'unclassified_clarification_requires_caller',
    }
  }

  // interactive_bridge 模式：所有 HITL 卡片均交还调用方决策
  if (input.hitlMode === 'interactive_bridge') {
    return {
      action: 'suspend',
      cardKind,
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
      recommendedAnswers,
      reason: 'auto_hitl1_only_pauses_at_hitl2',
    }
  }

  const readiness = input.readiness ?? { status: 'UNKNOWN', path: null, critical: 0, major: 0, summary: 'no readiness.json' }
  if (readiness.status === 'FAIL') {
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
    // 达到自动补研上限仍 FAIL：绝不放行 present（避免撞 validatePresentGuard 死循环），收口为 partial_unverified
    return {
      action: 'finalize_partial',
      cardKind,
      readiness,
      reason: `readiness_fail_after_${input.autoReruns}_auto_reruns`,
    }
  }

  // readiness === PASS 或 quick_factual（无 readiness.json）：自动确认定稿交付
  const finalizeAnswers = input.questions.map((item) => {
    const label = pickOptionLabel(item, [/定稿（按现稿交付）|按现稿定稿|finalize|deliver as[- ]is/i, /确认|交付/i], true)
    return { id: item.id, selected: label === null ? [] : [label] }
  })
  return {
    action: 'reply',
    cardKind,
    answers: finalizeAnswers,
    nextAutoReruns: input.autoReruns,
    detail: `auto_hitl2_finalize_${readiness.status.toLowerCase()}`,
  }
}
