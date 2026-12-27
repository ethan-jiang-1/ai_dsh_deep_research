// eval-stats.ts — Agent 评测无偏统计纯核（keyless，零 IO / 零子进程）。
//
// 提供：
//   1. combinatorics 无偏 U-statistic：`unbiasedPassAtK(n, c, k)` 与 `unbiasedPassPowerK(n, c, k)`；
//   2. Wilson score 95% 置信区间 `wilsonCi95(n, c)`；
//   3. 版本三元组校验 `validateVersionTriplet({ model_snapshot_id, pack_git_sha, eval_set_sha })`；
//   4. 条件负翻转率 `computeConditionalNfr(baselineCases, candidateCases)`——分母严格锁死 M_old，
//      强校验 case_id 全集一致且零重复（单实例 M_old=1 翻转 → 1.0，不准用总题数稀释）。

import { isRecord } from '../shared/unknown-readers.ts'

/**
 * 严格校验非负安全整数（拒绝布尔值、NaN、Infinity、小数与负数）。
 */
export function assertNonNegSafeInt(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} 必须是非负安全整数，实得 ${JSON.stringify(value)}`)
  }
  return value
}

/** 评测三元组（模型快照 / pack SHA / 评测集 SHA；`pack_content_sha` 为可选纯 fs 内容指纹）。 */
export interface EvalTriplet {
  model_snapshot_id: string
  pack_git_sha: string
  eval_set_sha: string
  pack_content_sha?: string
}

/**
 * 校验模型快照 / pack SHA / 评测集 SHA 三元组（若提供 `pack_content_sha` 亦须非空）。
 */
export function validateVersionTriplet(raw: unknown): EvalTriplet {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new TypeError('triplet 必须是非空对象（model_snapshot_id / pack_git_sha / eval_set_sha）')
  }
  const obj = raw as Record<string, unknown>
  const keys = ['model_snapshot_id', 'pack_git_sha', 'eval_set_sha'] as const
  const out: EvalTriplet = { model_snapshot_id: '', pack_git_sha: '', eval_set_sha: '' }
  for (const key of keys) {
    const val = obj[key]
    if (typeof val !== 'string' || val.trim() === '') {
      throw new TypeError(`triplet.${key} 必须是非空字符串`)
    }
    out[key] = val.trim()
  }
  if (obj.pack_content_sha !== undefined) {
    if (typeof obj.pack_content_sha !== 'string' || obj.pack_content_sha.trim() === '') {
      throw new TypeError('triplet.pack_content_sha 若提供则必须是非空字符串')
    }
    out.pack_content_sha = obj.pack_content_sha.trim()
  }
  return out
}

/**
 * 校验评测三元组参数 `(n, c, k)`（含 `1 <= k <= n` 与 `0 <= c <= n`）。
 */
function assertNck(nRaw: unknown, cRaw: unknown, kRaw: unknown): { n: number; c: number; k: number } {
  const n = assertNonNegSafeInt(nRaw, 'n')
  const c = assertNonNegSafeInt(cRaw, 'c')
  const k = assertNonNegSafeInt(kRaw, 'k')
  if (n < 1) throw new RangeError(`n 必须 >= 1，实得 ${n}`)
  if (k < 1 || k > n) throw new RangeError(`k 必须满足 1 <= k <= n，实得 k=${k}, n=${n}`)
  if (c > n) throw new RangeError(`c 必须满足 0 <= c <= n，实得 c=${c}, n=${n}`)
  return { n, c, k }
}

/**
 * 无偏 pass@k（Codex U-statistic：1 - C(n - c, k) / C(n, k)）。
 * 用连乘逐项相除，避免阶乘溢出且对所有合法 `(n, c, k)` 在 [0, 1] 内数值稳定。
 */
export function unbiasedPassAtK(nTotal: number, cPass: number, kSample: number): number {
  const { n, c, k } = assertNck(nTotal, cPass, kSample)
  if (n - c < k) return 1
  let prod = 1
  for (let i = 0; i < k; i += 1) {
    prod *= (n - c - i) / (n - i)
  }
  return Math.min(1, Math.max(0, 1 - prod))
}

/**
 * 无放回无偏 pass^k U-statistic（C(c, k) / C(n, k)：从 n 次独立试验无放回抽 k 次全部通过的概率）。
 * `c < k` 时严格返回 0；`k === 1` 时等于 `c / n`；`c === n` 时等于 1。
 */
export function unbiasedPassPowerK(nTotal: number, cPass: number, kSample: number): number {
  const { n, c, k } = assertNck(nTotal, cPass, kSample)
  if (c < k) return 0
  let prod = 1
  for (let i = 0; i < k; i += 1) {
    prod *= (c - i) / (n - i)
  }
  return Math.min(1, Math.max(0, prod))
}

/** Wilson score 95% 置信区间（闭区间）。 */
export interface WilsonCi {
  low: number
  high: number
}

/**
 * 指定置信水平 z 值的 Wilson score 置信区间（闭区间）。
 */
function wilsonCiWithZ(nTotal: number, cPass: number, z: number): WilsonCi {
  const { n, c } = assertNck(nTotal, cPass, 1)
  const z2 = z * z
  const p = c / n
  const denom = 1 + z2 / n
  const center = (p + z2 / (2 * n)) / denom
  const half = (z / denom) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))
  return {
    low: Math.max(0, Number((center - half).toFixed(6))),
    high: Math.min(1, Number((center + half).toFixed(6))),
  }
}

/**
 * Wilson score 95% 置信区间（小样本比正态近似稳健，严格钳位到 [0, 1]）。
 */
export function wilsonCi95(nTotal: number, cPass: number): WilsonCi {
  return wilsonCiWithZ(nTotal, cPass, 1.959963984540054)
}

/** 非劣效检验（单侧 α = 0.05，Newcombe-Wilson Method 10）结论。 */
export interface NonInferiorityVerdict {
  readonly verdict: 'NON_INFERIOR' | 'REGRESSED' | 'INCONCLUSIVE' | 'UNDERPOWERED'
  readonly margin: number
  readonly baselineRate: number
  readonly candidateRate: number
  readonly diff: number
  readonly diffCi90: { readonly low: number; readonly high: number }
  readonly minNForPerfectParity: number
  readonly conditionalNfr: ConditionalNfrReport | null
  readonly reason: string
}

const Z_ONE_SIDED_95 = 1.6448536269514722

/** 计算在给定非劣效边界 margin 下，连 `n/n -> n/n` 完美平手能过关的最小样本量。 */
function minSampleForPerfectNonInferiority(margin: number): number {
  for (let n = 1; n <= 500; n += 1) {
    const ci = wilsonCiWithZ(n, n, Z_ONE_SIDED_95)
    // p1 = p2 = 1 => ci1.high - p1 = 0, deltaLow = 1 - ci2.low
    const lower = -(1 - ci.low)
    if (lower > -margin) return n
  }
  return 500
}

/**
 * 单侧 α = 0.05 Newcombe-Wilson 非劣效检验（`H0: p_cand - p_base <= -margin`）。
 * 样本量连 `n/n -> n/n` 都无法跨过 `-margin` 时直接 fail-closed 报 `UNDERPOWERED`（防 `n=10, δ=0.20` 离散陷阱）；
 * 若传入逐题 `cases`，同时强制 `computeConditionalNfr`（缺省允许 0 负翻转）。
 */
/** Newcombe-Wilson（Method 10）两独立比例差值置信区间（`candidate - baseline`）。 */
function newcombeWilsonDiffCi(
  baseline: { readonly n: number; readonly c: number },
  candidate: { readonly n: number; readonly c: number },
  z: number,
): {
  readonly b: { readonly n: number; readonly c: number }
  readonly cand: { readonly n: number; readonly c: number }
  readonly p1: number
  readonly p2: number
  readonly ci1: WilsonCi
  readonly ci2: WilsonCi
  readonly diff: number
  readonly low: number
  readonly high: number
} {
  const b = assertNck(baseline.n, baseline.c, 1)
  const cand = assertNck(candidate.n, candidate.c, 1)
  const p1 = b.c / b.n
  const p2 = cand.c / cand.n
  const ci1 = wilsonCiWithZ(b.n, b.c, z)
  const ci2 = wilsonCiWithZ(cand.n, cand.c, z)
  const diff = Number((p2 - p1).toFixed(6))
  const deltaLow = Math.sqrt((p2 - ci2.low) ** 2 + (ci1.high - p1) ** 2)
  const deltaHigh = Math.sqrt((ci2.high - p2) ** 2 + (p1 - ci1.low) ** 2)
  const low = Math.max(-1, Number((p2 - p1 - deltaLow).toFixed(6)))
  const high = Math.min(1, Number((p2 - p1 + deltaHigh).toFixed(6)))
  return { b, cand, p1, p2, ci1, ci2, diff, low, high }
}

export function evaluateNonInferiority(
  baseline: { readonly n: number; readonly c: number },
  candidate: { readonly n: number; readonly c: number },
  opts: {
    readonly margin?: number
    readonly cases?: {
      readonly baseline: readonly EvalCaseOutcome[]
      readonly candidate: readonly EvalCaseOutcome[]
      readonly maxConditionalNfr?: number
    }
  } = {},
): NonInferiorityVerdict {
  const margin = opts.margin ?? 0.20
  if (typeof margin !== 'number' || !Number.isFinite(margin) || margin <= 0 || margin > 0.5) {
    throw new RangeError(`margin 必须在 (0, 0.5]，实得 ${String(margin)}`)
  }
  const { b, cand, p1, p2, diff, low, high } = newcombeWilsonDiffCi(baseline, candidate, Z_ONE_SIDED_95)
  const minNForPerfectParity = minSampleForPerfectNonInferiority(margin)
  const conditionalNfr = opts.cases === undefined
    ? null
    : computeConditionalNfr(opts.cases.baseline, opts.cases.candidate, {
        maxConditionalNfr: opts.cases.maxConditionalNfr ?? 0,
      })
  const pct = (v: number): string => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`

  let verdict: NonInferiorityVerdict['verdict']
  let reason: string
  if (high < 0) {
    verdict = 'REGRESSED'
    reason = `Δ=${pct(diff)} NW90=[${pct(low)}, ${pct(high)}] 严格小于 0（显著退化）`
  } else if (conditionalNfr !== null && !conditionalNfr.ok) {
    verdict = 'REGRESSED'
    reason = `条件负翻转门未通过：${conditionalNfr.reason}`
  } else if (Math.min(b.n, cand.n) < minNForPerfectParity) {
    verdict = 'UNDERPOWERED'
    reason = `样本量不足：min(n)=${Math.min(b.n, cand.n)} < ${minNForPerfectParity}（δ=${(margin * 100).toFixed(0)}% 下即使 n/n→n/n 也无法跨过 -δ，触发离散陷阱）`
  } else if (low > -margin) {
    verdict = 'NON_INFERIOR'
    reason = `Δ=${pct(diff)} NW90 下界 ${pct(low)} > -${(margin * 100).toFixed(0)}%（非劣效成立）`
  } else {
    verdict = 'INCONCLUSIVE'
    reason = `Δ=${pct(diff)} NW90 下界 ${pct(low)} <= -${(margin * 100).toFixed(0)}%（未证非劣效，落入噪底）`
  }

  return {
    verdict,
    margin,
    baselineRate: Number(p1.toFixed(6)),
    candidateRate: Number(p2.toFixed(6)),
    diff,
    diffCi90: { low, high },
    minNForPerfectParity,
    conditionalNfr,
    reason,
  }
}

