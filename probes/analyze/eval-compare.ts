#!/usr/bin/env node
// 探针：eval-compare
// 状态：常驻
// 一句话：对比两份行为探针 JSON 摘要（校验三元组，执行优效/非劣效与条件负翻转率判定）
// 何时跑：运行态提示词/技能/护栏前后消融（C1/C2）；需要比较两次探针评测汇总时
// 档位：keyless（纯离线分析，不调模型）
// 判据：不适用（show：只读对比投影；exit 0=IMPROVED/NON_INFERIOR, 1=REGRESSED/INCONCLUSIVE/UNDERPOWERED, 2=输入/三元组拒判）
// 不证明：不运行模型、不生成新采样、不替代人读原始 transcript
// 为什么存在：此前 compareRatesWithNoiseFloor 与 computeConditionalNfr 零 CLI 消费者，消融结论靠手算
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { compareEvalSummaries } from '../../checks/lib/probes/eval-stats.ts'
import { argvValue } from '../../checks/lib/shared/cli-entry.ts'

const baseArg = argvValue('base', '')
const candArg = argvValue('cand', '')
const modeRaw = argvValue('mode', 'superiority')
const marginRaw = argvValue('margin', '0.20')
const maxNfrRaw = argvValue('max-nfr', '0')
const jsonOut = argvValue('json', '')
const allowCrossModel = process.argv.includes('--allow-cross-model')
const allowSameContent = process.argv.includes('--allow-same-content')

if (baseArg === '' || candArg === '') {
  console.error('eval-compare: 用法 = node probes/analyze/eval-compare.ts --base <a.json> --cand <b.json> [--mode superiority|non-inferiority] [--margin 0.20] [--max-nfr 0] [--allow-cross-model] [--allow-same-content] [--json <out.json>]')
  process.exit(2)
}
if (modeRaw !== 'superiority' && modeRaw !== 'non-inferiority') {
  console.error(`eval-compare: --mode 仅支持 superiority 或 non-inferiority，实得 ${modeRaw}`)
  process.exit(2)
}
const margin = Number(marginRaw)
const maxConditionalNfr = Number(maxNfrRaw)
if (!Number.isFinite(margin) || margin <= 0 || margin > 0.5) {
  console.error(`eval-compare: --margin 必须在 (0, 0.5]，实得 ${marginRaw}`)
  process.exit(2)
}
if (!Number.isFinite(maxConditionalNfr) || maxConditionalNfr < 0 || maxConditionalNfr > 1) {
  console.error(`eval-compare: --max-nfr 必须在 [0, 1]，实得 ${maxNfrRaw}`)
  process.exit(2)
}

const basePath = resolve(baseArg)
const candPath = resolve(candArg)
if (!existsSync(basePath) || !existsSync(candPath)) {
  console.error(`eval-compare: 输入文件缺失（base=${basePath} exists=${existsSync(basePath)}; cand=${candPath} exists=${existsSync(candPath)}）`)
  process.exit(2)
}

let baseRaw: unknown
let candRaw: unknown
try {
  baseRaw = JSON.parse(readFileSync(basePath, 'utf8'))
  candRaw = JSON.parse(readFileSync(candPath, 'utf8'))
} catch (err: unknown) {
  console.error(`eval-compare: JSON 解析失败：${err instanceof Error ? err.message : String(err)}`)
  process.exit(2)
}

const result = compareEvalSummaries(baseRaw, candRaw, {
  mode: modeRaw,
  margin,
  maxConditionalNfr,
  allowCrossModel,
  allowSameContent,
})

console.log(`eval-compare [${result.mode}] => ${result.verdict}`)
console.log(`  reason: ${result.reason}`)
if (result.baselineTriplet && result.candidateTriplet) {
  console.log(`  base: ${result.baselineTriplet.model_snapshot_id}@${result.baselineTriplet.pack_git_sha}${result.baselineTriplet.pack_content_sha ? `+${result.baselineTriplet.pack_content_sha}` : ''}/${result.baselineTriplet.eval_set_sha}`)
  console.log(`  cand: ${result.candidateTriplet.model_snapshot_id}@${result.candidateTriplet.pack_git_sha}${result.candidateTriplet.pack_content_sha ? `+${result.candidateTriplet.pack_content_sha}` : ''}/${result.candidateTriplet.eval_set_sha}`)
}
if (result.superiority) {
  const s = result.superiority
  console.log(`  rates: base=${(s.baselineRate * 100).toFixed(1)}% cand=${(s.candidateRate * 100).toFixed(1)}% Δ=${(s.diff * 100).toFixed(1)}% NW95=[${(s.diffCi95.low * 100).toFixed(1)}%, ${(s.diffCi95.high * 100).toFixed(1)}%]`)
}
if (result.nonInferiority) {
  const ni = result.nonInferiority
  console.log(`  non-inferiority: δ=-${(ni.margin * 100).toFixed(0)}% NW90=[${(ni.diffCi90.low * 100).toFixed(1)}%, ${(ni.diffCi90.high * 100).toFixed(1)}%] minN=${ni.minNForPerfectParity}`)
}
if (result.conditionalNfr) {
  console.log(`  nfr: ${result.conditionalNfr.reason}`)
}
for (const warning of result.warnings) console.log(`  WARN: ${warning}`)

if (jsonOut !== '') {
  const outPath = resolve(jsonOut)
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`)
  console.log(`  JSON: ${outPath}`)
}
process.exit(result.exitCode)
