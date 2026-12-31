// node-gate-delivery-gate.ts — Gate A delivery completeness (keyless pure logic).
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { runPolicyOf } from './schema-scan-core.ts'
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

/**
 * 门A（交付完整性门，可导入；keyless；RFC 2026-10-07-delivery-criteria-mechanization）。
 * 为什么存在：NODES.md 第 8 行承诺交付判据 = 版本记账 + present + **审计 CRITICAL=0**，但
 * audit.md 与 final/v1.md 此前住 schema-scan「尾件缺（分档）」不计红、门④只管 vN≥2——
 * 2026-10-07 全仓审计实锤 7 个契约期交付 bundle 无 audit.md（交付判据在合同、脚本、操作面
 * 三方各是不同子集）。触发 = final.md 在场（综合产出在，交付段可判）：
 *   A1 交叉：final/ 版本记账在场（任何 vN.md）× readiness 非 PASS → RED——交付越过审查
 *      前置（NODES 第 6 行「PASS = HITL2 前置」）；
 *   A2 交付件齐（readiness PASS = 交付前置达成，门②同款触发）：final/v1.md 在场（版本
 *      记账——geometry-coaching 实测缺席形态）+ audit.md 在场且摘要/CRITICAL 节可解析、计数为 0
 *      （操作侧审计载体，evidence-audit 写盘）→ 缺席或无效/非零 RED；
 *   附条件 PASS：按 PASS 计（附条件是 critic 判断，HITL2 裁决权威在用户——机械红越权），
 *      detail 带 WARN 注记显性化，防"被读作无条件 PASS"的静默误读（mcp-hosts 实测）。
 * 断代：交付日 < AUDIT_CONTRACT_DATE → PRE-CONTRACT 不计红（run bundle 是交付记录；
 * 存量由 RFC 对账步处置）。guides61 §4 时序：evidence-audit 拍板前跑（audit.md 先落盘），
 * v1 记账拍板后落——拍板前 A2 的 v1 缺席 = 预期态（同门②/④），交付后复跑全绿。
 */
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
  // quick 是运行类型；只有协议无 Critic 审查义务（reviewExempt）才豁免 review.md。
  // 与 schema-scan、写态守卫共用 run-policy 的同一审查义务派生，不按类型一票豁免。
  const runPolicy = runPolicyOf(bundleDir)
  const quickFactual = runPolicy.isQuick
  const reviewExempt = quickFactual && runPolicy.review?.reviewExempt === true
  const delivered = versionFiles.length > 0
  const problems: string[] = []
  let forbidPreContract = false
  let legacyBindingPreContractDetail: string | null = null
  if (hasReview) problems.push(...reviewContractIssues(bundleDir, { readinessPass: reviewPass ?? undefined }))
  // A1 的**升级路径**（BUG-039，2026-10-18 端到端实测）：readiness FAIL 且审查轮用尽时，手册与
  // brief-fold 的既定处置 = 「审查未决项已按上限升级到本次审阅——由你裁决」；此时 §Decisions 有
  // HITL2 拍板行（含代理代答 provenance）= 处置已显式记账 → 不判"越过审查前置"（原来只写在修正
  // 提示里、代码不认，导致按处置流程走的 run 反而红）。记录在场即可（决策由门③ 的事件链判，D51）。
  const qTextA1 = existsSync(join(bundleDir, 'question.md')) ? readFileSync(join(bundleDir, 'question.md'), 'utf8') : ''
  // 收窄（同轮实测 + EXP-040 + BUG-1185）：仅检当前终局轮，readiness 声明须为合法 FAIL（declaration/prose，损坏/缺失不豁免），
  // 且终局轮正文有肯定的「未决项升级」陈述（「无未决项」「不要/不按上限升级」不得触发豁免）。
  const escalationNoted = maskMarkdownLines(activeReviewScope(reviewText)).some(l => (
    /(?:未决项[^\n]{0,30}升级|按上限升级|升级[^\n]{0,20}(?:审阅|裁决))/.test(l)
    // BUG-1212：否定只认紧邻升级短语的否定（不要/无需/不按…升级）与「无未决项」；
    // 「尚未解决」「未经确认」「不得不」等限定语不得把真升级陈述误判为否定。
    && !/(?:(?:没有|无|暂无|未发现|不存在)\s*未决项|未决项\s*(?:为|是|共)?\s*(?:0|零)\s*(?:条|项)?|(?:无需|不需要|不要|不应|不得|禁止|不按|不能|不予|暂不|勿)\s*(?:按上限\s*)?升级|(?<!得)不\s*(?:按上限\s*)?升级)/.test(l)
  ))
  const validFailSource = readinessSource === 'declaration' || readinessSource === 'prose'
  // BUG-873：escalation 只认 ## Decisions 节内的 HITL2 拍板行；模板/§Protocol 等正文里的
  // 「仅 HITL1 与 HITL2 两点交互」合法描述不得被当拍板记录（旧实现扫整个 question.md）。
  const escalationAdjudicated = validFailSource && escalationNoted
    && decisionsLines(qTextA1).some(l => /^\s*-/.test(l) && isHitl2DecisionMention(l))
  if (requireReview && delivered && hasReview && !reviewPass && !escalationAdjudicated) {
    problems.push(
      `final/ 版本记账在场（${versionFiles.join(', ')}）而 review readiness 非 PASS——交付越过审查前置（NODES 第 6 行：PASS = HITL2 前置；修正 = 补审查轮使 readiness 判 PASS，或按处置流程显式记账）`,
    )
  }
  if (requireReview && delivered && !hasReview && !reviewExempt) {
    problems.push('final/ 版本记账在场而 review.md 缺席（非免审形态）——审查前置整缺的交付（修正 = 补 review.md 判 readiness，或按处置流程显式记账）')
  }
  // A2 交付件齐——触发 = reviewPass（审查放行，记账+审计 owed；拍板前 v1 缺席 = 预期态，同门②/④）
  // 或记账在场（豁免型交付的唯一触发——deepseek-api-pricing 形态）。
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
  // 内容哈希绑定校验（M1.1 路径 β）：v3 永不豁免；历史 v2 按 READINESS_BINDING_CONTRACT_DATE 断代为 PRE-CONTRACT。
  const bindingCheck = readinessBindingOfBundle(bundleDir, {
    targetRel: latestVersion !== null ? `final/v${latestVersion}.md` : 'final.md',
    targetVersion: latestVersion,
  })
  if (bindingCheck !== null && !bindingCheck.result.ok) {
    if (bindingCheck.result.reason === 'legacy_unbound') {
      if (!reviewExempt) {
        if (isPreReadinessBindingContract(bundleDir, auditDate)) {
          legacyBindingPreContractDetail = bindingCheck.result.detail
        } else {
          problems.push(bindingCheck.result.detail)
          forbidPreContract = true
        }
      }
    } else {
      // v3 哈希/版本失配或不可读：即使 quick_factual 或历史日期也绝不豁免
      problems.push(bindingCheck.result.detail)
      forbidPreContract = true
    }
  }

  // 回执消费（D28 / 卡 §10 B2）：delivered.json 的 final/audit 哈希必须与盘上一致——交付后被改
  // 或回执损坏 → 红。旧场无 run.md 不查（不补回执、不追溯）；回执缺席不拦（未验收 ≠ 退回）。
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
    const exemptNote = !hasReview && reviewExempt ? '；quick_factual 且协议无 Critic 审查义务，豁免 review.md（reviewExempt）' : ''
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
