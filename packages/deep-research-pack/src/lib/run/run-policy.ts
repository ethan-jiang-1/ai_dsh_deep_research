/**
 * run-policy.ts — 纯无 I/O 运行期 `quick_factual` 策略锚定判据核。
 *
 * 以不可篡改的 `protocol.json` 闭集约束 `question.md` 的 `quick_factual` 豁免：
 * 仅当 `protocol.json` 不在盘（历史包/无协议快答）或为严格批准态快答闭集
 * （`status=approved && approval_basis=auto && band=quick && critic=none && hitl1=none && hitl2=none && claim_verification=off`）
 * 时才允许沿用 `question.md` 的快答声明；其余一切损坏、draft、字段失配或非快答协议均 fail-closed。
 */
import { runTypeFromQuestionText } from '../review/review-readiness.ts'
import { parseStrictJson } from '../shared/json-strict.ts'
import { asRecord } from '../shared/text-fold.ts'

/** 运行期有效研究策略判定结果。 */
export interface EffectiveRunPolicy {
  readonly isQuick: boolean
  readonly conflict: { readonly code: 'protocol_conflict'; readonly detail: string } | null
}

export interface EvaluateRunPolicyFromTextsInput {
  readonly qText: string | null | undefined
  readonly protocolPresent: boolean
  readonly protocolText: string | null | undefined
}

/** 根据已读文本纯计算 bundle 的有效快答/审查策略（零 Node I/O）。 */
export function evaluateRunPolicyFromTexts(input: EvaluateRunPolicyFromTextsInput): EffectiveRunPolicy {
  const questionSaysQuick = runTypeFromQuestionText(input.qText) === 'quick_factual'
  if (!input.protocolPresent) {
    return { isQuick: questionSaysQuick, conflict: null }
  }
  const parsed = typeof input.protocolText === 'string' ? parseStrictJson(input.protocolText) : null
  const record = parsed?.ok === true ? asRecord(parsed.value) : null
  if (record === null) {
    if (!questionSaysQuick) return { isQuick: false, conflict: null }
    return {
      isQuick: false,
      conflict: {
        code: 'protocol_conflict',
        detail: 'protocol.json 在盘但不可读或非合法 JSON，拒绝按 question.md 的 quick_factual 豁免审查（fail-closed）',
      },
    }
  }
  const status = typeof record.status === 'string' ? record.status : undefined
  const approvalBasis = typeof record.approval_basis === 'string' ? record.approval_basis : undefined
  const effort = asRecord(record.effort)
  const gates = asRecord(record.gates)
  const band = typeof effort?.band === 'string' ? effort.band : undefined
  const critic = typeof gates?.critic === 'string' ? gates.critic : undefined
  const hitl1 = typeof gates?.hitl1 === 'string' ? gates.hitl1 : undefined
  const hitl2 = typeof gates?.hitl2 === 'string' ? gates.hitl2 : undefined
  const claimVerification = typeof gates?.claim_verification === 'string' ? gates.claim_verification : undefined
  const protocolExplicitlyQuick = (
    status === 'approved'
    && approvalBasis === 'auto'
    && band === 'quick'
    && critic === 'none'
    && hitl1 === 'none'
    && hitl2 === 'none'
    && claimVerification === 'off'
  )
  if (!protocolExplicitlyQuick) {
    if (!questionSaysQuick) return { isQuick: false, conflict: null }
    return {
      isQuick: false,
      conflict: {
        code: 'protocol_conflict',
        detail: `protocol.json 未构成已批准快答闭集（status=${status ?? 'unknown'}, approval_basis=${approvalBasis ?? 'unknown'}, effort.band=${band ?? 'unknown'}, gates.critic=${critic ?? 'unknown'}, gates.hitl1=${hitl1 ?? 'unknown'}, gates.hitl2=${hitl2 ?? 'unknown'}, gates.claim_verification=${claimVerification ?? 'unknown'}），与 question.md 的 quick_factual 冲突——禁止篡改 question.md 降级绕过审查`,
      },
    }
  }
  return { isQuick: questionSaysQuick, conflict: null }
}
