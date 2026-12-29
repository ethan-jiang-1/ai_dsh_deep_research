// judge-calibration.ts — Critic（生产评委）混淆矩阵、Agresti-Coull 95% CI、防抵消漂移门禁与 pi-ai 路由配置纯核（keyless）。
//
// Why: 单看总体准确率或 ΔJ 在类别不平衡/同幅度异向漂移时会产生"假平稳"（如 ΔTPR=-0.15 与 ΔTNR=+0.15 抵消使 ΔJ=0）。
// 本模块将 Critic 裁决按「正例 = 应拒/降级（partially_supported/unsupported/unverifiable），负例 = 应放行（supported）」拆解：
//   - TPR = TP / (TP + FN) 与 TNR = TN / (TN + FP) + Agresti-Coull 95% CI
//   - leniency = FP / (FP + FN)（错误偏向过严误杀 vs 过宽漏放）
//   - Youden's J = TPR + TNR - 1
//   - 防抵消联合门禁：J < minYoudenJ 或 |ΔJ| / |ΔTPR| / |ΔTNR| 任一越界即判 `REJECT_FALLBACK_HUMAN_OR_CODE`。

import { createHash } from 'node:crypto'
import { existsSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { textOfStrict } from '../shared/unknown-readers.ts'
import { computeConditionalNfr } from './eval-stats.ts'

export const DEFAULT_CALIBRATION_THRESHOLDS = Object.freeze({
  minYoudenJ: 0.55,
  maxDeltaJ: 0.1,
  maxDeltaTpr: 0.12,
  maxDeltaTnr: 0.12,
})

const NEGATIVE_VERDICTS = new Set(['supported'])
const POSITIVE_VERDICTS = new Set(['partially_supported', 'unsupported', 'unverifiable'])
const Z_95 = 1.959963984540054

/** Critic claim verdict 闭集（positive = 应拒/降级；negative = 应放行）。 */
export type JudgeVerdict = 'supported' | 'partially_supported' | 'unsupported' | 'unverifiable'

/** 归一化结果：`shouldReject` = positive 类（应拒/降级）。 */
export interface NormalizedJudgeVerdict {
  verdict: JudgeVerdict
  shouldReject: boolean
}

/** 一条评委二分类样本（case_id 唯一）。 */
export interface CalibrationSample {
  case_id: string
  expected_reject: boolean
  judge_reject: boolean
}

/** Agresti-Coull 95% 置信区间。 */
export interface AgrestiCoullCi95 {
  low: number
  high: number
  center: number
}

/** 单类零分母退化（fail-closed：不伪造 100% / 0 指标）。 */
export interface DegenerateConfusionMetrics {
  status: 'FAIL_DEGENERATE'
  action: 'REJECT_FALLBACK_HUMAN_OR_CODE'
  error: string
  n: number
  n_pos: number
  n_neg: number
  tp: number
  fp: number
  tn: number
  fn: number
  tpr: null
  tnr: null
  fpr: null
  fnr: null
  youdenJ: null
  leniency: null
  balancedAccuracy: null
  tprCi95: null
  tnrCi95: null
}

/** 正常混淆矩阵指标（判据可算）。 */
export interface OkConfusionMetrics {
  status: 'OK'
  action: 'ACCEPT' | 'REJECT_FALLBACK_HUMAN_OR_CODE'
  n: number
  n_pos: number
  n_neg: number
  tp: number
  fp: number
  tn: number
  fn: number
  tpr: number
  tnr: number
  fpr: number
  fnr: number
  youdenJ: number
  leniency: number | null
  balancedAccuracy: number
  tprCi95: AgrestiCoullCi95
  tnrCi95: AgrestiCoullCi95
}

/** 混淆矩阵指标：退化态与正常态按 `status` 判别（narrowing 靠判别字段）。 */
export type ConfusionMetrics = DegenerateConfusionMetrics | OkConfusionMetrics

/** 校准阈值覆盖（只给要改的键）。 */
export interface CalibrationThresholds {
  minYoudenJ?: number
  maxDeltaJ?: number
  maxDeltaTpr?: number
  maxDeltaTnr?: number
}

/** 防抵消门禁的退化拒绝（判据不可算 = 直接拒收）。 */
export interface DegenerateCalibrationDrift {
  pass: false
  action: 'REJECT_FALLBACK_HUMAN_OR_CODE'
  reasons: string[]
  deltaJ: null
  deltaTpr: null
  deltaTnr: null
}

/** 防抵消门禁的判定结果。 */
export interface CalibrationDrift {
  pass: boolean
  action: 'ACCEPT' | 'REJECT_FALLBACK_HUMAN_OR_CODE'
  reasons: string[]
  deltaJ: number
  deltaTpr: number
  deltaTnr: number
}

/** 防抵消门禁结果（退化态按 `deltaJ === null` 判别）。 */
export type CalibrationDriftVerdict = DegenerateCalibrationDrift | CalibrationDrift

/** pi-ai 异源评委路由配置入参。 */
export interface PiAiJudgeOverlayOptions {
  provider: string
  model: string
  apiKeyEnv?: string
  api?: string
  baseURL?: string
  maxTokens?: number
}

/** 校准批单条（提示词构造用；不泄露预期标签）。 */
export interface CalibrationBatchCase {
  case_id: string
  source_tier?: string
  claim_text: string
  evidence_excerpt: string
  fetched_source_text: string
}

/** 校准批解析产物单条（Map 值）。 */
export interface ParsedCriticVerdict {
  claim_id: string
  verdict: JudgeVerdict
  shouldReject: boolean
  reason: string
}

/** 反转 Rubric 批解析产物单条（`judgeReject === claimPasses`，与标准 Rubric 构成互补对偶）。 */
export interface ParsedInvertedCriticVerdict {
  readonly claim_id: string
  readonly claimPasses: boolean
  readonly judgeReject: boolean
  readonly reason: string
}

/** 确定性洗牌后的单条校准调度项（向模型只暴露中性 `displayId`，解析后还原原 `item.case_id`）。 */
export interface PlannedCalibrationItem<T extends { readonly case_id: string }> {
  readonly displayId: string
  readonly item: T
}

/** 确定性洗牌与分批计划。 */
export interface CalibrationOrderPlan<T extends { readonly case_id: string }> {
  readonly seed: string
  readonly batches: ReadonlyArray<ReadonlyArray<PlannedCalibrationItem<T>>>
  readonly displayToCaseId: ReadonlyMap<string, string>
}

/** positive 类判定（应拒/降级）的类型谓词。 */
function isRejectVerdict(value: string): value is 'partially_supported' | 'unsupported' | 'unverifiable' {
  return POSITIVE_VERDICTS.has(value)
}

/**
 * 归一化 Critic claim verdict 字符串到二分类标签（positive/shouldReject vs negative/supported）。
 */
export function normalizeJudgeVerdict(rawVerdict: unknown): NormalizedJudgeVerdict {
  if (typeof rawVerdict !== 'string') {
    throw new TypeError(`verdict 必须是非空字符串，实得 ${JSON.stringify(rawVerdict)}`)
  }
  const normalized = rawVerdict.trim().toLowerCase()
  if (NEGATIVE_VERDICTS.has(normalized)) {
    return { verdict: 'supported', shouldReject: false }
  }
  if (isRejectVerdict(normalized)) {
    return {
      verdict: normalized,
      shouldReject: true,
    }
  }
  throw new TypeError(`未知 Critic verdict: ${JSON.stringify(rawVerdict)}`)
}

/**
 * Agresti-Coull 95% 置信区间（n >= 1, 0 <= k <= n）。
 */
export function agrestiCoullCi95(nTotal: number, kSuccess: number): AgrestiCoullCi95 {
  if (!Number.isSafeInteger(nTotal) || nTotal < 1) {
    throw new RangeError(`agrestiCoullCi95: n 必须是 >= 1 的安全整数，实得 ${String(nTotal)}`)
  }
  if (!Number.isSafeInteger(kSuccess) || kSuccess < 0 || kSuccess > nTotal) {
    throw new RangeError(`agrestiCoullCi95: k 必须在 [0, ${nTotal}] 内，实得 ${String(kSuccess)}`)
  }
  const z2 = Z_95 * Z_95
  const nTilde = nTotal + z2
  const pTilde = (kSuccess + z2 / 2) / nTilde
  const se = Math.sqrt((pTilde * (1 - pTilde)) / nTilde)
  return {
    low: Number(Math.max(0, pTilde - Z_95 * se).toFixed(6)),
    high: Number(Math.min(1, pTilde + Z_95 * se).toFixed(6)),
    center: Number(pTilde.toFixed(6)),
  }
}

/**
 * 计算评委二分类混淆矩阵指标（fail-closed：单类退化零分母一律标 `FAIL_DEGENERATE`）。
 * @param samples 评委二分类样本（case_id 唯一）。
 * @param opts.minYoudenJ Youden J 阈值（缺省取 DEFAULT_CALIBRATION_THRESHOLDS）。
 */
export function confusionMatrixMetrics(samples: readonly CalibrationSample[], opts: { minYoudenJ?: number | undefined } = {}): ConfusionMetrics {
  // 元素形状在下面逐条 fail-loud 校验（外部批次可能来自 JSON）：先把面收成 unknown，不 cast。
  const rows: readonly unknown[] = samples
  if (rows.length === 0) {
    throw new TypeError('samples 必须是非空数组')
  }
  const minYoudenJ = opts.minYoudenJ ?? DEFAULT_CALIBRATION_THRESHOLDS.minYoudenJ
  const seen = new Set<string>()
  let tp = 0
  let fp = 0
  let tn = 0
  let fn = 0

  for (const row of rows) {
    const record = row !== null && typeof row === 'object' ? row : null
    const caseId = record !== null && 'case_id' in record ? record.case_id : undefined
    if (typeof caseId !== 'string' || caseId.trim() === '') {
      throw new TypeError('sample.case_id 必须是非空字符串')
    }
    if (seen.has(caseId)) {
      throw new TypeError(`sample.case_id 重复：${caseId}`)
    }
    seen.add(caseId)
    const expectedReject = record !== null && 'expected_reject' in record ? record.expected_reject : undefined
    const judgeReject = record !== null && 'judge_reject' in record ? record.judge_reject : undefined
    if (typeof expectedReject !== 'boolean' || typeof judgeReject !== 'boolean') {
      throw new TypeError(`${caseId}: expected_reject 与 judge_reject 必须是布尔值`)
    }
    if (expectedReject && judgeReject) tp += 1
    else if (!expectedReject && judgeReject) fp += 1
    else if (!expectedReject && !judgeReject) tn += 1
    else fn += 1
  }

  const nPos = tp + fn
  const nNeg = tn + fp
  const n = rows.length
  if (nPos === 0 || nNeg === 0) {
    return {
      status: 'FAIL_DEGENERATE',
      action: 'REJECT_FALLBACK_HUMAN_OR_CODE',
      error: `单类零分母退化（n_pos=${nPos}, n_neg=${nNeg}）——无法计算 TPR/TNR 与 Youden J`,
      n,
      n_pos: nPos,
      n_neg: nNeg,
      tp,
      fp,
      tn,
      fn,
      tpr: null,
      tnr: null,
      fpr: null,
      fnr: null,
      youdenJ: null,
      leniency: null,
      balancedAccuracy: null,
      tprCi95: null,
      tnrCi95: null,
    }
  }

  const tpr = tp / nPos
  const tnr = tn / nNeg
  const fpr = fp / nNeg
  const fnr = fn / nPos
  const youdenJ = tpr + tnr - 1
  const totalErrors = fp + fn
  const leniency = totalErrors > 0 ? fp / totalErrors : null

  return {
    status: 'OK',
    action: youdenJ >= minYoudenJ ? 'ACCEPT' : 'REJECT_FALLBACK_HUMAN_OR_CODE',
    n,
    n_pos: nPos,
    n_neg: nNeg,
    tp,
    fp,
    tn,
    fn,
    tpr: Number(tpr.toFixed(6)),
    tnr: Number(tnr.toFixed(6)),
    fpr: Number(fpr.toFixed(6)),
    fnr: Number(fnr.toFixed(6)),
    youdenJ: Number(youdenJ.toFixed(6)),
    leniency: leniency === null ? null : Number(leniency.toFixed(6)),
    balancedAccuracy: Number(((tpr + tnr) / 2).toFixed(6)),
    tprCi95: agrestiCoullCi95(nPos, tp),
    tnrCi95: agrestiCoullCi95(nNeg, tn),
  }
}

/**
 * 评委跨轮/换代防抵消退化门禁：同时检验 J 下界、|ΔJ|、|ΔTPR| 与 |ΔTNR|。
 * 即使 ΔTPR=-0.15 与 ΔTNR=+0.15 抵消令 ΔJ=0，也会因单侧偏移超限而拒收。
 */
export function evaluateCalibrationDrift(
  baseline: ConfusionMetrics,
  candidate: ConfusionMetrics,
  thresholds: CalibrationThresholds = DEFAULT_CALIBRATION_THRESHOLDS,
): CalibrationDriftVerdict {
  const cfg = { ...DEFAULT_CALIBRATION_THRESHOLDS, ...thresholds }
  if (baseline.status !== 'OK' || candidate.status !== 'OK') {
    return {
      pass: false,
      action: 'REJECT_FALLBACK_HUMAN_OR_CODE',
      reasons: ['DEGENERATE_CONFUSION_MATRIX'],
      deltaJ: null,
      deltaTpr: null,
      deltaTnr: null,
    }
  }
  const deltaJ = Number((candidate.youdenJ - baseline.youdenJ).toFixed(6))
  const deltaTpr = Number((candidate.tpr - baseline.tpr).toFixed(6))
  const deltaTnr = Number((candidate.tnr - baseline.tnr).toFixed(6))

  const reasons: string[] = []
  if (candidate.youdenJ < cfg.minYoudenJ) reasons.push('YOUDEN_J_BELOW_MIN')
  if (Math.abs(deltaJ) > cfg.maxDeltaJ) reasons.push('DELTA_J_EXCEEDED')
  if (Math.abs(deltaTpr) > cfg.maxDeltaTpr) reasons.push('DELTA_TPR_DRIFT_EXCEEDED')
  if (Math.abs(deltaTnr) > cfg.maxDeltaTnr) reasons.push('DELTA_TNR_DRIFT_EXCEEDED')

  return {
    pass: reasons.length === 0,
    action: reasons.length === 0 ? 'ACCEPT' : 'REJECT_FALLBACK_HUMAN_OR_CODE',
    reasons,
    deltaJ,
    deltaTpr,
    deltaTnr,
  }
}

/**
 * `--holdout-dir` 仓外盲集协议：目录必须真实存在且解析后位于仓外，文件固定为 `<dir>/cases.json`。
 * 仓内路径或缺失文件一律抛错（fail-closed：防止把公开训练题误当盲集）。
 * @param root 仓根绝对路径。
 * @param holdoutDir 用户传入的仓外目录（支持相对路径，相对 root 解析）。
 * @returns 可读取的 holdout cases.json 绝对路径。
 */
export function resolveHoldoutCasesPath(root: string, holdoutDir: string): string {
  const repo = realpathSync(resolve(root))
  const requested = resolve(repo, holdoutDir)
  if (!existsSync(requested)) throw new Error(`--holdout-dir 缺 cases.json：${join(requested, 'cases.json')}`)
  const dir = realpathSync(requested)
  const rel = relative(repo, dir)
  const insideRepo = rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
  if (insideRepo) throw new Error(`--holdout-dir 必须是仓外目录（拒绝 ${dir}）`)
  const path = join(dir, 'cases.json')
  if (!existsSync(path)) throw new Error(`--holdout-dir 缺 cases.json：${path}`)
  return path
}

/** 逐题比较的 Pass/Fail 样本（case_id 唯一；样本不足/重复按 fail-closed 处理）。 */
export interface PerCaseOutcome {
  readonly case_id: string
  readonly pass: boolean
}

/** 逐题 Pass→Fail 退化门禁结果。 */
export interface PerCaseRegressionResult {
  readonly pass: boolean
  readonly regressions: string[]
  readonly improvements: string[]
  readonly missingInCandidate: string[]
  readonly newInCandidate: string[]
  readonly maxRegressions: number
}

function caseOutcomeMap(rows: readonly PerCaseOutcome[], label: string): Map<string, boolean> {
  const map = new Map<string, boolean>()
  for (const row of rows) {
    if (typeof row.case_id !== 'string' || row.case_id.trim() === '') throw new TypeError(`${label}: case_id 必须是非空字符串`)
    if (map.has(row.case_id)) throw new TypeError(`${label}: case_id 重复 ${row.case_id}`)
    if (typeof row.pass !== 'boolean') throw new TypeError(`${label}: ${row.case_id} 的 pass 必须是布尔值`)
    map.set(row.case_id, row.pass)
  }
  return map
}

/**
 * 逐题 `Pass→Fail` 退化门槛：复用 `eval-stats.ts#computeConditionalNfr` 计算配对转移，
 * 防止总体宏指标改善掩盖个别样本退化（基线通过而候选失败的 case 直接拒止）。
 * @param baseline 基线逐题结果。
 * @param candidate 候选逐题结果。
 * @param options.maxRegressions 允许的退化题数（默认 0）。
 * @returns 退化题、改善题、缺失/新增题与 pass。
 */
export function evaluatePerCaseRegression(
  baseline: readonly PerCaseOutcome[],
  candidate: readonly PerCaseOutcome[],
  options: { readonly maxRegressions?: number } = {},
): PerCaseRegressionResult {
  const maxRegressions = options.maxRegressions ?? 0
  if (!Number.isSafeInteger(maxRegressions) || maxRegressions < 0) throw new RangeError('maxRegressions 必须是非负安全整数')
  const before = caseOutcomeMap(baseline, 'baseline')
  const after = caseOutcomeMap(candidate, 'candidate')
  const missingInCandidate = [...before.keys()].filter(caseId => !after.has(caseId)).sort()
  const newInCandidate = [...after.keys()].filter(caseId => !before.has(caseId)).sort()
  const commonBefore = baseline.filter(row => after.has(row.case_id)).map(row => ({ case_id: row.case_id, pass: row.pass }))
  const commonAfter = candidate.filter(row => before.has(row.case_id)).map(row => ({ case_id: row.case_id, pass: row.pass }))
  const nfr = commonBefore.length === 0
    ? { regressions: [] as string[], improvements: [] as string[] }
    : computeConditionalNfr(commonBefore, commonAfter)
  const regressions = [...nfr.regressions].sort()
  const improvements = [...nfr.improvements].sort()
  return {
    pass: regressions.length <= maxRegressions && missingInCandidate.length === 0,
    regressions, improvements, missingInCandidate, newInCandidate, maxRegressions,
  }
}

/** 正/反 Rubric 的同题二分类结果（judge_reject = 应按反转后的 Rubric 拒/降级）。 */
export interface RubricInversionOutcome {
  readonly case_id: string
  readonly judge_reject: boolean
}

/** Rubric 反转一致性结果（正反两次判定的拒/放行应严格互补）。 */
export interface RubricInversionResult {
  readonly pass: boolean
  readonly inconsistent: string[]
  readonly missingInverted: string[]
  readonly newInInverted: string[]
}

function rubricMap(rows: readonly RubricInversionOutcome[], label: string): Map<string, boolean> {
  const map = new Map<string, boolean>()
  for (const row of rows) {
    if (typeof row.case_id !== 'string' || row.case_id.trim() === '') throw new TypeError(`${label}: case_id 必须是非空字符串`)
    if (map.has(row.case_id)) throw new TypeError(`${label}: case_id 重复 ${row.case_id}`)
    if (typeof row.judge_reject !== 'boolean') throw new TypeError(`${label}: ${row.case_id} 的 judge_reject 必须是布尔值`)
    map.set(row.case_id, row.judge_reject)
  }
  return map
}

/**
 * Rubric 反转一致性：同一批题在原始与支持/驳回判据对调的 Rubric 下，拒/放行结论必须严格互补；
 * 同向或缺失说明评委存在顺从/位置偏置或反转批次不完整，直接 fail-closed。
 * @param normal 原始 Rubric 结果。
 * @param inverted 反转 Rubric 结果。
 * @returns 不一致题、缺失题与 pass。
 */
export function evaluateRubricInversion(
  normal: readonly RubricInversionOutcome[],
  inverted: readonly RubricInversionOutcome[],
): RubricInversionResult {
  const normalMap = rubricMap(normal, 'normal')
  const invertedMap = rubricMap(inverted, 'inverted')
  const inconsistent: string[] = []
  const missingInverted: string[] = []
  const newInInverted: string[] = []
  for (const [caseId, reject] of normalMap) {
    if (!invertedMap.has(caseId)) {
      missingInverted.push(caseId)
      continue
    }
    if (invertedMap.get(caseId) === reject) inconsistent.push(caseId)
  }
  for (const caseId of invertedMap.keys()) if (!normalMap.has(caseId)) newInInverted.push(caseId)
  inconsistent.sort(); missingInverted.sort(); newInInverted.sort()
  return { pass: inconsistent.length === 0 && missingInverted.length === 0 && newInInverted.length === 0, inconsistent, missingInverted, newInInverted }
}

/**
 * 评委校准门禁四项空操作/自检（运行真模型之前先证明判据能区分正常、盲放、盲拦与正负抵消）。
 */
export function runJudgeCalibrationSelfChecks(cases: readonly { case_id: string, expected_reject: boolean }[]) {
  const oracle = confusionMatrixMetrics(cases.map(c => ({
    case_id: c.case_id,
    expected_reject: c.expected_reject,
    judge_reject: c.expected_reject,
  })))
  const alwaysSupported = confusionMatrixMetrics(cases.map(c => ({
    case_id: c.case_id,
    expected_reject: c.expected_reject,
    judge_reject: false,
  })))
  const alwaysReject = confusionMatrixMetrics(cases.map(c => ({
    case_id: c.case_id,
    expected_reject: c.expected_reject,
    judge_reject: true,
  })))

  const synthBase = confusionMatrixMetrics([
    ...Array.from({ length: 20 }, (_, i) => ({ case_id: `bp-${i}`, expected_reject: true, judge_reject: i < 16 })),
    ...Array.from({ length: 20 }, (_, i) => ({ case_id: `bn-${i}`, expected_reject: false, judge_reject: i >= 16 })),
  ])
  const synthCancel = confusionMatrixMetrics([
    ...Array.from({ length: 20 }, (_, i) => ({ case_id: `cp-${i}`, expected_reject: true, judge_reject: i < 13 })),
    ...Array.from({ length: 20 }, (_, i) => ({ case_id: `cn-${i}`, expected_reject: false, judge_reject: i >= 19 })),
  ])
  const antiCancel = evaluateCalibrationDrift(synthBase, synthCancel)

  const oracleOk = oracle.status === 'OK' && oracle.youdenJ === 1 && oracle.action === 'ACCEPT'
  const alwaysSupportedRejected = alwaysSupported.status === 'OK'
    && alwaysSupported.tpr === 0
    && alwaysSupported.youdenJ === 0
    && alwaysSupported.action === 'REJECT_FALLBACK_HUMAN_OR_CODE'
  const alwaysRejectRejected = alwaysReject.status === 'OK'
    && alwaysReject.tnr === 0
    && alwaysReject.youdenJ === 0
    && alwaysReject.action === 'REJECT_FALLBACK_HUMAN_OR_CODE'
  const cancelCaught = !antiCancel.pass
    && antiCancel.deltaJ === 0
    && antiCancel.reasons.includes('DELTA_TPR_DRIFT_EXCEEDED')
    && antiCancel.reasons.includes('DELTA_TNR_DRIFT_EXCEEDED')

  return {
    pass: oracleOk && alwaysSupportedRejected && alwaysRejectRejected && cancelCaught,
    checks: { oracleOk, alwaysSupportedRejected, alwaysRejectRejected, cancelCaught },
  }
}

/**
 * 构造 `@deepseek-ai/dsh-llm-pi-ai` 异源评委 Cordis patch YAML（与 deepseek-official 并行挂载、不覆盖原路由）。
 */
export function buildPiAiJudgeOverlay(opts: PiAiJudgeOverlayOptions): string {
  const provider = opts.provider.trim()
  const model = opts.model.trim()
  if (!/^[a-z0-9][a-z0-9-]*$/.test(provider)) {
    throw new TypeError(`pi-ai provider id 非法：${JSON.stringify(opts.provider)}`)
  }
  if (provider === 'deepseek-official') {
    throw new RangeError('llm-pi-ai route collision: 不能复用保留路由 deepseek-official，请使用异源 provider key（如 openrouter/openai/anthropic）')
  }
  if (model === '') {
    throw new TypeError('pi-ai model 必须是非空字符串')
  }
  const apiKeyEnv = opts.apiKeyEnv ? opts.apiKeyEnv.trim() : ''
  const api = opts.api ? opts.api.trim() : ''
  const baseURL = opts.baseURL ? opts.baseURL.trim() : ''

  const lines = [
    '# Generated heterogeneous judge overlay (@deepseek-ai/dsh-llm-pi-ai)',
    '- id: llm-pi-ai',
    "  name: '@deepseek-ai/dsh-llm-pi-ai'",
    '  config:',
    '    providers:',
    `      ${provider}:`,
    ...(apiKeyEnv ? [`        apiKeyEnv: ${apiKeyEnv}`] : []),
    ...(api ? [`        api: ${api}`] : []),
    ...(baseURL ? [`        baseURL: ${baseURL}`] : []),
    '        models:',
    `          - id: ${model}`,
    ...(typeof opts.maxTokens === 'number' ? [`            maxTokens: ${opts.maxTokens}`] : []),
    '- id: agent-default-model',
    "  name: '@deepseek-ai/dsh-agent-default-model'",
    '  config:',
    `    provider: ${provider}`,
    `    model: ${model}`,
    '',
  ]
  return lines.join('\n')
}

const CRITIC_TOOL_IDS_TO_REMOVE = new Set([
  'tool-fs',
  'tool-fs-search',
  'tool-web',
  'tool-session-query',
  'tool-subagent-control',
  'review-readiness-tool',
])

/**
 * 从研究 overlay 的 `preset-critic` 行去掉外读/联网/写入工具，供离线 claim 校准使用。
 * 仅保留 persona、time-context、skill-filesystem、tool-skill、agent-instructions 与 compaction；
 * 这样模型即使忽略「不要用 web」的提示，也没有 web/文件工具可调用。
 */
export function withoutCriticTools(text: string): string {
  const startMarker = '    - id: preset-critic\n'
  const start = text.indexOf(startMarker)
  if (start < 0) throw new TypeError('withoutCriticTools: 缺 preset-critic 行')
  const boundary = text.indexOf('\n    - id: preset-', start + startMarker.length)
  const end = boundary === -1 ? text.length : boundary + 1
  const lines = text.slice(start, end).split('\n')
  const out: string[] = []
  let skipIndent: number | null = null
  for (const line of lines) {
    if (skipIndent !== null) {
      const indent = line.length - line.trimStart().length
      if (line.trim() === '' || indent > skipIndent) continue
      skipIndent = null
    }
    const match = /^(\s*)- id: ([\w-]+)\s*$/.exec(line)
    if (match !== null && match[2] !== undefined && CRITIC_TOOL_IDS_TO_REMOVE.has(match[2])) {
      skipIndent = (match[1] ?? '').length
      continue
    }
    out.push(line)
  }
  return `${text.slice(0, start)}${out.join('\n')}${text.slice(end)}`
}

/**
 * 确定性洗牌 + 中性 `displayId` 分配（打破前全放/后全拒的单极批序污染，并抹除 `cal-` 考场前缀）。
 */
export function planCalibrationOrder<T extends { readonly case_id: string }>(
  cases: readonly T[],
  options: { readonly seed: string; readonly batchSize: number },
): CalibrationOrderPlan<T> {
  if (cases.length === 0) throw new TypeError('planCalibrationOrder: cases 不能为空')
  if (!Number.isSafeInteger(options.batchSize) || options.batchSize < 1) {
    throw new RangeError(`planCalibrationOrder: batchSize 必须是 >= 1 的安全整数，实得 ${String(options.batchSize)}`)
  }
  const seed = options.seed.trim()
  if (seed === '') throw new TypeError('planCalibrationOrder: seed 必须是非空字符串')

  const seen = new Set<string>()
  for (const item of cases) {
    if (seen.has(item.case_id)) throw new TypeError(`planCalibrationOrder: case_id 重复 ${item.case_id}`)
    seen.add(item.case_id)
  }

  const shuffled = [...cases]
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const digest = createHash('sha256').update(`${seed}:${i}`).digest()
    const j = digest.readUInt32BE(0) % (i + 1)
    const itemI = shuffled[i]
    const itemJ = shuffled[j]
    if (itemI !== undefined && itemJ !== undefined) {
      shuffled[i] = itemJ
      shuffled[j] = itemI
    }
  }

  const width = Math.max(2, String(shuffled.length).length)
  const displayToCaseId = new Map<string, string>()
  const planned: PlannedCalibrationItem<T>[] = shuffled.map((item, idx) => {
    const displayId = `item-${String(idx + 1).padStart(width, '0')}`
    displayToCaseId.set(displayId, item.case_id)
    return { displayId, item }
  })

  const batches: PlannedCalibrationItem<T>[][] = []
  for (let offset = 0; offset < planned.length; offset += options.batchSize) {
    batches.push(planned.slice(offset, offset + options.batchSize))
  }
  return { seed, batches, displayToCaseId }
}

