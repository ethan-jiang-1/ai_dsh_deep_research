// run-accept-args.ts — run-accept 的纯参数前置判据（BUG-1216 / BUG-1217；keyless 可直测，不 spawn）。
//
// 两个曾静默的输入面：`--sessions` 缺值曾回退 $DSH_HOME/sessions 用错语料；
// `--repair --no-write` 曾先写盘再 exit 1。把判据抽成纯函数让回归能直测，同时 run-accept
// 入口只做打印 + exit 2。

/** 无值旗标闭集。 */
export const RUN_ACCEPT_KNOWN_FLAGS = ['--archive', '--repair', '--no-write', '--help'] as const

/** 带值选项闭集。 */
export const RUN_ACCEPT_KNOWN_OPTS = ['--sessions'] as const

/**
 * 校验 run-accept 的 argv（不含 node/script）。
 * @param argv - `process.argv.slice(2)`。
 * @returns 首个用法错误（人读、不含前缀）；null = 无参数错误。
 */
export function runAcceptArgProblem(argv: readonly string[]): string | null {
  const flags = new Set<string>(RUN_ACCEPT_KNOWN_FLAGS)
  const opts = new Set<string>(RUN_ACCEPT_KNOWN_OPTS)
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === undefined || !arg.startsWith('--')) continue
    if (flags.has(arg)) continue
    if (opts.has(arg)) {
      const value = argv[i + 1]
      if (value === undefined || value === '' || value.startsWith('--')) return `${arg} 需要一个值`
      i += 1
      continue
    }
    return `未知参数 ${arg}（支持 --sessions <dir> / --archive / --repair / --no-write）`
  }
  if (argv.includes('--repair') && argv.includes('--no-write')) {
    return '--repair 与 --no-write 互斥（--repair 会写 delivered.json / acceptance.md）'
  }
  return null
}
