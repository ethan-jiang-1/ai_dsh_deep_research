// cli-entry.ts — 共享 CLI 入口判定（symlink-safe）。
//
// 为什么：macOS `/tmp` → `/private/tmp`；按字面路径或 `resolve()` 比较会让
// `main()` 在 symlink checkout 下静默不执行（bootstrap 误报、dev 工具假绿）。
// realpath 归一后比较同一文件；`argv1` 缺省取 `process.argv[1]`。
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** `import.meta.url` 是否就是 CLI 入口脚本（`argv1` 缺省取 `process.argv[1]`）。 */
export function isMain(metaUrl: string, argv1: string | undefined = process.argv[1]): boolean {
  if (argv1 === undefined) return false
  try {
    return realpathSync(fileURLToPath(metaUrl)) === realpathSync(argv1)
  } catch {
    return false
  }
}

/** `cliArgsOf` 解析结果：位置参数 + 带值选项（保持原序）。 */
export interface CliArgs {
  positionals: string[]
  values: Map<string, string>
  error: string | null
}

/**
 * CLI 参数解析（共享正本）：把 `argv`（已去掉 node/script）拆成位置参数 + 带值选项。
 *
 * 为什么需要（BUG-406）：三个 run-gate 壳各自手写 `--sessions` 过滤——`argv.find((a) => !a.startsWith('--'))`
 * 会把选项的**值**当位置参数（`--sessions tmp/sess` 传相对路径时更明显：`resolve()` 后与 raw argv
 * 不相等，比较守卫放空），于是真 bundle 被忽略、门禁对会话目录全落 N/A 假绿；缺值时
 * `resolve(undefined)` 还会抛未捕获 TypeError 而不是 exit 2。
 *
 * 口径：`valueFlags` 里的选项消费下一个 token 作值（值缺失、或值本身以 `--` 开头 = 结构化错误，
 * fail-loud 优于猜）；其余 `--flag` 只作开关；剩下的是位置参数，保持原序。
 * @param argv `process.argv.slice(2)`。
 * @param options 需要取值的选项（如 `['--sessions']`）。
 * @returns 位置参数 + 带值选项表 + 结构化错误（null = 无错）。
 */
export function cliArgsOf(
  argv: readonly string[],
  { valueFlags = [], knownFlags }: { readonly valueFlags?: readonly string[] | undefined; readonly knownFlags?: readonly string[] | undefined } = {},
): CliArgs {
  const list = Array.isArray(argv) ? argv.filter(item => typeof item === 'string') : []
  const positionals: string[] = []
  const values = new Map<string, string>()
  for (let i = 0; i < list.length; i += 1) {
    const arg = list[i]
    if (arg === undefined) continue
    if (arg.startsWith('--') && arg.includes('=')) {
      const eq = arg.indexOf('=')
      const flag = arg.slice(0, eq)
      const val = arg.slice(eq + 1)
      if (valueFlags.includes(flag)) {
        if (val === '') return { positionals: [], values, error: `${flag} 需要一个值（收到 空）` }
        values.set(flag, val)
        continue
      }
      if (knownFlags !== undefined && !knownFlags.includes(flag)) {
        return { positionals: [], values, error: `未知选项 ${flag}` }
      }
      continue
    }
    if (valueFlags.includes(arg)) {
      const value = list[i + 1]
      if (value === undefined || value.startsWith('--')) {
        return { positionals: [], values, error: `${arg} 需要一个值（收到 ${value === undefined ? '空' : value}）` }
      }
      values.set(arg, value)
      i += 1
      continue
    }
    if (arg.startsWith('--')) {
      if (knownFlags !== undefined && !knownFlags.includes(arg)) {
        return { positionals: [], values, error: `未知选项 ${arg}` }
      }
      continue
    }
    positionals.push(arg)
  }
  return { positionals, values, error: null }
}