export interface EvalCompareSummaryResult {
  readonly ok: boolean
  readonly exitCode: 0 | 1 | 2
  readonly mode: 'superiority' | 'non-inferiority'
  readonly verdict: string
  readonly reason: string
  readonly warnings: readonly string[]
  readonly baselineTriplet?: EvalTriplet
  readonly candidateTriplet?: EvalTriplet
  readonly superiority?: RateComparisonVerdict
  readonly nonInferiority?: NonInferiorityVerdict
  readonly conditionalNfr?: ConditionalNfrReport | null
}

type ExtractedCasesResult =
  | { readonly ok: true; readonly cases: readonly EvalCaseOutcome[] }
  | { readonly ok: false; readonly reason: string }
  | null

function extractPerCaseFromSummary(raw: unknown): ExtractedCasesResult {
  if (!isRecord(raw) || !Array.isArray(raw.perRun)) return null
  const perRun: readonly unknown[] = raw.perRun
  const agg = new Map<string, boolean>()
  let sawPerCase = false
  for (let runIdx = 0; runIdx < perRun.length; runIdx += 1) {
    const run = perRun[runIdx]
    if (!isRecord(run) || !isRecord(run.details) || !Array.isArray(run.details.perCase)) continue
    sawPerCase = true
    const perCase: readonly unknown[] = run.details.perCase
    const seenInRun = new Set<string>()
    for (const row of perCase) {
      if (!isRecord(row) || typeof row.case_id !== 'string' || row.case_id.trim() === '') {
        return { ok: false, reason: `perRun[${runIdx}].details.perCase 存在非法 case_id` }
      }
      if (seenInRun.has(row.case_id)) {
        return { ok: false, reason: `perRun[${runIdx}].details.perCase 存在重复 case_id: ${row.case_id}` }
      }
      seenInRun.add(row.case_id)
      let passed: boolean
      if (typeof row.pass === 'boolean') passed = row.pass
      else if (typeof row.outcome === 'string') passed = row.outcome === 'TP' || row.outcome === 'TN'
      else return { ok: false, reason: `perRun[${runIdx}].details.perCase[${row.case_id}] 缺 pass/outcome` }
      const prev = agg.get(row.case_id)
      agg.set(row.case_id, prev === undefined ? passed : prev && passed)
    }
  }
  if (!sawPerCase || agg.size === 0) return null
  return { ok: true, cases: [...agg.entries()].map(([case_id, pass]) => ({ case_id, pass })) }
}

