// node-gate-reader-gate.ts — 门C：读者版合同（keyless 纯逻辑）。
//
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { contractEpochOf, runSchemaOf, runType } from './schema-scan-core.ts'
import { finalVersionsIn } from '../shared/final-version.ts'
import { READABLE_CONTRACT_DATE, PRE_CONTRACT_NOTE, isPreContract } from '../shared/node-gate-contracts.ts'
import { READER_CHAR_CAP } from '../../../packages/deep-research-pack/src/lib/run/readable-schema.ts'
import { readerGateProblemsOf } from '../../../packages/deep-research-pack/src/host/reader-gate-core.ts'
export { READER_CHAR_CAP }
function highestFinalVersion(bundleDir: string): number | null {
  const versions = finalVersionsIn(join(bundleDir, 'final'))
  return versions.length === 0 ? null : versions[versions.length - 1] ?? null
}
function numericTokens(text: string): Set<string> {
  return new Set((text.match(/\d+(?:[.,]\d+)?/g) ?? []).filter(t => t.length >= 2 && !/^(?:19|20)\d{2}$/.test(t)))
}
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
  const canonicalNumbers = numericTokens(canonicalText)
  const extra = [...numericTokens(text)].filter(n => !canonicalNumbers.has(n))
  const warn = extra.length === 0 ? '' : `；⚠ 读者版含 canonical 未出现的数字：${extra.slice(0, 8).join('、')}（人工核对是否新增）`
  return {
    status: 'PASS',
    detail: `${rel} 与 final/v${version}.md 同版；六节齐；${baseCheck.charCount} 字 / ${baseCheck.lineCount} 行${warn}`,
  }
}
