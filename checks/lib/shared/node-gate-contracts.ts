// node-gate-contracts.ts — cross-gate contract dates and report parsers (keyless pure logic).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { contractEpochOf, deliveryDate, runSchemaOf } from '../gates/schema-scan-core.ts'
import {
  decisionsLines,
  parseReadinessDeclaration,
  readinessOfSources,
  terminalVerdictLine,
  verifyReadinessFinalBinding,
  type ReadinessFinalBindingResult,
  type ReadinessReading,
} from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { stripBom } from '../../../packages/deep-research-pack/src/lib/shared/text-fold.ts'
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import {
  isPreReadinessBindingContract,
  READINESS_BINDING_CONTRACT_DATE,
} from '../../../packages/deep-research-pack/src/host/bundle-date.ts'
export const LEADS_CONTRACT_DATE = '2026-10-03'
export const VERSION_CONTRACT_DATE = '2026-10-03'
/** 门① 契约日（2026-10-05 = BUG-006 落地日：快路径自我豁免 HITL1 实证后机械化；此前交付不追溯）。 */
export const HITL_CONTRACT_DATE = '2026-10-05'
export const HEADING_CONTRACT_DATE = '2026-10-06'
export const AUDIT_CONTRACT_DATE = '2026-10-08'
export const READABLE_CONTRACT_DATE = '2026-10-23'
/** 门 F 契约日（2026-11-18 = BUG-250…266 findings gap/lens 判据接消费者，commit b0021fe0；
 *  此前交付的 bundle 按旧形态写，不追溯）。 */
export const FINDINGS_CONTRACT_DATE = '2026-11-18'
export const TOPICS_CONTRACT_DATE = '2026-11-18'
/** 门 P 契约日（2026-11-18 = plan 门首落地（BUG-260…279）并当日晚加固（BUG-280…319）；
 *  此前交付的 plan 形态不追溯）。 */
export const PLAN_CONTRACT_DATE = '2026-11-18'
export { isPreReadinessBindingContract, READINESS_BINDING_CONTRACT_DATE }
export function isPreContract(bundleDir: string, asOf: string | null | undefined, contractDate: string): boolean {
  const schema = runSchemaOf(bundleDir)
  if (schema !== null) return false
  const epoch = contractEpochOf(bundleDir)
  const date = asOf ?? (epoch === null ? deliveryDate(bundleDir) : epoch === '' ? '9999-12-31' : epoch)
  return date !== null && date < contractDate
}
export const PRE_CONTRACT_NOTE = '（契约前交付——如实报告不计红，run bundle 是交付记录不改历史）'
export function readinessOf(reviewText: string): { pass: boolean, conditional: boolean } {
  // 判据单一正本（BUG-040）：**哪一行是终局**由 pack 的 `terminalVerdictLine` 说了算
  // （轮次仲裁修在它那里，见 BUG-036/notes 2026-10-18）；本函数只保留门独有的**附条件**语义。
  const terminal = terminalVerdictLine(reviewText)
  if (terminal === null || terminal.value !== 'PASS') return { pass: false, conditional: false }
  return { pass: true, conditional: /附条件|条件\s*[=＝：:]/.test(terminal.line) }
}
export function readinessOfBundle(bundleDir: string): ReadinessReading {
  const reviewPath = join(bundleDir, 'review.md')
  const reviewText = existsSync(reviewPath) ? readFileSync(reviewPath, 'utf8') : ''
  const declPath = join(bundleDir, 'review', 'readiness.json')
  const declarationText = existsSync(declPath) ? readFileSync(declPath, 'utf8') : null
  return readinessOfSources({ reviewText, declarationText, hasReviewDir: existsSync(join(bundleDir, 'review')) })
}
export function readinessBindingOfBundle(
  bundleDir: string,
  options: { readonly targetRel?: string; readonly targetVersion?: number | null } = {},
): { readonly declarationVersion: 2 | 3; readonly result: ReadinessFinalBindingResult } | null {
  const declPath = join(bundleDir, 'review', 'readiness.json')
  if (!existsSync(declPath)) return null
  let declarationText: string
  try {
    declarationText = readFileSync(declPath, 'utf8')
  } catch {
    return null
  }
  const parsed = parseReadinessDeclaration(declarationText)
  if (!parsed.ok) return null
  const targetRel = options.targetRel ?? 'final.md'
  const targetPath = join(bundleDir, targetRel)
  let actualSha256: string | null = null
  if (existsSync(targetPath)) {
    try {
      actualSha256 = createHash('sha256').update(readFileSync(targetPath)).digest('hex')
    } catch {
      actualSha256 = null
    }
  }
  return {
    declarationVersion: parsed.value.version,
    result: verifyReadinessFinalBinding({
      declaration: parsed.value,
      actualFinalSha256: actualSha256,
      targetLabel: targetRel,
      ...(options.targetVersion === undefined ? {} : { targetVersion: options.targetVersion }),
    }),
  }
}
export type AuditCriticalCount =
  | { valid: true, count: number }
  | { valid: false, reason: string }