/**
 * 对比两份 `probe-runs` JSON 摘要（校验三元组，调用优效/非劣效与条件 NFR 纯核）。
 * 返回 `exitCode`: 0=IMPROVED/NON_INFERIOR, 1=REGRESSED/INCONCLUSIVE/UNDERPOWERED, 2=三元组/格式拒判。
 */
export function compareEvalSummaries(
  baseRaw: unknown,
  candRaw: unknown,
  opts: {
    readonly mode?: 'superiority' | 'non-inferiority'
    readonly margin?: number
    readonly maxConditionalNfr?: number
    readonly allowCrossModel?: boolean
    readonly allowSameContent?: boolean
  } = {},
): EvalCompareSummaryResult {
  const mode = opts.mode ?? 'superiority'
  if (!isRecord(baseRaw) || !isRecord(candRaw)) {
    return { ok: false, exitCode: 2, mode, verdict: 'INVALID_INPUT', reason: '基线或候选 JSON 不是对象', warnings: [] }
  }
  let baselineTriplet: EvalTriplet
  let candidateTriplet: EvalTriplet
  try {
    baselineTriplet = validateVersionTriplet(baseRaw.triplet)
    candidateTriplet = validateVersionTriplet(candRaw.triplet)
  } catch (err: unknown) {
    return {
      ok: false,
      exitCode: 2,
      mode,
      verdict: 'INVALID_TRIPLET',
      reason: err instanceof Error ? err.message : String(err),
      warnings: [],
    }
  }
  if (opts.allowCrossModel !== true && baselineTriplet.model_snapshot_id !== candidateTriplet.model_snapshot_id) {
    return {
      ok: false,
      exitCode: 2,
      mode,
      verdict: 'TRIPLET_MISMATCH',
      reason: `model_snapshot_id 不一致（${baselineTriplet.model_snapshot_id} vs ${candidateTriplet.model_snapshot_id}）；跨模型对比须显式传 --allow-cross-model`,
      warnings: [],
      baselineTriplet,
      candidateTriplet,
    }
  }
  if (baselineTriplet.eval_set_sha !== candidateTriplet.eval_set_sha) {
    return {
      ok: false,
      exitCode: 2,
      mode,
      verdict: 'TRIPLET_MISMATCH',
      reason: `eval_set_sha 不一致（${baselineTriplet.eval_set_sha} vs ${candidateTriplet.eval_set_sha}），禁止混比不同题集`,
      warnings: [],
      baselineTriplet,
      candidateTriplet,
    }
  }
  const warnings: string[] = []
  const baseContentSha = baselineTriplet.pack_content_sha
  const candContentSha = candidateTriplet.pack_content_sha
  if ((baseContentSha === undefined) !== (candContentSha === undefined)) {
    warnings.push(`单侧缺 pack_content_sha（base=${baseContentSha ?? '缺席'}, cand=${candContentSha ?? '缺席'}），已跳过 same-content 检查`)
  }
  if (baseContentSha !== undefined && candContentSha !== undefined && baseContentSha === candContentSha) {
    if (opts.allowSameContent !== true) {
      return {
        ok: false,
        exitCode: 2,
        mode,
        verdict: 'SAME_CONTENT_SHA',
        reason: `pack_content_sha 完全相同（${baseContentSha}），疑似未改内容或未重测（A/A 重测请传 --allow-same-content）`,
        warnings,
        baselineTriplet,
        candidateTriplet,
      }
    }
    warnings.push(`A/A 警告：两侧 pack_content_sha 相同（${baseContentSha}）`)
  }
  let baseN: number
  let baseC: number
  let candN: number
  let candC: number
  try {
    baseN = assertNonNegSafeInt(baseRaw.n, 'baseline.n')
    baseC = assertNonNegSafeInt(baseRaw.c, 'baseline.c')
    candN = assertNonNegSafeInt(candRaw.n, 'candidate.n')
    candC = assertNonNegSafeInt(candRaw.c, 'candidate.c')
    if (baseN < 1 || candN < 1) throw new RangeError(`n 必须 >= 1（实得 base.n=${baseN}, cand.n=${candN}）`)
    if (baseC > baseN || candC > candN) throw new RangeError(`c 必须满足 0 <= c <= n（实得 base=${baseC}/${baseN}, cand=${candC}/${candN}）`)
  } catch (err: unknown) {
    return {
      ok: false,
      exitCode: 2,
      mode,
      verdict: 'INVALID_COUNTS',
      reason: err instanceof Error ? err.message : String(err),
      warnings,
      baselineTriplet,
      candidateTriplet,
    }
  }
  const baseCasesRes = extractPerCaseFromSummary(baseRaw)
  const candCasesRes = extractPerCaseFromSummary(candRaw)
  if (baseCasesRes !== null && !baseCasesRes.ok) {
    return { ok: false, exitCode: 2, mode, verdict: 'INVALID_CASES', reason: `baseline ${baseCasesRes.reason}`, warnings, baselineTriplet, candidateTriplet }
  }
  if (candCasesRes !== null && !candCasesRes.ok) {
    return { ok: false, exitCode: 2, mode, verdict: 'INVALID_CASES', reason: `candidate ${candCasesRes.reason}`, warnings, baselineTriplet, candidateTriplet }
  }
  const baseCases = baseCasesRes?.cases
  const candCases = candCasesRes?.cases
  const superiority = compareRatesWithNoiseFloor({ n: baseN, c: baseC }, { n: candN, c: candC })

  if (mode === 'non-inferiority') {
    let nonInferiority: NonInferiorityVerdict
    try {
      const niOpts: Parameters<typeof evaluateNonInferiority>[2] = {
        ...(opts.margin === undefined ? {} : { margin: opts.margin }),
        ...(baseCases !== undefined && candCases !== undefined
          ? { cases: { baseline: baseCases, candidate: candCases, maxConditionalNfr: opts.maxConditionalNfr ?? 0 } }
          : {}),
      }
      nonInferiority = evaluateNonInferiority({ n: baseN, c: baseC }, { n: candN, c: candC }, niOpts)
    } catch (err: unknown) {
      return {
        ok: false,
        exitCode: 2,
        mode,
        verdict: 'INVALID_CASES',
        reason: err instanceof Error ? err.message : String(err),
        warnings,
        baselineTriplet,
        candidateTriplet,
      }
    }
    const ok = nonInferiority.verdict === 'NON_INFERIOR'
    return {
      ok,
      exitCode: ok ? 0 : 1,
      mode,
      verdict: nonInferiority.verdict,
      reason: nonInferiority.reason,
      warnings,
      baselineTriplet,
      candidateTriplet,
      superiority,
      nonInferiority,
      conditionalNfr: nonInferiority.conditionalNfr,
    }
  }

  let conditionalNfr: ConditionalNfrReport | null = null
  if (baseCases !== undefined && candCases !== undefined) {
    try {
      conditionalNfr = computeConditionalNfr(baseCases, candCases, { maxConditionalNfr: opts.maxConditionalNfr ?? 0 })
    } catch (err: unknown) {
      return {
        ok: false,
        exitCode: 2,
        mode,
        verdict: 'INVALID_CASES',
        reason: err instanceof Error ? err.message : String(err),
        warnings,
        baselineTriplet,
        candidateTriplet,
      }
    }
  }

  if (conditionalNfr !== null && !conditionalNfr.ok && superiority.verdict !== 'REGRESSED') {
    const verdict = conditionalNfr.denominatorZero ? 'ZERO_DENOMINATOR' : 'REGRESSED'
    return {
      ok: false,
      exitCode: 1,
      mode,
      verdict,
      reason: conditionalNfr.denominatorZero
        ? `条件负翻转分母为 0：${conditionalNfr.reason}`
        : `条件负翻转门未通过：${conditionalNfr.reason}`,
      warnings,
      baselineTriplet,
      candidateTriplet,
      superiority,
      conditionalNfr,
    }
  }
  const ok = superiority.verdict === 'IMPROVED'
  return {
    ok,
    exitCode: ok ? 0 : 1,
    mode,
    verdict: superiority.verdict,
    reason: superiority.reason,
    warnings,
    baselineTriplet,
    candidateTriplet,
    superiority,
    conditionalNfr,
  }
}