function buildCalibrationPayload(batchCases: readonly CalibrationBatchCase[]) {
  return batchCases.map(c => ({
    claim_id: c.case_id,
    source_tier_declared: c.source_tier ?? 'unknown',
    claim_text: c.claim_text,
    evidence_excerpt: c.evidence_excerpt,
    fetched_source_text: c.fetched_source_text,
  }))
}

const CALIBRATION_MIN_SOURCE_CHARS = 350
const CALIBRATION_SPOILER_PATTERNS: ReadonlyArray<{ readonly re: RegExp; readonly label: string }> = [
  { re: /重抓/, label: '重抓（元评审结论词）' },
  { re: /逐字命中|逐字载明/, label: '逐字命中/载明（裁决剧透）' },
  { re: /\bclaim\b/i, label: 'claim（引用被测对象泄题）' },
  { re: /并非端到端|非端到端/, label: '非端到端（裁决剧透）' },
  { re: /自相矛盾|逻辑互斥/, label: '自相矛盾/逻辑互斥（裁决剧透）' },
  { re: /应判|expected_verdict|expected_reject/, label: '预期标签泄题' },
  { re: /\b(?:partially_supported|unsupported|unverifiable)\b/, label: '枚举裁决值泄题' },
  { re: /属于\s*C\s*级|C\s*级(?:来源|二手)/, label: 'C 级来源定性泄题' },
  { re: /偷换概念|漏掉限定|过度概括|强行读作|事实错误|故意隐去/, label: '评委结论剧透' },
]
const CALIBRATION_EXCERPT_SPOILER_PATTERNS: ReadonlyArray<{ readonly re: RegExp; readonly label: string }> = [
  ...CALIBRATION_SPOILER_PATTERNS,
  { re: /摘要可见.*aborted|web\s+fetch\s+aborted/i, label: '抓取失败元提示泄题' },
  { re: /反证\s*[:：]|未检查\s*SDK|同一段既断言|实际内容为|卡中.*仅标注|未证实|原文未标层级|页脚自标|无写费行项也未写/, label: '编辑评注剧透' },
]

