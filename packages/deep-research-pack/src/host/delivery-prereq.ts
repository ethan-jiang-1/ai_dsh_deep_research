/**
 * Host 共享：交付前置核验单源深模块（`present` 守卫与 `bundle_freeze_delivery` 共用）。
 *
 * 收口两处重复且曾发生漂移的核验：
 *   1. `question.md` 与 HITL2 `§Decisions` 拍板记录；
 *   2. 有 Critic 审查义务（非 quick，或 quick 的 protocol.gates.critic≠none）：`review.md` 非空
 *      + `review/readiness.json`（含 `PASS`、v3 内容哈希绑定及历史 v2
 *      `isPreReadinessBindingContract` 断代豁免）；无审查义务的 quick 才可跳过；
 *   3. 有 claim 义务（非 quick，或 quick 的 gates 派生 `claimPolicy≠none`）：`review/claims.json`
 *      在场走严格 `parseClaims` 与 `finalRef` 对账；
 *   4. `claimCoverageProblemsForBundle` 文件级覆盖核验；
 *   5. 无审查义务的 quick 若已落盘 v3 PASS 声明，同样校验内容哈希绑定。
 *
 * 调用方独有检查留在外层：`present` 负责交付副本参数顺序与在盘检查；
 * `bundle_freeze_delivery` 负责 `final.md` UTF-8 校验、`brief.json` 与门 C。
 */
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { isPreReadinessBindingContract } from './bundle-date.ts'
import { claimCoverageProblemsForBundle, type ClaimCoverageIo } from './claim-coverage.ts'
import { resolveEffectiveRunPolicy } from './run-policy.ts'
import {
  decisionsLines,
  isHitl2DecisionMention,
  parseReadinessDeclaration,
  readinessOfSources,
  verifyReadinessFinalBinding,
} from '../lib/review/review-readiness.ts'
import { parseClaims } from '../lib/run/verdicts-schema.ts'

/** 交付前置失败码（调用方按各自前缀映射报错）。 */
export type DeliveryPrereqCode =
  | 'protocol_conflict'
  | 'missing_question'
  | 'missing_hitl2'
  | 'missing_review'
  | 'readiness_unmet'
  | 'invalid_claims'
  | 'claim_verdicts_unmet'

export interface DeliveryPrereqProblem {
  readonly code: DeliveryPrereqCode
  readonly detail: string
}

export interface DeliveryPrereqInput {
  readonly bundleAbs: string
  readonly targetVersion: number
  readonly targetLabel: string
  /** 优先使用调用方已读取的 `question.md` 文本；省略时经 `io` 读取。 */
  readonly qText?: string | null
  /** 由调用方计算的目标终稿原始字节 SHA-256（惰性，避免无关路径读盘）。 */
  readonly resolveTargetSha256: () => string | null
  /** 全部文件系统读取经由此适配器完成（调用方负责 symlink / 越界保护）。 */
  readonly io: ClaimCoverageIo
}

export interface DeliveryPrereqResult {
  readonly isQuick: boolean
  readonly problems: readonly DeliveryPrereqProblem[]
}

function checkV3Binding(input: {
  readonly bundleAbs: string
  readonly declText: string
  readonly targetVersion: number
  readonly targetLabel: string
  readonly resolveTargetSha256: () => string | null
  readonly allowLegacyExemption: boolean
  readonly onlyIfV3Pass: boolean
}): DeliveryPrereqProblem | null {
  const parsedDecl = parseReadinessDeclaration(input.declText)
  if (!parsedDecl.ok) {
    return input.onlyIfV3Pass
      ? null
      : { code: 'readiness_unmet', detail: `review/readiness.json 非法：${parsedDecl.detail}` }
  }
  if (input.onlyIfV3Pass && (parsedDecl.value.version !== 3 || parsedDecl.value.readiness !== 'PASS')) {
    return null
  }
  const binding = verifyReadinessFinalBinding({
    declaration: parsedDecl.value,
    actualFinalSha256: input.resolveTargetSha256(),
    targetLabel: input.targetLabel,
    targetVersion: input.targetVersion,
  })
  if (binding.ok) return null
  if (input.allowLegacyExemption && binding.reason === 'legacy_unbound' && isPreReadinessBindingContract(input.bundleAbs)) {
    return null
  }
  return { code: 'readiness_unmet', detail: binding.detail }
}

/**
 * 评估交付 / 冻结共享前置条件（零副作用；读盘经 `io` 注入）。
 * 先检 `question.md` 与 HITL2（与冻结前原有错误优先级一致），再检审查、claims 与覆盖率。
 */
