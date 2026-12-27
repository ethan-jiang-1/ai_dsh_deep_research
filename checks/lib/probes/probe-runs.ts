// probe-runs.ts — 行为探针多轮采样与三元组版本锁统一壳（keyless 纯核）。
//
// 为 `probes/behavior/*.mjs` 提供统一 `--runs <k>`（默认 1，换代/发版门禁 `--runs 3+`）
// 与 `--json [outPath]` 统计汇总：产出 `pass@1`、`pass@k`、`pass^k`、Wilson 95% CI、
// 与 `{ model_snapshot_id, pack_git_sha, eval_set_sha }` 三元组。
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { packInputRoots, sourceFingerprint } from '../shared/artifact-freshness.ts'
import { computeNoiseFloor, evaluateTrialOutcomes, type NoiseFloorSummary } from './eval-stats.ts'

/**
 * 从 argv 解析 `--runs`（默认 1）与 `--json`（可选输出路径）。
 * @param {readonly string[]} argv
 * @returns {{ runs: number, jsonRequested: boolean, jsonPath: string | null }}
 */
export interface ProbeRunOptions {
  runs: number
  jsonRequested: boolean
  jsonPath: string | null
}

export function parseProbeRunOptions(argv: readonly string[]): ProbeRunOptions {
  let runs = 1
  const runsIdx = argv.indexOf('--runs')
  if (runsIdx !== -1) {
    const raw = argv[runsIdx + 1]
    if (raw === undefined || !/^[1-9]\d*$/.test(raw)) {
      throw new RangeError(`--runs 必须是正整数，实得 ${JSON.stringify(raw)}`)
    }
    runs = Number(raw)
  }
  const jsonIdx = argv.indexOf('--json')
  const jsonRequested = jsonIdx !== -1
  let jsonPath = null
  if (jsonRequested) {
    const next = argv[jsonIdx + 1]
    if (next !== undefined && !next.startsWith('-')) jsonPath = next
  }
  return { runs, jsonRequested, jsonPath }
}

/**
 * 计算字符串列表的确定性 SHA-256 摘要（用作 eval_set_sha）。
 * @param {readonly string[]} parts
 * @returns {string}
 */
export function digestEvalParts(parts: readonly string[]): string {
  const hash = createHash('sha256')
  for (const part of parts) hash.update(part).update('\0')
  return hash.digest('hex').slice(0, 16)
}

/**
 * 通过 `.git/HEAD` 读取当前提交 12 位指纹作 `pack_git_sha`（纯 fs，无子进程；不可读回退 `'working-tree'`）。
 * @param {string} root
 * @returns {string}
 */
export function resolvePackGitSha(root: string): string {
  try {
    const gitDir = join(root, '.git')
    const head = readFileSync(join(gitDir, 'HEAD'), 'utf8').trim()
    if (/^[0-9a-f]{12,40}$/i.test(head)) return head.slice(0, 12)
    if (head.startsWith('ref:')) {
      const refName = head.slice('ref:'.length).trim()
      const loose = join(gitDir, refName)
      if (existsSync(loose)) {
        const sha = readFileSync(loose, 'utf8').trim()
        if (/^[0-9a-f]{12,40}$/i.test(sha)) return sha.slice(0, 12)
      }
      const packed = join(gitDir, 'packed-refs')
      if (existsSync(packed)) {
        for (const line of readFileSync(packed, 'utf8').split('\n')) {
          if (!line || line.startsWith('#') || line.startsWith('^')) continue
          const [sha, name] = line.trim().split(/\s+/)
          if (name === refName && typeof sha === 'string' && /^[0-9a-f]{12,40}$/i.test(sha)) return sha.slice(0, 12)
        }
      }
    }
    return 'working-tree'
  } catch {
    return 'working-tree'
  }
}

/**
 * 计算 `packages/deep-research-pack` 运行输入树的纯 fs 内容指纹（16 位 hex，脏工作树即变；零子进程）。
 */
export function resolvePackContentSha(root: string): string {
  const packDir = join(root, 'packages', 'deep-research-pack')
  const roots = packInputRoots(packDir)
  if (roots.length === 0) return 'missing-pack'
  return sourceFingerprint(roots).hash.slice(0, 16)
}

