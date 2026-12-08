// probe-runs.ts — 行为探针多轮采样与三元组版本锁统一壳（keyless 纯核）。
//
// 为 `probes/behavior/*.mjs` 提供统一 `--runs <k>`（默认 1，换代/发版门禁 `--runs 3+`）
// 与 `--json [outPath]` 统计汇总：产出 `pass@1`、`pass@k`、`pass^k`、Wilson 95% CI、
// 与 `{ model_snapshot_id, pack_git_sha, eval_set_sha }` 三元组。
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { evaluateTrialOutcomes } from './eval-stats.ts'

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
  for (const part of parts) hash.update(String(part)).update('\0')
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

/** 版本三元组（与 `eval-stats.validateVersionTriplet` 同形）。 */
export interface ProbeTriplet {
  model_snapshot_id: string
  pack_git_sha: string
  eval_set_sha: string
}

/** 多轮采样入参；`executeTrial` 每轮独立执行（`T` 至少带 `pass`）。 */
export interface MultiTrialProbeOptions<T extends { pass: boolean }> {
  probeName: string
  runs: number
  triplet: ProbeTriplet
  executeTrial: (runIndex: number) => Promise<T>
}

/**
 * 按指定 `runs` 依次执行独立试验，汇总 `pass@k / pass^k / CI95 / triplet` 报告。
 */
export async function runMultiTrialProbe<T extends { pass: boolean }>(opts: MultiTrialProbeOptions<T>) {
  const runs = opts.runs
  if (!Number.isSafeInteger(runs) || runs < 1) {
    throw new RangeError(`runs 必须是 >= 1 的整数，实得 ${String(runs)}`)
  }
  const perRun: Array<T & { runIndex: number }> = []
  for (let i = 1; i <= runs; i += 1) {
    const outcome = await opts.executeTrial(i)
    perRun.push({ runIndex: i, ...outcome })
  }
  const summary = evaluateTrialOutcomes({
    results: perRun.map(r => r.pass),
    k: runs,
    triplet: opts.triplet,
  })
  return {
    probe: opts.probeName,
    recordedAt: new Date().toISOString(),
    ...summary,
    allPassed: summary.c === summary.n,
    perRun,
  }
}

/**
 * 格式化并按需落盘 `--runs` / `--json` 多轮评测摘要。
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
  const line = `${summary.probe}: runs=${summary.n} c=${summary.c} pass@1=${pct(summary.passAt1)} pass@${summary.k}=${pct(summary.passAtK)} pass^${summary.k}=${pct(summary.passPowerK)} CI95=[${pct(summary.ci95.low)},${pct(summary.ci95.high)}] triplet=${summary.triplet.model_snapshot_id}@${summary.triplet.pack_git_sha}/${summary.triplet.eval_set_sha}`
  if (summary.n > 1 || opts.jsonRequested) console.log(line)
  const target = opts.jsonPath ?? (opts.jsonRequested || summary.n > 1 ? opts.defaultJsonPath ?? null : null)
  if (target !== null) {
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, `${JSON.stringify(summary, null, 2)}\n`)
    console.log(`  JSON 摘要：${target}`)
  }
  return line
}