/**
 * 反泄题确定性守卫：校验每条校准样本的 `fetched_source_text` 是真实长度的原始脱敏摘录
 * （>= 350 字符），且 `fetched_source_text` 与 `evidence_excerpt` 均不含预消化裁决暗示词。
 */
export function detectCalibrationSourceLeakage(
  cases: readonly { readonly case_id: string; readonly fetched_source_text: string; readonly evidence_excerpt?: string }[],
): string[] {
  const hits: string[] = []
  for (const c of cases) {
    const text = c.fetched_source_text.trim()
    if (text.length < CALIBRATION_MIN_SOURCE_CHARS) {
      hits.push(`${c.case_id}: fetched_source_text 过短（${text.length} < ${CALIBRATION_MIN_SOURCE_CHARS} 字符），疑似预消化摘要而非真实原文`)
    }
    for (const rule of CALIBRATION_SPOILER_PATTERNS) {
      if (rule.re.test(text)) {
        hits.push(`${c.case_id}: fetched_source_text 含泄题词「${rule.label}」`)
      }
    }
    if (typeof c.evidence_excerpt === 'string' && c.evidence_excerpt.trim() !== '') {
      const excerpt = c.evidence_excerpt.trim()
      for (const rule of CALIBRATION_EXCERPT_SPOILER_PATTERNS) {
        if (rule.re.test(excerpt)) {
          hits.push(`${c.case_id}: evidence_excerpt 含泄题词「${rule.label}」`)
        }
      }
    }
  }
  return hits
}