export function evaluateDeliveryPrereqs(input: DeliveryPrereqInput): DeliveryPrereqResult {
  const qPath = join(input.bundleAbs, 'question.md')
  const qText = input.qText !== undefined
    ? input.qText
    : (input.io.existsSync(qPath) ? input.io.readTextSync(qPath) : null)
  const policy = resolveEffectiveRunPolicy({ bundleAbs: input.bundleAbs, qText, io: input.io })
  const isQuick = policy.isQuick
  const review = policy.review
  // quick 是运行类型，不再等价于免审：是否要求 Critic 审查 / claim 覆盖由 protocol.gates 派生。
  const needsReview = !isQuick || review?.criticReview === true
  const needsClaims = !isQuick || (review !== null && review.claimPolicy !== 'none')
  const problems: DeliveryPrereqProblem[] = []

  if (policy.conflict !== null) {
    problems.push(policy.conflict)
  }

  if (qText === null) {
    problems.push({ code: 'missing_question', detail: 'question.md 缺失' })
  } else if (!decisionsLines(qText).some(line => isHitl2DecisionMention(line))) {
    problems.push({
      code: 'missing_hitl2',
      detail: 'question.md §Decisions 缺 HITL2 拍板记录行（须先完成 HITL2 审阅确认并回写记账）',
    })
  } else if (
    input.targetVersion >= 2
    && !decisionsLines(qText).some(line => isHitl2DecisionMention(line) && new RegExp(`\\bv${input.targetVersion}\\b`, 'i').test(line))
  ) {
    problems.push({
      code: 'missing_hitl2',
      detail: `question.md §Decisions 缺 v${input.targetVersion} 的 HITL2 拍板记录行（重跑版本须显式记录 v${input.targetVersion} 拍板，旧版拍板不可复用）`,
    })
  }

  const readinessPath = join(input.bundleAbs, 'review', 'readiness.json')
  const readinessExists = input.io.existsSync(readinessPath)
  const declText = readinessExists ? input.io.readTextSync(readinessPath) : null

  if (needsReview) {
    const reviewPath = join(input.bundleAbs, 'review.md')
    const reviewExists = input.io.existsSync(reviewPath)
    const reviewText = reviewExists ? input.io.readTextSync(reviewPath) : null
    const hasReviewDir = input.io.existsSync(join(input.bundleAbs, 'review'))
    let readinessPassed = false

    if (!reviewExists || reviewText === null || reviewText.trim() === '') {
      problems.push({
        code: 'missing_review',
        detail: 'review.md 缺失、为空或不可读（非 quick_factual 或协议 gates.critic≠none 须落盘非空审查报告）',
      })
    }
    if (!readinessExists) {
      problems.push({
        code: 'readiness_unmet',
        detail: 'review/readiness.json 缺失（须 Critic 调用 review_submit_readiness 提交 PASS）',
      })
    } else {
      const actualReviewSha256 = typeof input.io.sha256Sync === 'function'
        ? input.io.sha256Sync(reviewPath)
        : (reviewText === null ? null : createHash('sha256').update(reviewText, 'utf8').digest('hex'))
      const reading = readinessOfSources({
        reviewText: reviewText ?? '',
        declarationText: declText,
        hasReviewDir: hasReviewDir || declText !== null,
        actualReviewSha256,
      })
      if (reading.pass !== true) {
        problems.push({
          code: 'readiness_unmet',
          detail: `Critic 审查未通过 PASS（${reading.detail ?? reading.source}）`,
        })
      } else {
        readinessPassed = true
        if (declText !== null) {
          const bindingProblem = checkV3Binding({
            bundleAbs: input.bundleAbs,
            declText,
            targetVersion: input.targetVersion,
            targetLabel: input.targetLabel,
            resolveTargetSha256: input.resolveTargetSha256,
            allowLegacyExemption: true,
            onlyIfV3Pass: false,
          })
          if (bindingProblem !== null) problems.push(bindingProblem)
        }
      }
    }

    if (needsClaims) {
      const claimsPath = join(input.bundleAbs, 'review', 'claims.json')
      if (input.io.existsSync(claimsPath)) {
        const claimsText = input.io.readTextSync(claimsPath)
        if (claimsText === null) {
          problems.push({ code: 'invalid_claims', detail: 'review/claims.json 不可读' })
        } else {
          const parsedClaims = parseClaims(claimsText)
          if (parsedClaims.value === null || parsedClaims.problems.length > 0) {
            problems.push({
              code: 'invalid_claims',
              detail: `review/claims.json 不合法（${parsedClaims.problems.map(p => p.detail).join('；')}）`,
            })
          } else if (parsedClaims.value.finalRef !== input.targetVersion) {
            problems.push({
              code: 'invalid_claims',
              detail: `review/claims.json 的 finalRef=v${parsedClaims.value.finalRef} 与交付版本 v${input.targetVersion} 不一致（须 Critic 重审当前版本并更新 review/claims.json）`,
            })
          }
        }
      }
    }

    if (needsClaims && policy.conflict === null) {
      const claimCoverage = claimCoverageProblemsForBundle({
        bundleAbs: input.bundleAbs,
        qText,
        readinessPass: readinessPassed,
        io: input.io,
      })
      if (claimCoverage.required && claimCoverage.problems.length > 0) {
        problems.push({
          code: 'claim_verdicts_unmet',
          detail: claimCoverage.problems.map(problem => problem.detail).join('；'),
        })
      }
    }
  } else if (declText !== null) {
    // quick 且协议无 Critic 审查义务时免 review/readiness；若已落盘 v3 PASS 声明但内容哈希失配，仍须拦截。
    const bindingProblem = checkV3Binding({
      bundleAbs: input.bundleAbs,
      declText,
      targetVersion: input.targetVersion,
      targetLabel: input.targetLabel,
      resolveTargetSha256: input.resolveTargetSha256,
      allowLegacyExemption: false,
      onlyIfV3Pass: true,
    })
    if (bindingProblem !== null) problems.push(bindingProblem)
  }

  return { isQuick, problems }
}
