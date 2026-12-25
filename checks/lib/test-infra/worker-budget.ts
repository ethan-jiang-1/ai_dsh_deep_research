// worker-budget.ts — 多仓同机测试与 Lint 的 CPU worker/线程预算及 POSIX 让路调度（单一正本）。
//
// 仅依赖 `node:os`（零 child_process/网络）：可安全被 `vitest.config.ts`、`checks/verify/`（含无 node_modules 副本）
// 及 `tests/`（layering 五件套）直接引用。
// 预算公式：`max(1, min(4, floor(cores / 2)))`，留一半核给宿主、编辑器与浏览器；
// `DR_TEST_WORKERS` / `DR_LINT_THREADS` / `DR_TEST_NICE` 提供显式逃生门（`DR_TEST_NICE=0` 关闭降权）。
import { availableParallelism, getPriority, setPriority } from 'node:os'

/** 默认 fork/thread 池硬顶：单个 worker 可能再起子进程或并发引擎。 */
export const MAX_TEST_WORKERS = 4

/** POSIX 默认让路优先级（nice 10）；只在有竞争时让调度器优先服务宿主与浏览器。 */
export const DEFAULT_TEST_NICE = 10

/** 显式覆盖 Vitest worker / gates.e2e 并发上限的环境变量名。 */
export const TEST_WORKERS_ENV = 'DR_TEST_WORKERS'

/** 显式覆盖 oxlint `--threads`（及 `tsgolint` `GOMAXPROCS`）的环境变量名。 */
export const LINT_THREADS_ENV = 'DR_LINT_THREADS'

/** 显式覆盖 POSIX nice 值的环境变量名（`0` 表示关闭降权）。 */
export const TEST_NICE_ENV = 'DR_TEST_NICE'

/**
 * 解析正整数环境变量覆盖值；缺省、空白或非正整数字面量一律返回 `undefined` 并回落默认。
 * @param raw - 原始环境变量值。
 * @returns 合法的正安全整数，否则 `undefined`。
 */
export function parsePositiveIntOverride(raw: string | undefined): number | undefined {
  const trimmed = raw?.trim()
  if (trimmed === undefined || !/^\d+$/.test(trimmed)) return undefined
  const value = Number(trimmed)
  if (!Number.isSafeInteger(value) || value < 1) return undefined
  return value
}

/**
 * 计算 Vitest fork 池与默认并发任务上限：`max(1, min(4, floor(cores / 2)))`。
 * @param env - 环境变量映射（默认 `process.env`）。
 * @param parallelism - 逻辑 CPU 数（默认 `os.availableParallelism()`）。
 * @returns 至少为 1 的 worker 预算。
 */
export function vitestWorkerBudget(
  env: NodeJS.ProcessEnv = process.env,
  parallelism: number = availableParallelism(),
): number {
  const override = parsePositiveIntOverride(env[TEST_WORKERS_ENV])
  if (override !== undefined) return override
  const cores = Number.isFinite(parallelism) ? Math.max(1, Math.floor(parallelism)) : 1
  return Math.max(1, Math.min(MAX_TEST_WORKERS, Math.floor(cores / 2)))
}

/**
 * 计算单次 `oxlint` 调用的 `--threads` 预算，按并发进程/引擎数均分总预算。
 * @param env - 环境变量映射（默认 `process.env`）。
 * @param parallelism - 逻辑 CPU 数（默认 `os.availableParallelism()`）。
 * @param concurrentRuns - 同时并发的 lint 进程/引擎数（如 `pack-lint` 双进程或 `oxlint`+`tsgolint` 为 2）。
 * @returns 至少为 1 的线程预算。
 */
export function oxlintThreadBudget(
  env: NodeJS.ProcessEnv = process.env,
  parallelism: number = availableParallelism(),
  concurrentRuns: number = 1,
): number {
  const override = parsePositiveIntOverride(env[LINT_THREADS_ENV])
  if (override !== undefined) return override
  const total = vitestWorkerBudget(env, parallelism)
  const slots = Number.isFinite(concurrentRuns) ? Math.max(1, Math.floor(concurrentRuns)) : 1
  return Math.max(1, Math.floor(total / slots))
}

/**
 * 显式 `--threads=N` 的 N；非法/缺席 → null（由预算值兜底）。BUG-1202。
 * @param args - oxlint extra args。
 * @returns 正整数或 null。
 */