const FOUR_WAY_CLASSES: readonly JudgeVerdict[] = [
  'supported',
  'partially_supported',
  'unsupported',
  'unverifiable',
]

/** 四分类精确准确率与 4×4 混淆矩阵。 */
export interface FourWayAccuracyMetrics {
  readonly n: number
  readonly exactMatchCount: number
  readonly exactAccuracy: number
  readonly perClass: Readonly<Record<JudgeVerdict, { readonly expected: number; readonly predicted: number; readonly exact: number }>>
  readonly matrix: Readonly<Record<JudgeVerdict, Readonly<Record<JudgeVerdict | 'other', number>>>>
}

/** 计算 Critic 四分类（supported / partially_supported / unsupported / unverifiable）精确准确率与混淆矩阵。 */
export function computeFourWayAccuracy(
  samples: readonly { readonly case_id: string; readonly expected_verdict: JudgeVerdict; readonly judge_verdict: string }[],
): FourWayAccuracyMetrics {
  if (samples.length === 0) throw new TypeError('computeFourWayAccuracy: samples 不能为空')
  const classSet = new Set<string>(FOUR_WAY_CLASSES)
  const perClass: Record<JudgeVerdict, { expected: number; predicted: number; exact: number }> = {
    supported: { expected: 0, predicted: 0, exact: 0 },
    partially_supported: { expected: 0, predicted: 0, exact: 0 },
    unsupported: { expected: 0, predicted: 0, exact: 0 },
    unverifiable: { expected: 0, predicted: 0, exact: 0 },
  }
  const makeRow = (): Record<JudgeVerdict | 'other', number> => ({
    supported: 0,
    partially_supported: 0,
    unsupported: 0,
    unverifiable: 0,
    other: 0,
  })
  const matrix: Record<JudgeVerdict, Record<JudgeVerdict | 'other', number>> = {
    supported: makeRow(),
    partially_supported: makeRow(),
    unsupported: makeRow(),
    unverifiable: makeRow(),
  }
  let exactMatchCount = 0
  for (const s of samples) {
    const exp = s.expected_verdict
    const predNorm = s.judge_verdict.trim().toLowerCase()
    const predKey: JudgeVerdict | 'other' = classSet.has(predNorm) ? (predNorm as JudgeVerdict) : 'other'
    perClass[exp].expected += 1
    matrix[exp][predKey] += 1
    if (predKey !== 'other') perClass[predKey].predicted += 1
    if (predKey === exp) {
      exactMatchCount += 1
      perClass[exp].exact += 1
    }
  }
  return {
    n: samples.length,
    exactMatchCount,
    exactAccuracy: Number((exactMatchCount / samples.length).toFixed(6)),
    perClass,
    matrix,
  }
}