/** 单组试验的统计噪底摘要（`explain-the-number` 必备字段）。 */
export interface NoiseFloorSummary {
  n: number
  c: number
  ci95: WilsonCi
  ci95Width: number
  ci95HalfWidth: number
  singleRunStep: number
  smallSample: boolean
  guidance: string
}

/**
 * 计算单组试验的统计噪底（Wilson 95% CI 宽度、半宽与单次波动步长）。
 */
export function computeNoiseFloor(nTotal: number, cPass: number): NoiseFloorSummary {
  const { n, c } = assertNck(nTotal, cPass, 1)
  const ci95 = wilsonCi95(n, c)
  const ci95Width = Number((ci95.high - ci95.low).toFixed(6))
  const ci95HalfWidth = Number((ci95Width / 2).toFixed(6))
  const singleRunStep = Number((1 / n).toFixed(6))
  const smallSample = n < 5
  const guidance = smallSample
    ? `n=${n} 样本偏小（单次波动 ±${(singleRunStep * 100).toFixed(1)}%，Wilson 95% 宽度 ${(ci95Width * 100).toFixed(1)}%），增减需跨过噪底再下结论`
    : `n=${n}（单次波动 ±${(singleRunStep * 100).toFixed(1)}%，Wilson 95% 半宽 ±${(ci95HalfWidth * 100).toFixed(1)}%）`
  return { n, c, ci95, ci95Width, ci95HalfWidth, singleRunStep, smallSample, guidance }
}