export function auditCriticalCount(text: string, expectedBundleName: string): AuditCriticalCount {
  // BUG-912：报告结构只认真实 markdown 结构——整份围栏代码示例不是结构化报告。
  const lines = maskMarkdownLines(stripBom(text))
  const titleIndexes = lines.flatMap((line, index) => /^#\s*Evidence Audit\b/i.test(line) ? [index] : [])
  const overviewIndexes = lines.flatMap((line, index) => /^##\s*概要\s*$/u.test(line) ? [index] : [])
  const summaryRows = lines.flatMap((line, index) => /^\s*\|\s*发现\s*\|/u.test(line) ? [{ line, index }] : [])
  const criticalHeadings = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => /^##\s+CRITICAL(?:\s|[（(]|$)/iu.test(line))
  const structured = titleIndexes.length > 0 || overviewIndexes.length > 0 || summaryRows.length > 0 || criticalHeadings.length > 0
  if (structured) {
    if (titleIndexes.length !== 1 || overviewIndexes.length !== 1) {
      return { valid: false, reason: 'audit.md 必须恰有一个 Evidence Audit 标题和概要章节' }
    }
    const title = /^#\s*Evidence Audit\s*[—-]\s*([a-z0-9][a-z0-9._-]*)\s*(?:（[^）]*）)?\s*$/iu.exec(lines[titleIndexes[0] ?? -1] ?? '')
    if (title?.[1] !== expectedBundleName) {
      return { valid: false, reason: `audit.md 报告 bundle 标识与目录不符（标题 ${title?.[1] ?? '缺失'}；目录 ${expectedBundleName}）` }
    }
    if (summaryRows.length !== 1) return { valid: false, reason: 'audit.md 概要必须恰有一条“发现”计数行' }
    const overviewStart = overviewIndexes[0] ?? -1
    const overviewEnd = lines.findIndex((line, index) => index > overviewStart && /^#{1,6}\s/.test(line))
    const summary = summaryRows[0] ?? { line: '', index: -1 }
    if (summary.index <= overviewStart || (overviewEnd !== -1 && summary.index >= overviewEnd)) {
      return { valid: false, reason: 'audit.md “发现”计数行必须位于概要章节内' }
    }
    if (!lines.slice(overviewStart + 1, summary.index).some(line => /^\s*\|\s*检查\s*\|\s*结果\s*\|\s*$/u.test(line))) {
      return { valid: false, reason: 'audit.md 概要缺少“检查 / 结果”表头' }
    }
    const match = /^\s*\|\s*发现\s*\|\s*CRITICAL\s*(?:=|＝|:|：)?\s*(\d+)\s*·\s*MAJOR\s*(?:=|＝|:|：)?\s*\d+\s*·\s*INFO\s*(?:=|＝|:|：)?\s*\d+\s*\|\s*$/iu.exec(summary.line)
    if (match === null) return { valid: false, reason: 'audit.md “发现”计数行格式错误或缺少 CRITICAL / MAJOR / INFO 显式计数' }
    if (criticalHeadings.length !== 1) return { valid: false, reason: 'audit.md 必须恰有一个 CRITICAL 章节' }
    const section = criticalHeadings[0] ?? { line: '', index: -1 }
    if (section.index <= summary.index) return { valid: false, reason: 'audit.md CRITICAL 章节必须位于概要计数之后' }
    const body: string[] = []
    for (let i = section.index + 1; i < lines.length; i++) {
      const current = lines[i] ?? ''
      if (/^#{1,6}\s/.test(current)) break
      if (current.trim() !== '') body.push(current.trim())
    }
    const count = Number(match[1])
    if (!Number.isSafeInteger(count)) return { valid: false, reason: 'audit.md CRITICAL 计数超出安全整数范围' }
    if (count === 0 && (body.length !== 1 || !/^(?:（无）|\(无\))$/u.test(body[0] ?? ''))) {
      return { valid: false, reason: 'audit.md CRITICAL 计数为 0 时，章节必须仅含“（无）”' }
    }
    if (count > 0) {
      const entries = body.filter(line => /^-\s+/.test(line)).length
      if (body.length !== count || entries !== count) {
        return { valid: false, reason: `audit.md CRITICAL 计数为 ${count}，但 CRITICAL 章节有 ${entries} 个完整条目` }
      }
    }
    return { valid: true, count }
  }
  return { valid: false, reason: 'audit.md 不是可识别的结构化 Evidence Audit 报告' }
}
export { decisionsLines }