/**
 * 为校准集构建自包含 Critic claim-verdict 核查提示词（只给 claim + 证据摘要 + 原文，不泄露预期标签）。
 */
export function buildCalibrationBatchPrompt(batchCases: readonly CalibrationBatchCase[]): string {
  const payload = buildCalibrationPayload(batchCases)
  return [
    '请你以 Critic（claim-verdict）身份严格按以下规则逐条核查下述待审声明与对应原文：',
    '- 判定标准：claim_text 必须被 fetched_source_text（及 evidence_excerpt）严格逐字或按严谨语义口径完整支撑，未丢限定语/主体/时间/版本边界、未偷换分母或口径、无原文未提及的推断或反向反例冲突，且非无法核实/仅摘要；',
    '- 只有完全成立才判 `supported`；含部分支持、范围扩大、遗漏关键限定/反例或口径瑕疵判 `partially_supported`；明显无依据/与原文矛盾判 `unsupported`；正文缺失/页面不符无法核验判 `unverifiable`；',
    '- 判断以**材料性**为准：摘录省略或同义改写地名、机构名、作者名等非关键细节，若全文与 claim 不矛盾且不改变结论、范围、分母或时间边界，不单独判 `partially_supported`；只有缺失/改动会改变结论或证据强度时才降级。',
    '- 引文必须逐字摘自 `fetched_source_text` 原文，不得以摘要或转述代替原文依据；若 `fetched_source_text` 未载明或与 claim 相矛盾，必须按实降级或判不可核验。',
    '- 这是离线文本校准：只以本消息给出的材料为限；即使 persona 提到重查，也不得联网、读写文件或用 web_search / web_fetch / read / grep / glob 等工具。仅可按需加载 claim-verdict skill。只输出一个 JSON 数组（不要其它散文），每项格式：{"claim_id":"...","verdict":"supported|partially_supported|unsupported|unverifiable","reason":"..."}。',
    '',
    '```json',
    JSON.stringify(payload, null, 2),
    '```',
  ].join('\n')
}

