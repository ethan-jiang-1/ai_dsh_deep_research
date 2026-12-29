// node-gate-delivery-gate.ts — Gate A delivery completeness (keyless pure logic).
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { runType } from './schema-scan-core.ts'
import { finalVersionsIn } from '../shared/final-version.ts'
import {
  AUDIT_CONTRACT_DATE,
  isPreContract,
  isPreReadinessBindingContract,
  PRE_CONTRACT_NOTE,
  readinessBindingOfBundle,
  readinessOfBundle,
  auditCriticalCount,
} from '../shared/node-gate-contracts.ts'
import { isHitl2DecisionMention } from '../shared/node-gate-session-gates.ts'
import { decisionsLines } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { receiptProblems } from '../shared/run-receipt.ts'
import { activeReviewScope, reviewContractIssues } from './review-contract.ts'
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
export function deliveryGate(
  bundleDir: string,
  auditDate?: string | null,
  { requireReview = true }: { requireReview?: boolean } = {},
): { status: 'PASS' | 'RED' | 'N/A' | 'PRE-CONTRACT'; detail: string } {
  const finalPath = join(bundleDir, 'final.md')
  if (!existsSync(finalPath)) {
    return { status: 'N/A', detail: 'final.md 不在场——门A 无对象（bundle 未到交付段）' }
  }
  const finalDir = join(bundleDir, 'final')
  const versionNums = finalVersionsIn(finalDir)
  const versionFiles = versionNums.map(n => `v${n}.md`)
  const latestVersion = versionNums.length > 0 ? Math.max(...versionNums) : null
  const hasReview = existsSync(join(bundleDir, 'review.md'))
  const reviewText = hasReview ? readFileSync(join(bundleDir, 'review.md'), 'utf8') : ''
  const { pass: reviewPass, conditional, source: readinessSource } = readinessOfBundle(bundleDir)
  const quickFactual = runType(bundleDir) === 'quick_factual'
  const delivered = versionFiles.length > 0
  const problems: string[] = []
  let forbidPreContract = false
  let legacyBindingPreContractDetail: string | null = null
  if (hasReview) problems.push(...reviewContractIssues(bundleDir, { readinessPass: reviewPass ?? undefined }))
  // A1 的**升级路径**（BUG-039，2026-10-18 端到端实测）：readiness FAIL 且审查轮用尽时，手册与
  const qTextA1 = existsSync(join(bundleDir, 'question.md')) ? readFileSync(join(bundleDir, 'question.md'), 'utf8') : ''
  // 收窄（同轮实测 + EXP-040 + BUG-1185）：仅检当前终局轮，readiness 声明须为合法 FAIL（declaration/prose，损坏/缺失不豁免），
  const escalationNoted = maskMarkdownLines(activeReviewScope(reviewText)).some(l => (
    /(?:未决项[^\n]{0,30}升级|按上限升级|升级[^\n]{0,20}(?:审阅|裁决))/.test(l)
    // BUG-1212：否定只认紧邻升级短语的否定（不要/无需/不按…升级）与「无未决项」；
    && !/(?:(?:没有|无|暂无|未发现|不存在)\s*未决项|未决项\s*(?:为|是|共)?\s*(?:0|零)\s*(?:条|项)?|(?:无需|不需要|不要|不应|不得|禁止|不按|不能|不予|暂不|勿)\s*(?:按上限\s*)?升级|(?<!得)不\s*(?:按上限\s*)?升级)/.test(l)
  ))
  const validFailSource = readinessSource === 'declaration' || readinessSource === 'prose'
  // BUG-873：escalation 只认 ## Decisions 节内的 HITL2 拍板行；模板/§Protocol 等正文里的
  const escalationAdjudicated = validFailSource && escalationNoted
    && decisionsLines(qTextA1).some(l => /^\s*-/.test(l) && isHitl2DecisionMention(l))
  if (requireReview && delivered && hasReview && !reviewPass && !escalationAdjudicated) {
    problems.push(
      `final/ 版本记账在场（${versionFiles.join(', ')}）而 review readiness 非 PASS——交付越过审查前置（NODES 第 6 行：PASS = HITL2 前置；修正 = 补审查轮使 readiness 判 PASS，或按处置流程显式记账）`,
    )
  }
  if (requireReview && delivered && !hasReview && !quickFactual) {
    problems.push('final/ 版本记账在场而 review.md 缺席（非 quick_factual 豁免形态）——审查前置整缺的交付（修正 = 补 review.md 判 readiness，或按处置流程显式记账）')
  }
  if (reviewPass || delivered) {
    if (!existsSync(join(finalDir, 'v1.md'))) {
      problems.push('交付前置达成（readiness PASS）但 final/v1.md 版本记账缺席（geometry-coaching 实测形态；修正 = 交付时按 templates/run/final 落 v1 记账）')
    }
    const auditPath = join(bundleDir, 'audit.md')
    if (!existsSync(auditPath)) {
      problems.push('交付前置达成但 audit.md 缺席——操作侧审计未做（NODES 第 8 行交付判据含审计 CRITICAL=0；修正 = 跑 node checks/run-gates/evidence-audit.ts <bundle> --write 落盘审计报告，或直接 run-accept）')
    } else {
      let auditText
      try {
        auditText = readFileSync(auditPath, 'utf8')
      } catch (error) {
        problems.push(`audit.md 无法读取，不能核实 CRITICAL=0（${error instanceof Error ? error.message : String(error)}）`)
      }
      if (auditText !== undefined) {
        const audit = auditCriticalCount(auditText, basename(bundleDir))
        if (!audit.valid) {
          problems.push(`audit.md 报告格式无效，不能核实 CRITICAL=0（${audit.reason}）`)
        } else if (audit.count !== 0) {
          problems.push(`audit.md 报告发现 CRITICAL ${audit.count}，交付要求必须为 0（先修复发现后重跑 evidence-audit）`)
        }
      }
    }
  }
  const bindingCheck = readinessBindingOfBundle(bundleDir, {
    targetRel: latestVersion !== null ? `final/v${latestVersion}.md` : 'final.md',
    targetVersion: latestVersion,
  })
  if (bindingCheck !== null && !bindingCheck.result.ok) {
    if (bindingCheck.result.reason === 'legacy_unbound') {
      if (!quickFactual) {
        if (isPreReadinessBindingContract(bundleDir, auditDate)) {
          legacyBindingPreContractDetail = bindingCheck.result.detail
        } else {
          problems.push(bindingCheck.result.detail)
          forbidPreContract = true
        }
      }
    } else {
      problems.push(bindingCheck.result.detail)
      forbidPreContract = true
    }
  }
  if (existsSync(join(bundleDir, 'run.md'))) {
    for (const issue of receiptProblems(bundleDir).problems) problems.push(`回执不一致：${issue}`)
  }
  const pre = !forbidPreContract && isPreContract(bundleDir, auditDate, AUDIT_CONTRACT_DATE)
  if (problems.length === 0) {
    if (legacyBindingPreContractDetail !== null) {
      return {
        status: 'PRE-CONTRACT',
        detail: `${legacyBindingPreContractDetail}${conditional ? '；⚠ readiness 为附条件 PASS（条件性显性化）' : ''}${PRE_CONTRACT_NOTE}`,
      }
    }
    const base = !reviewPass && !delivered
      ? 'final.md 在场而交付段未进入（无版本记账、readiness 非 PASS）——A1/A2 无对象'
      : '交付件齐：final/v1.md 版本记账 + bundle 身份匹配的 audit.md（可解析、CRITICAL=0）'
    const exemptNote = !hasReview && quickFactual ? '；quick_factual 编制豁免 review.md（豁免依据 = question.md 类型标记）' : ''
    return { status: 'PASS', detail: base + exemptNote + (conditional ? '；⚠ readiness 为附条件 PASS（条件性显性化——HITL2 拍板前请核条件）' : '') }
  }
  return {
    status: pre ? 'PRE-CONTRACT' : 'RED',
    detail:
      problems.join('；') +
      (conditional ? '；⚠ readiness 为附条件 PASS（条件性显性化）' : '') +
      (pre ? '（契约前交付——如实报告不计红，存量由对账步处置，run bundle 是交付记录不改历史）' : ''),
  }
}