/**
 * 计算入口链投射文档树（`AGENTS.md` / `README.md` / `notes/AGENTS.md` / `docs/`）的纯 fs 内容指纹（16 位 hex）。
 */
export function resolveDocTreeContentSha(root: string): string {
  const roots = ['AGENTS.md', 'README.md', join('notes', 'AGENTS.md'), 'docs']
    .map(rel => join(root, rel))
    .filter(p => existsSync(p))
  if (roots.length === 0) return 'missing-docs'
  return sourceFingerprint(roots).hash.slice(0, 16)
}

/** 版本三元组（与 `eval-stats.validateVersionTriplet` 同形；可选 `pack_content_sha` 区分脏树内容）。 */
export interface ProbeTriplet {
  model_snapshot_id: string
  pack_git_sha: string
  eval_set_sha: string
  pack_content_sha?: string
}

/** 单轮试验基础结构（允许附加失败明细、分数、跳过/异常标记，向后兼容旧探针）。 */
export interface ProbeTrialBase {
  pass: boolean
  failures?: readonly string[]
  skipped?: boolean
  error?: boolean
  score?: number
}

/** 多轮离散度摘要（`explain-the-number`：spread）。 */
export interface ProbeSpreadSummary {
  passCount: number
  failCount: number
  passedRunIndices: number[]
  failedRunIndices: number[]
  worstRunIndex: number | null
  minScore: number | null
  maxScore: number | null
  perRunPass: boolean[]
}

/** 失败主因 Top-N 归因项（`explain-the-number`：limiter）。 */
export interface ProbeLimiterEntry {
  reason: string
  count: number
}

/** 多轮采样入参；`executeTrial` 每轮独立执行（`T` 至少带 `pass`）。 */
export interface MultiTrialProbeOptions<T extends ProbeTrialBase> {
  probeName: string
  runs: number
  triplet: ProbeTriplet
  executeTrial: (runIndex: number) => Promise<T>
}

function normalizeFailureKey(raw: string): string {
  const head = raw.split(/——/)[0] ?? raw
  return head
    .replace(/\b[0-9a-f]{8,}\b/gi, '<id>')
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b/g, '<ts>')
    .trim()
    .slice(0, 80)
}