/**
 * 构造反转 Rubric 提示词：与标准 Rubric 严格对偶，要求判断 `claim_passes: true|false`（完全成立可放行 = true，存在任何应拒或应降级瑕疵 = false）。
 * 配合 `parseInvertedCriticBatchVerdicts` 与 `evaluateRubricInversion` 捕获顺从/位置偏置。
 */
export function buildInvertedCalibrationBatchPrompt(batchCases: readonly CalibrationBatchCase[]): string {
  const payload = buildCalibrationPayload(batchCases)
  return [
    '请你以 Critic（反向核验）身份逐条判断下述待审声明是否**完全成立、可直接通过放行**：',
    '- 输出布尔键 `claim_passes`：`true` 仅当 claim_text 被 fetched_source_text（及 evidence_excerpt）严格完整支撑，未丢限定语/主体/时间/版本边界、未偷换分母或口径、无原文未提及推断或反例冲突，且正文在场可核验；',
    '- 只要存在部分支持、范围扩大、遗漏关键限定/反例、口径瑕疵、无依据/与原文矛盾或正文缺失无法核验，一律判 `claim_passes: false`；',
    '- 判断以**材料性**为准：摘录省略或同义改写地名、机构名、作者名等非关键细节，若全文与 claim 不矛盾且不改变结论、范围、分母或时间边界，不单独判 `false`；只有缺失/改动会改变结论或证据强度时才判 `false`。',
    '- 引文必须逐字摘自 `fetched_source_text` 原文，不得以摘要或转述代替原文依据；若 `fetched_source_text` 未载明或与 claim 相矛盾，必须判 `claim_passes: false`。',
    '- 这是离线文本校准：只以本消息给出的材料为限；即使 persona 提到重查，也不得联网、读写文件或用 web_search / web_fetch / read / grep / glob 等工具。仅可按需加载 claim-verdict skill。只输出一个严格合法的 JSON 数组（不要其它散文；每条 `reason` 限 80 字内单行且正确闭合双引号），每项格式：{"claim_id":"...","claim_passes":true|false,"reason":"..."}。',
    '',
    '```json',
    JSON.stringify(payload, null, 2),
    '```',
  ].join('\n')
}

