// node-gate-reader-gate.ts — 门C：读者版合同（keyless 纯逻辑）。
//
// 为什么存在：终稿有两面——canonical（final.md / final/vN，审计与 critic 用）与读者版
// （final/readable-vN，用户读）。读者版不是第二份事实：它与 vN 同版、只压缩 canonical、
// 不带 [来源:]/evidence/ 路径。门C 只判机械可查的事实：同版、六节、长度、来源面；
// 「不新增事实」的语义判断归 Lead 自检 + HITL2 用户 + critic 的 canonical 审查。
//
// 断代：新契约（有 run.md）在 READABLE_CONTRACT_DATE 之后才要求读者版；旧 bundle 无
// run.md 按 epoch 豁免；quick_factual 编制豁免（与 node-gate 其余门同语义）。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { contractEpochOf, runSchemaOf, runType } from './schema-scan-core.ts'
import { finalVersionsIn } from '../shared/final-version.ts'
import { READABLE_CONTRACT_DATE, PRE_CONTRACT_NOTE, isPreContract } from '../shared/node-gate-contracts.ts'
import { READER_CHAR_CAP } from '../../../packages/deep-research-pack/src/lib/run/readable-schema.ts'
import { readerGateProblemsOf } from '../../../packages/deep-research-pack/src/host/reader-gate-core.ts'

export { READER_CHAR_CAP }

/** final/ 下最高 vN；没有 = null（版本判据 = pack `finalVersionOf`，不收 v0）。 */
function highestFinalVersion(bundleDir: string): number | null {
  const versions = finalVersionsIn(join(bundleDir, 'final'))
  return versions.length === 0 ? null : versions[versions.length - 1] ?? null
}

/** 数字 token（≥2 位、排除年份）——只用于 WARN，不用于红。 */
function numericTokens(text: string): Set<string> {
  return new Set((text.match(/\d+(?:[.,]\d+)?/g) ?? []).filter(t => t.length >= 2 && !/^(?:19|20)\d{2}$/.test(t)))
}

/**
 * 门C（读者版合同，可导入；keyless）。
 * @param bundleDir run bundle 目录。
 * @param opts.asOf 断代注入（tests 用；缺省取 run.md contract 或交付日）。
 * @returns `{ status: 'PASS'|'RED'|'N/A'|'PRE-CONTRACT', detail }`
 */
export function readerGate(bundleDir: string, opts: { asOf?: string | null | undefined } = {}) {
  const epoch = contractEpochOf(bundleDir)
  if (epoch === null && runSchemaOf(bundleDir) === null) {
    return { status: 'N/A', detail: '旧契约 bundle（无 run.md）——读者版按 epoch 豁免，页签回退 canonical' }
  }
  if (isPreContract(bundleDir, opts.asOf, READABLE_CONTRACT_DATE)) {
    return { status: 'PRE-CONTRACT', detail: `读者版合同契约日 ${READABLE_CONTRACT_DATE} 之前的交付——如实报告不计红${PRE_CONTRACT_NOTE}` }
  }
  if (runType(bundleDir) === 'quick_factual') {
    return { status: 'N/A', detail: 'quick_factual 编制豁免——final.md 通常已是短答案，读者版可跳过' }
  }
  const version = highestFinalVersion(bundleDir)
  if (version === null) {
    return { status: 'N/A', detail: 'final/vN 不在场——门C 无对象（未到交付段；拍板前 N/A 是预期态）' }
  }
  const readerPath = join(bundleDir, 'final', `readable-v${version}.md`)
  if (!existsSync(readerPath)) {
    return {
      status: 'RED',
      detail: `final/v${version}.md 在场但 final/readable-v${version}.md 缺席——交付须有同版读者版（修正 = 按 reader-final skill 派生并复制为 readable-v${version}.md）`,
    }
  }
  const text = readFileSync(readerPath, 'utf8')
  const canonicalText = readFileSync(join(bundleDir, 'final', `v${version}.md`), 'utf8')
  const briefPath = join(bundleDir, 'final', `brief-v${version}.json`)
  const briefText = existsSync(briefPath) ? readFileSync(briefPath, 'utf8') : null
  const reviewPath = join(bundleDir, 'review.md')
  const reviewText = existsSync(reviewPath) ? readFileSync(reviewPath, 'utf8') : null
  const gate = readerGateProblemsOf({
    bundleDir,
    version,
    readableText: text,
    canonicalText,
    briefText,
    reviewText,
  })
  const { rel, baseCheck } = gate
  const problems: string[] = [...gate.problems]
  if (problems.length > 0) return { status: 'RED', detail: problems.join('；') }
  // 数字子集只 WARN：中文排版/区间写法会产生假红；语义归人工
  const canonicalNumbers = numericTokens(canonicalText)
  const extra = [...numericTokens(text)].filter(n => !canonicalNumbers.has(n))
  const warn = extra.length === 0 ? '' : `；⚠ 读者版含 canonical 未出现的数字：${extra.slice(0, 8).join('、')}（人工核对是否新增）`
  return {
    status: 'PASS',
    detail: `${rel} 与 final/v${version}.md 同版；六节齐；${baseCheck.charCount} 字 / ${baseCheck.lineCount} 行${warn}`,
  }
}
