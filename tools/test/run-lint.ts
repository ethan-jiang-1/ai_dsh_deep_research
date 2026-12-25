#!/usr/bin/env node
// run-lint.ts — 受限线程与 POSIX nice 10 的 oxlint 包装（pnpm lint:staged / pnpm lint:type-aware）。
// 消费 checks/lib/test-infra/worker-budget.ts 统一限制 `--threads` 与 Go `tsgolint` 的 `GOMAXPROCS`，
// 避免多仓并发 lint 抢占宿主、编辑器与浏览器。
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lowerProcessPriority, oxlintThreadBudget } from '../../checks/lib/test-infra/worker-budget.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const SHARED_TARGETS = ['checks', 'tools', 'probes', 'tests', 'mcp/src', 'mcp/tests'] as const
const PACK_SRC = 'packages/deep-research-pack/src'

function hasThreadsFlag(args: readonly string[]): boolean {
  return args.some(arg => arg === '--threads' || arg.startsWith('--threads='))
}

/** 显式 --threads=N 的 N；非法/缺席 → null（由预算值兜底）。 */
function threadsFlagValueOf(args: readonly string[]): number | null {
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

/** BUG-1202：GOMAXPROCS 只能在预算内，继承的高值/非法值不得绕过上限；有效且更小的值保留。 */
function gomaxprocsBudgetOf(env: NodeJS.ProcessEnv, threads: number): number {
  const raw = env.GOMAXPROCS?.trim()
  if (raw !== undefined && /^\d+$/.test(raw)) {
    const value = Number(raw)
    if (Number.isSafeInteger(value) && value >= 1) return Math.min(value, threads)
  }
  return threads
}

function runOxlint(args: readonly string[], env: NodeJS.ProcessEnv): number {
  const oxlintBin = join(ROOT, 'node_modules', 'oxlint', 'bin', 'oxlint')
  const useLocalBin = existsSync(oxlintBin)
  const command = useLocalBin ? process.execPath : 'pnpm'
  const cmdArgs = useLocalBin ? [oxlintBin, ...args] : ['exec', 'oxlint', ...args]
  const result = spawnSync(command, cmdArgs, { cwd: ROOT, stdio: 'inherit', env })
  if (result.error) {
    console.error(`run-lint: 启动 oxlint 失败：${result.error.message}`)
    return 1
  }
  return result.status ?? 1
}

function main(): void {
  const [mode, ...extraArgs] = process.argv.slice(2)
  if (mode !== 'staged' && mode !== 'type-aware') {
    console.error('run-lint: 用法：node tools/test/run-lint.ts <staged|type-aware> [extra oxlint args...]')
    process.exit(2)
  }

  lowerProcessPriority()
  const explicitThreads = hasThreadsFlag(extraArgs)

  if (mode === 'staged') {
    const threads = oxlintThreadBudget(process.env, undefined, 1)
    const threadPrefix = explicitThreads ? [] : [`--threads=${threads}`]
    const invocations: string[][] = [
      [...threadPrefix, '-c', '.oxlintrc.staged.json', PACK_SRC, ...extraArgs],
      [
        ...threadPrefix,
        '-c',
        '.oxlintrc.staged.json',
        '--report-unused-disable-directives-severity=error',
        ...SHARED_TARGETS,
        ...extraArgs,
      ],
    ]
    for (const cmdArgs of invocations) {
      const code = runOxlint(cmdArgs, process.env)
      if (code !== 0) process.exit(code)
    }
    return
  }

  // type-aware 模式下 Rust oxlint 与 Go tsgolint 并发，按 2 个引擎均分总预算并同步约束 GOMAXPROCS。
  const threads = oxlintThreadBudget(process.env, undefined, 2)
  const effectiveThreads = threadsFlagValueOf(extraArgs) ?? threads
  const threadPrefix = explicitThreads ? [] : [`--threads=${threads}`]
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GOMAXPROCS: String(gomaxprocsBudgetOf(process.env, effectiveThreads)),
  }
  const code = runOxlint(
    [
      ...threadPrefix,
      '-c',
      '.oxlintrc.json',
      '--report-unused-disable-directives-severity=error',
      PACK_SRC,
      ...SHARED_TARGETS,
      ...extraArgs,
    ],
    env,
  )
  process.exit(code)
}

main()