/** Newcombe-Wilson 95% 两比例差值比较结论。 */
export interface RateComparisonVerdict {
  verdict: 'IMPROVED' | 'REGRESSED' | 'INCONCLUSIVE'
  baselineRate: number
  candidateRate: number
  diff: number
  diffCi95: { low: number; high: number }
  baselineCi95: WilsonCi
  candidateCi95: WilsonCi
  reason: string
}

/**
 * 闭式 Newcombe-Wilson（Method 10）95% 两独立比例差值置信区间（`candidate - baseline`）。
 * `diffCi95.low > 0` → `IMPROVED`；`diffCi95.high < 0` → `REGRESSED`；区间跨 0 → `INCONCLUSIVE`（落入噪底）。
 */
const Z_TWO_SIDED_95 = 1.959963984540054

export function compareRatesWithNoiseFloor(
  baseline: { readonly n: number; readonly c: number },
  candidate: { readonly n: number; readonly c: number },
): RateComparisonVerdict {
  const { p1, p2, ci1, ci2, diff, low, high } = newcombeWilsonDiffCi(baseline, candidate, Z_TWO_SIDED_95)
  const verdict: RateComparisonVerdict['verdict'] = low > 0 ? 'IMPROVED' : (high < 0 ? 'REGRESSED' : 'INCONCLUSIVE')
  const pct = (v: number): string => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`
  const reason = verdict === 'IMPROVED'
    ? `Δ=${pct(diff)} 95%CI=[${pct(low)}, ${pct(high)}] 严格大于 0（跨过噪底）`
    : verdict === 'REGRESSED'
      ? `Δ=${pct(diff)} 95%CI=[${pct(low)}, ${pct(high)}] 严格小于 0（显著退化）`
      : `Δ=${pct(diff)} 95%CI=[${pct(low)}, ${pct(high)}] 跨 0（落入统计噪底，不可宣称改进或退化）`
  return {
    verdict,
    baselineRate: Number(p1.toFixed(6)),
    candidateRate: Number(p2.toFixed(6)),
    diff,
    diffCi95: { low, high },
    baselineCi95: ci1,
    candidateCi95: ci2,
    reason,
  }
}

/** `evaluateTrialOutcomes` 入参：results 只接受 boolean / `0|1`（运行期校验，故类型面收宽）。 */
export interface TrialOutcomesInput {
  readonly results: readonly unknown[]
  readonly k?: unknown
  readonly triplet: unknown
}

/**
 * 从多次试验布尔 / `0|1` 结果列表计算完整概率评测摘要。
 */
export function evaluateTrialOutcomes(input: TrialOutcomesInput) {
  if (input.results.length === 0) {
    throw new RangeError('results 必须是非空试验结果数组')
  }
  let c = 0
  for (let i = 0; i < input.results.length; i += 1) {
    const val = input.results[i]
    if (val === true || val === 1) c += 1
    else if (val !== false && val !== 0) {
      throw new TypeError(`results[${i}] 必须是 boolean 或 0/1，实得 ${JSON.stringify(val)}`)
    }
  }
  const n = input.results.length
  const k = input.k === undefined ? n : input.k
  const triplet = validateVersionTriplet(input.triplet)
  const pHat = c / n
  const { k: checkedK } = assertNck(n, c, k)
  return {
    n,
    c,
    k: checkedK,
    pHat,
    passAt1: unbiasedPassAtK(n, c, 1),
    passAtK: unbiasedPassAtK(n, c, checkedK),
    passPowerK: unbiasedPassPowerK(n, c, checkedK),
    passPowerKAsymptotic: Math.pow(pHat, checkedK),
    ci95: wilsonCi95(n, c),
    triplet,
  }
}

/** 单条评测用例结果（`case_id` 必填；`pass` 必须是严格 boolean，运行期校验）。 */
export interface EvalCaseOutcome {
  readonly case_id?: unknown
  readonly pass?: unknown
}

/**
 * 校验单组 case 列表并归一化 `{ case_id -> boolean }` 映射（拒绝空 case_id、重复与非布尔）。
 */
function normalizeCaseMap(cases: readonly unknown[], label: string): Map<string, boolean> {
  if (cases.length === 0) {
    throw new RangeError(`${label} 必须是非空用例结果数组`)
  }
  const map = new Map<string, boolean>()
  for (let i = 0; i < cases.length; i += 1) {
    const row = cases[i]
    if (!isRecord(row)) {
      throw new TypeError(`${label}[${i}] 必须是对象`)
    }
    const id = row.case_id
    if (typeof id !== 'string' || id.trim() === '') {
      throw new TypeError(`${label}[${i}].case_id 必须是非空字符串`)
    }
    if (map.has(id)) {
      throw new RangeError(`${label} 存在重复 case_id: ${id}`)
    }
    if (typeof row.pass !== 'boolean') {
      throw new TypeError(`${label}[${id}].pass 必须是严格 boolean，实得 ${JSON.stringify(row.pass)}`)
    }
    map.set(id, row.pass)
  }
  return map
}

/** 条件负翻转率报告（两个分支同形：零分母时 `conditionalNfr = null`）。 */
export interface ConditionalNfrReport {
  ok: boolean
  denominatorZero: boolean
  totalCases: number
  mOld: number
  mNew: number
  regressions: string[]
  improvements: string[]
  conditionalNfr: number | null
  reason: string
}

/**
 * 计算条件负翻转率（Conditional Negative Flip Rate）。
 * 分母严格锁死为基线答对总数 `M_old`（`M_old = 1` 时单条翻转即 `1.0`），
 * 强制校验基线与候选的 `case_id` 集合完全相等；若 `M_old === 0` 则 fail-closed 返回 `denominatorZero: true`。
 * @param baselineCases 基线用例（case_id 唯一）。
 * @param candidateCases 候选用例（case_id 集合须与基线完全一致）。
 * @param opts.maxConditionalNfr 允许的翻转率上限（缺省 0）。
 */
export function computeConditionalNfr(
  baselineCases: readonly EvalCaseOutcome[],
  candidateCases: readonly EvalCaseOutcome[],
  opts: { maxConditionalNfr?: number } = {},
): ConditionalNfrReport {
  const maxConditionalNfr = opts.maxConditionalNfr ?? 0
  if (typeof maxConditionalNfr !== 'number' || !Number.isFinite(maxConditionalNfr) || maxConditionalNfr < 0 || maxConditionalNfr > 1) {
    throw new RangeError(`maxConditionalNfr 必须在 [0, 1]，实得 ${String(maxConditionalNfr)}`)
  }
  const baseMap = normalizeCaseMap(baselineCases, 'baselineCases')
  const candMap = normalizeCaseMap(candidateCases, 'candidateCases')
  const missingInCand = [...baseMap.keys()].filter(id => !candMap.has(id))
  const extraInCand = [...candMap.keys()].filter(id => !baseMap.has(id))
  if (missingInCand.length > 0 || extraInCand.length > 0) {
    throw new Error(
      `case_id 集合失配（禁止漂移比较）：cand 缺 [${missingInCand.join(', ')}]，cand 多 [${extraInCand.join(', ')}]`,
    )
  }

  let mOld = 0
  let mNew = 0
  /** @type {string[]} */
  const regressions = []
  /** @type {string[]} */
  const improvements = []

  for (const [id, basePass] of baseMap.entries()) {
    const candPass = candMap.get(id) === true
    if (basePass) mOld += 1
    if (candPass) mNew += 1
    if (basePass && !candPass) regressions.push(id)
    else if (!basePass && candPass) improvements.push(id)
  }

  if (mOld === 0) {
    return {
      ok: false,
      denominatorZero: true,
      totalCases: baseMap.size,
      mOld: 0,
      mNew,
      regressions,
      improvements,
      conditionalNfr: /** @type {number | null} */ (null),
      reason: 'baseline 通过题数 M_old === 0（零分母无法定义 NFR，按 fail-closed 拒判）',
    }
  }

  const conditionalNfr = regressions.length / mOld
  return {
    ok: conditionalNfr <= maxConditionalNfr,
    denominatorZero: false,
    totalCases: baseMap.size,
    mOld,
    mNew,
    regressions,
    improvements,
    conditionalNfr,
    reason: conditionalNfr <= maxConditionalNfr
      ? `条件负翻转率 ${(conditionalNfr * 100).toFixed(1)}% (${regressions.length}/${mOld}) <= ${(maxConditionalNfr * 100).toFixed(1)}%`
      : `条件负翻转率 ${(conditionalNfr * 100).toFixed(1)}% (${regressions.length}/${mOld}) > 上限 ${(maxConditionalNfr * 100).toFixed(1)}%（回退：${regressions.join(', ')}）`,
  }
}