function buildLimiterTop(perRun: ReadonlyArray<ProbeTrialBase>): ProbeLimiterEntry[] {
  const counts = new Map<string, number>()
  for (const run of perRun) {
    for (const raw of run.failures ?? []) {
      const key = normalizeFailureKey(raw)
      if (key === '') continue
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([reason, count]) => ({ reason, count }))
}

/**
 * 按指定 `runs` 依次执行独立试验，汇总 `pass@k / pass^k / CI95 / spread / noiseFloor / limiter / triplet` 报告。
 * 强不变量：`skipped === true` 或 `error === true` 绝不计入通过（`SKIP ≠ PASS`），且压 `allPassed = false`。
 */
export async function runMultiTrialProbe<T extends ProbeTrialBase>(opts: MultiTrialProbeOptions<T>) {
  const runs = opts.runs
  if (!Number.isSafeInteger(runs) || runs < 1) {
    throw new RangeError(`runs 必须是 >= 1 的整数，实得 ${String(runs)}`)
  }
  const perRun: Array<T & { runIndex: number }> = []
  for (let i = 1; i <= runs; i += 1) {
    const outcome = await opts.executeTrial(i)
    perRun.push({ runIndex: i, ...outcome })
  }
  const errorCount = perRun.filter(r => r.error === true).length
  const skipCount = perRun.filter(r => r.skipped === true).length
  const perRunPass = perRun.map(r => r.pass && r.skipped !== true && r.error !== true)
  const summary = evaluateTrialOutcomes({
    results: perRunPass,
    k: runs,
    triplet: opts.triplet,
  })
  const passedRunIndices: number[] = []
  const failedRunIndices: number[] = []
  let worstRunIndex: number | null = null
  let worstFailureCount = -1
  let minScore: number | null = null
  let maxScore: number | null = null
  for (let idx = 0; idx < perRun.length; idx += 1) {
    const run = perRun[idx]
    if (run === undefined) continue
    if (perRunPass[idx] === true) passedRunIndices.push(run.runIndex)
    else failedRunIndices.push(run.runIndex)
    const failLen = run.failures?.length ?? (perRunPass[idx] === true ? 0 : 1)
    if (perRunPass[idx] !== true && failLen > worstFailureCount) {
      worstFailureCount = failLen
      worstRunIndex = run.runIndex
    }
    if (typeof run.score === 'number' && Number.isFinite(run.score)) {
      minScore = minScore === null ? run.score : Math.min(minScore, run.score)
      maxScore = maxScore === null ? run.score : Math.max(maxScore, run.score)
    }
  }
  const spread: ProbeSpreadSummary = {
    passCount: summary.c,
    failCount: summary.n - summary.c,
    passedRunIndices,
    failedRunIndices,
    worstRunIndex,
    minScore,
    maxScore,
    perRunPass,
  }
  const noiseFloor: NoiseFloorSummary = computeNoiseFloor(summary.n, summary.c)
  const limiter = buildLimiterTop(perRun)
  return {
    probe: opts.probeName,
    recordedAt: new Date().toISOString(),
    ...summary,
    spread,
    noiseFloor,
    limiter,
    errorCount,
    skipCount,
    allPassed: summary.c === summary.n && errorCount === 0 && skipCount === 0,
    perRun,
  }
}

/**
 * 格式化并按需落盘 `--runs` / `--json` 多轮评测摘要（含 `explain-the-number` 噪底与主因行）。
 * @param summary 多轮评测摘要（`runMultiTrialProbe` 的产物）。
 * @param opts.defaultJsonPath 多轮/`--json` 请求时的缺省落盘路径；jsonRequested 是否显式请求 JSON；jsonPath 显式落盘路径。
 * @returns 单行摘要（同时按需打印）。
 */
export function finalizeProbeRunSummary(summary: Awaited<ReturnType<typeof runMultiTrialProbe>>, opts: {
  defaultJsonPath?: string | null
  jsonRequested?: boolean
  jsonPath?: string | null
} = {}) {
  const pct = (v: number): string => `${(v * 100).toFixed(1)}%`
  const contentSuffix = summary.triplet.pack_content_sha === undefined ? '' : `+${summary.triplet.pack_content_sha}`
  const line = `${summary.probe}: runs=${summary.n} c=${summary.c} pass@1=${pct(summary.passAt1)} pass@${summary.k}=${pct(summary.passAtK)} pass^${summary.k}=${pct(summary.passPowerK)} CI95=[${pct(summary.ci95.low)},${pct(summary.ci95.high)}] triplet=${summary.triplet.model_snapshot_id}@${summary.triplet.pack_git_sha}${contentSuffix}/${summary.triplet.eval_set_sha}`
  const failRunsText = summary.spread.failedRunIndices.length > 0 ? summary.spread.failedRunIndices.join(',') : 'none'
  const limiterText = summary.limiter.length > 0
    ? summary.limiter.slice(0, 2).map(item => `${item.reason}(${item.count})`).join('; ')
    : 'none'
  const explainLine = `explain: spread=${summary.spread.passCount}/${summary.n} failRuns=${failRunsText} | noiseFloor=±${pct(summary.noiseFloor.ci95HalfWidth)} (w=${pct(summary.noiseFloor.ci95Width)}, step=${pct(summary.noiseFloor.singleRunStep)}) | limiter=${limiterText} | err=${summary.errorCount} skip=${summary.skipCount}`
  if (summary.n > 1 || opts.jsonRequested) {
    console.log(line)
    console.log(`  ${explainLine}`)
  }
  const target = opts.jsonPath ?? (opts.jsonRequested || summary.n > 1 ? opts.defaultJsonPath ?? null : null)
  if (target !== null) {
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, `${JSON.stringify(summary, null, 2)}\n`)
    console.log(`  JSON 摘要：${target}`)
  }
  return `${line}\n${explainLine}`
}