export function threadsFlagValueOf(args: readonly string[]): number | null {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]
    if (arg === undefined) continue
    if (arg === '--threads') {
      const value = Number(args[i + 1])
      if (Number.isSafeInteger(value) && value > 0) return value
    }
    if (arg.startsWith('--threads=')) {
      const value = Number(arg.slice('--threads='.length))
      if (Number.isSafeInteger(value) && value > 0) return value
    }
  }
  return null
}

/**
 * GOMAXPROCS 预算夹取：继承的高值/非法值不得绕过上限，有效且更小的值保留。BUG-1202。
 * @param env - 继承环境（读 GOMAXPROCS）。
 * @param threads - 已算出的线程预算。
 * @returns 1..threads 的 GOMAXPROCS。
 */
export function gomaxprocsBudgetOf(env: NodeJS.ProcessEnv, threads: number): number {
  const raw = env.GOMAXPROCS?.trim()
  if (raw !== undefined && /^\d+$/.test(raw)) {
    const value = Number(raw)
    if (Number.isSafeInteger(value) && value >= 1 && value <= threads) return value
  }
  return threads
}

/**
 * 解析目标 POSIX nice 值（1..19）；`DR_TEST_NICE=0` 显式关闭降权并返回 `null`。
 * @param env - 环境变量映射（默认 `process.env`）。
 * @param fallback - 未设置或值非法时的默认 nice 值。
 * @returns 目标 nice 值，或 `null`（关闭降权）。
 */
export function resolveTargetNice(
  env: NodeJS.ProcessEnv = process.env,
  fallback: number = DEFAULT_TEST_NICE,
): number | null {
  const base = Number.isFinite(fallback) ? Math.min(19, Math.max(1, Math.floor(fallback))) : DEFAULT_TEST_NICE
  const raw = env[TEST_NICE_ENV]?.trim()
  if (raw === '0') return null
  if (raw !== undefined && /^\d+$/.test(raw)) {
    const value = Number(raw)
    if (Number.isSafeInteger(value) && value >= 1 && value <= 19) return value
  }
  return base
}

/** `lowerProcessPriority` 可注入选项（测试隔离与平台/优先级覆写）。 */
export interface LowerPriorityOptions {
  readonly targetNice?: number | undefined
  readonly platform?: NodeJS.Platform | undefined
  readonly env?: NodeJS.ProcessEnv | undefined
  readonly getPriority?: ((pid?: number) => number) | undefined
  readonly setPriority?: ((pid: number, priority: number) => void) | undefined
}

/** `lowerProcessPriority` 执行结果。 */
export interface LowerPriorityResult {
  readonly applied: boolean
  readonly priority: number | null
  readonly target: number | null
}

/**
 * 在 POSIX 上单调降低当前进程优先级（子进程自动继承 nice）；Windows、关闭开关或受限环境均安全跳过。
 * @param opts - 可选目标 nice、平台、环境变量与优先级读写函数。
 * @returns 是否实际调整、当前优先级与目标值。
 */
export function lowerProcessPriority(opts: LowerPriorityOptions = {}): LowerPriorityResult {
  const platform = opts.platform ?? process.platform
  if (platform === 'win32') return { applied: false, priority: null, target: null }
  const target = resolveTargetNice(opts.env ?? process.env, opts.targetNice ?? DEFAULT_TEST_NICE)
  if (target === null) return { applied: false, priority: null, target: null }
  const readPrio = opts.getPriority ?? getPriority
  const writePrio = opts.setPriority ?? setPriority
  let current: number | null = null
  try {
    current = readPrio(0)
    // 单调护栏：已处于目标值或更温和优先级时绝不尝试提权（避免触发 EACCES）。
    if (current >= target) return { applied: false, priority: current, target }
    writePrio(0, target)
    return { applied: true, priority: target, target }
  } catch {
    /* @silent-catch: 受限容器或沙箱拒绝 setpriority 时安全降级，仅依赖 worker/线程上限 */
    return { applied: false, priority: current, target }
  }
}

/**
 * 生成可打印/落盘的 worker 预算与优先级诊断行。
 * @param budget - 已解析的 Vitest `maxWorkers`。
 * @param parallelism - 逻辑 CPU 数（默认 `os.availableParallelism()`）。
 * @param nice - 生效的 POSIX nice 值（未知或关闭传 `null`）。
 * @returns 单行诊断摘要。
 */
export function formatWorkerBudgetNotice(
  budget: number,
  parallelism: number = availableParallelism(),
  nice: number | null = null,
): string {
  const nicePart = nice !== null ? `; nice=${nice}` : ''
  return `test: vitest maxWorkers=${budget} (availableParallelism=${parallelism}; ${TEST_WORKERS_ENV} overrides${nicePart})`
}
