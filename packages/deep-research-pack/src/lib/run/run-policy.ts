/**
 * run-policy.ts — 运行期 `quick_factual` 策略锚定与审查义务纯判据核。
 *
 * 锚定只回答“这是不是 quick”：以不可篡改的 `protocol.json` 约束 `question.md` 的
 * `quick_factual` 声明；`critic` / `hitl2` / `claim_verification` 不是运行类型身份，
 * 而是由同一份 approved gates 派生出的审查/claim 义务。唯一派生出入口：
 * `reviewObligationsOf`（`claimPolicyOf` 仍是 claim 策略单源）。
 *
 * 兼容边界：
 * - 无 `protocol.json` 的历史 quick 包保留“无 Critic 审查”语义；
 * - 有 protocol 时必须 approved + quick band + 合法 approval/gates 才允许 quick 类型；
 * - 损坏、draft、非 quick、非法 gates 均 fail-closed 为 `protocol_conflict`。
 */
import { runTypeFromQuestionText } from '../review/review-readiness.ts'
import { parseStrictJson } from '../shared/json-strict.ts'
import { asRecord } from '../shared/text-fold.ts'

/** 门的 policy 枚举（不作为用户偏好开放；Host/门禁/Claim 策略共用）。 */
export const GATE_ENUMS = Object.freeze({
  hitl1: Object.freeze(['protocol_projection', 'none']),
  hitl2: Object.freeze(['review', 'none']),
  evidence_threshold: Object.freeze(['A', 'B', 'C']),
  critic: Object.freeze(['report', 'claim', 'both', 'none', 'light']),
  claim_verification: Object.freeze(['on', 'off']),
})

export type RunClaimPolicy = 'none' | 'claims' | 'full'

/** claim 裁决策略（BUG-287）：full = claims+verdict；claims = 只要求 claims 表；none = 不要求。 */
export function claimPolicyOf(gates: unknown): RunClaimPolicy {
  const rec = asRecord(gates)
  if (rec !== null) {
    if (rec.claim_verification === 'off') return 'none'
    if (rec.critic === 'none' || rec.critic === 'report') return 'none'
    if (rec.critic === 'light') return 'claims'
  }
  return 'full'
}

/** 锚定后的审查义务；`reviewExempt` 是唯一可跳过 Critic 审查的商业判断，不等于 quick 类型。 */
export interface EffectiveReviewPolicy {
  readonly criticReview: boolean
  readonly claimPolicy: RunClaimPolicy
  readonly reviewExempt: boolean
}

export interface EffectiveRunPolicy {
  readonly isQuick: boolean
  /** 仅有效 quick（含无 protocol 的历史 quick）有值；非 quick/冲突为 null。 */
  readonly review: EffectiveReviewPolicy | null
  readonly conflict: { readonly code: 'protocol_conflict'; readonly detail: string } | null
}

/** 从合法 approved gates 派生审查义务；非法 gates 由调用方先行拒绝。 */
export function reviewObligationsOf(gates: unknown): EffectiveReviewPolicy {
  const rec = asRecord(gates)
  const critic = typeof rec?.critic === 'string' ? rec.critic : ''
  const claimPolicy = claimPolicyOf(gates)
  const criticReview = critic !== 'none'
  return {
    criticReview,
    claimPolicy,
    reviewExempt: !criticReview && claimPolicy === 'none',
  }
}

function quickConflict(detail: string): EffectiveRunPolicy {
  return {
    isQuick: false,
    review: null,
    conflict: { code: 'protocol_conflict', detail },
  }
}

function gateValuesValid(gates: Record<string, unknown>): boolean {
  const keys = ['hitl1', 'hitl2', 'evidence_threshold', 'critic', 'claim_verification'] as const
  return keys.every((key) => {
    const value = gates[key]
    return typeof value === 'string' && GATE_ENUMS[key].includes(value)
  })
}

/** 校验 approved quick anchor 并派生审查义务；任何缺/错字段都给出可操作 detail。 */
function anchoredQuickReview(
  protocol: Record<string, unknown>,
): { readonly review: EffectiveReviewPolicy } | { readonly conflict: string } {
  const status = typeof protocol.status === 'string' ? protocol.status : 'unknown'
  const approvalBasis = typeof protocol.approval_basis === 'string' ? protocol.approval_basis : 'unknown'
  const effort = asRecord(protocol.effort)
  const band = typeof effort?.band === 'string' ? effort.band : 'unknown'
  const gates = asRecord(protocol.gates)
  const hitl1 = typeof gates?.hitl1 === 'string' ? gates.hitl1 : 'unknown'
  const critic = typeof gates?.critic === 'string' ? gates.critic : 'unknown'
  const hitl2 = typeof gates?.hitl2 === 'string' ? gates.hitl2 : 'unknown'
  const claim = typeof gates?.claim_verification === 'string' ? gates.claim_verification : 'unknown'
  const observed = `status=${status}, approval_basis=${approvalBasis}, effort.band=${band}, gates.hitl1=${hitl1}, gates.critic=${critic}, gates.hitl2=${hitl2}, gates.claim_verification=${claim}`
  const base = `protocol.json 未构成已批准 quick_factual 协议（${observed}），与 question.md 的 quick_factual 冲突——禁止篡改 question.md 降级绕过审查`
  if (status !== 'approved') return { conflict: base }
  if (band !== 'quick') return { conflict: base }
  if (gates === null || !gateValuesValid(gates)) return { conflict: base }
  if (claim === 'on' && (critic === 'none' || critic === 'report')) return { conflict: base }
  const approvalValid = hitl1 === 'none'
    ? approvalBasis === 'auto'
    : (approvalBasis === 'card' || approvalBasis === 'revision')
  if (!approvalValid) return { conflict: base }
  return { review: reviewObligationsOf(gates) }
}

/** 根据已读文本纯计算 bundle 的有效 quick/审查/claim 义务（零 Node I/O）。 */
export function evaluateRunPolicyFromTexts(input: EvaluateRunPolicyFromTextsInput): EffectiveRunPolicy {
  const questionSaysQuick = runTypeFromQuestionText(input.qText) === 'quick_factual'
  if (!questionSaysQuick) return { isQuick: false, review: null, conflict: null }
  if (!input.protocolPresent) {
    // 历史无 protocol 快答：保留“无 Critic 审查”兼容；HITL2 交付记录仍由交付门另守。
    return {
      isQuick: true,
      review: {
        criticReview: false,
        claimPolicy: 'none',
        reviewExempt: true,
      },
      conflict: null,
    }
  }
  const parsed = typeof input.protocolText === 'string' ? parseStrictJson(input.protocolText) : null
  const record = parsed?.ok === true ? asRecord(parsed.value) : null
  if (record === null) {
    return quickConflict('protocol.json 在盘但不可读或非合法 JSON，拒绝按 question.md 的 quick_factual 豁免审查（fail-closed）')
  }
  const anchored = anchoredQuickReview(record)
  if ('conflict' in anchored) return quickConflict(anchored.conflict)
  return { isQuick: true, review: anchored.review, conflict: null }
}

export interface EvaluateRunPolicyFromTextsInput {
  readonly qText: string | null | undefined
  readonly protocolPresent: boolean
  readonly protocolText: string | null | undefined
}