/** 带 fallback 的读取：命中 `--name value` / `--name=value` → string；否则原样返回 fallback。 */
export function readCliFlag<T extends string | null | undefined>(
  argv: readonly string[],
  name: string,
  fallback: T,
): string | T
/** 无 fallback 的读取：未命中 → undefined。 */
export function readCliFlag(argv: readonly string[], name: string): string | undefined
/**
 * 单项 CLI 选项读取（统一 `--name value` 与 `--name=value`，避免把 `--` 下一个开关吞作值）。
 * @param argv 参数表（已去掉 node/script）。
 * @param name 选项名（可带或不带 `--`）。
 * @param fallback 未命中时的返回值。
 */
export function readCliFlag<T extends string | null | undefined>(
  argv: readonly string[],
  name: string,
  fallback?: T,
): string | T | undefined {
  const key = name.startsWith('--') ? name : `--${name}`
  const list: readonly unknown[] = Array.isArray(argv) ? argv : []
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i]
    if (typeof item !== 'string') continue
    if (item.startsWith(`${key}=`)) return item.slice(key.length + 1)
    if (item === key) {
      const next = list[i + 1]
      return typeof next === 'string' && !next.startsWith('--') ? next : fallback
    }
  }
  return fallback
}

/** `argv` 里是否有该开关（`--name` 或 `--name=...` 都算）。 */
export function hasCliFlag(argv: readonly string[], name: string): boolean {
  const key = name.startsWith('--') ? name : `--${name}`
  return Array.isArray(argv) && argv.some(item => item === key || (typeof item === 'string' && item.startsWith(`${key}=`)))
}

/** 带 fallback 的读取：命中 `--name value` / `--name=value` → string；否则原样返回 fallback。 */
export function argvValue<T extends string | null | undefined>(name: string, fallback: T): string | T
/** 无 fallback 的读取：未命中 → undefined。 */
export function argvValue(name: string): string | undefined
/**
 * 从 `process.argv` 读一个 CLI 选项值（脚本面唯一正本；`--name value` 与 `--name=value` 两种写法都认）。
 *
 * 为什么（jscpd 克隆族收口）：探针/冒烟/录制入口各自抄了 `process.argv.indexOf(\`--${name}\`)` 的
 * `arg` / `opt` / `optOr` / `argOf`（20+ 份副本），语义逐份漂移——有的末尾无值回落 fallback、
 * 有的把 undefined 当值返回，有的只认 `--name value`。副本漂移的后果是**同一选项在不同入口读到
 * 不同的值**（静默错配置），所以收成一份。调用点只留 import，不再就地抄。
 *
 * 口径（改这里 = 改全部脚本入口的选项语义，先想清楚）：
 * - 命中 `--name=<value>` → `<value>`（空串也算给定值，原样返回）。
 * - 命中 `--name` 且**下一个 token 在场** → 原样返回该 token（不按 `--` 前缀过滤：既有
 *   `indexOf` 版把任何下一 token 当值，正本保持该行为；值是否合法由调用点自己判）。
 * - 未命中，或命中但已到 `argv` 末尾（值缺席）→ 原样返回 fallback（省略 = `undefined`）。
 *   fallback 不做归一：`undefined` / `null` / `''` 三态按调用点原样透传（有些调用点靠它区分
 *   "未指定"与"指定为空"）。
 * @param name 选项名（可带或不带 `--`）。
 * @param fallback 未命中时的返回值。
 */
export function argvValue<T extends string | null | undefined>(name: string, fallback?: T): string | T | undefined {
  const key = name.startsWith('--') ? name : `--${name}`
  const argv: readonly string[] = process.argv
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i]
    if (typeof item !== 'string') continue
    if (item.startsWith(`${key}=`)) return item.slice(key.length + 1)
    if (item !== key) continue
    const next = argv[i + 1]
    return typeof next === 'string' ? next : fallback
  }
  return fallback
}

/** `session/create` 返回的会话 id（历史两种形态：`id` / `sessionId`；非字符串 = null）。 */
export function sessionIdOfCreated(value: unknown): string | null {
  const record = typeof value === 'object' && value !== null ? value as Record<string, unknown> : null
  const id = record?.['id']
  if (typeof id === 'string') return id
  const sessionId = record?.['sessionId']
  return typeof sessionId === 'string' ? sessionId : null
}