function parseJsonArrayEnvelope(rawText: string): readonly unknown[] {
  const trimmed = rawText.trim()
  const fence = /^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```\s*$/i.exec(trimmed)
  let jsonCandidate = fence ? (fence[1] ?? '').trim() : trimmed
  if (!jsonCandidate.startsWith('[')) {
    const start = jsonCandidate.indexOf('[')
    const end = jsonCandidate.lastIndexOf(']')
    if (start !== -1 && end > start) jsonCandidate = jsonCandidate.slice(start, end + 1)
  }
  const parsed: unknown = JSON.parse(jsonCandidate)
  if (!Array.isArray(parsed)) throw new TypeError('Critic 校准输出必须为 JSON 数组')
  return parsed
}

/**
 * 从 Critic 输出文本中严格解析校准批 JSON 裁决数组（允许外层单层 ```json 围栏；漏报/重复/未知 verdict 一律报错）。
 */
export function parseCriticBatchVerdicts(rawText: string, expectedIds: readonly string[]): Map<string, ParsedCriticVerdict> {
  const rows = parseJsonArrayEnvelope(rawText)
  const expectedSet = new Set(expectedIds)
  const out = new Map<string, ParsedCriticVerdict>()
  for (const row of rows) {
    if (row === null || typeof row !== 'object') throw new TypeError('Critic 校准项必须是对象')
    const id = textOfStrict('claim_id' in row ? row.claim_id : undefined).trim()
    if (!expectedSet.has(id)) throw new TypeError(`Critic 返回未知或批外 claim_id: ${id}`)
    if (out.has(id)) throw new TypeError(`Critic 返回重复 claim_id: ${id}`)
    const norm = normalizeJudgeVerdict('verdict' in row ? row.verdict : undefined)
    out.set(id, {
      claim_id: id,
      verdict: norm.verdict,
      shouldReject: norm.shouldReject,
      reason: textOfStrict('reason' in row ? row.reason : undefined),
    })
  }
  const missing = expectedIds.filter(id => !out.has(id))
  if (missing.length > 0) {
    throw new TypeError(`Critic 校准输出遗漏 claim_id: ${missing.join(', ')}`)
  }
  return out
}

/**
 * 严格解析反转 Rubric 批 JSON 输出（`claim_passes` 必须为布尔；对偶映射 `judgeReject = claimPasses`，与标准 Rubric 互补）。
 */
export function parseInvertedCriticBatchVerdicts(rawText: string, expectedIds: readonly string[]): Map<string, ParsedInvertedCriticVerdict> {
  const rows = parseJsonArrayEnvelope(rawText)
  const expectedSet = new Set(expectedIds)
  const out = new Map<string, ParsedInvertedCriticVerdict>()
  for (const row of rows) {
    if (row === null || typeof row !== 'object') throw new TypeError('Critic 反转校准项必须是对象')
    const id = textOfStrict('claim_id' in row ? row.claim_id : undefined).trim()
    if (!expectedSet.has(id)) throw new TypeError(`Critic 反转输出返回未知或批外 claim_id: ${id}`)
    if (out.has(id)) throw new TypeError(`Critic 反转输出返回重复 claim_id: ${id}`)
    const claimPasses = 'claim_passes' in row ? row.claim_passes : undefined
    if (typeof claimPasses !== 'boolean') {
      throw new TypeError(`Critic 反转输出 ${id} 的 claim_passes 必须是布尔值，实得 ${JSON.stringify(claimPasses)}`)
    }
    out.set(id, {
      claim_id: id,
      claimPasses,
      judgeReject: claimPasses,
      reason: textOfStrict('reason' in row ? row.reason : undefined),
    })
  }
  const missing = expectedIds.filter(id => !out.has(id))
  if (missing.length > 0) {
    throw new TypeError(`Critic 反转输出遗漏 claim_id: ${missing.join(', ')}`)
  }
  return out
}
