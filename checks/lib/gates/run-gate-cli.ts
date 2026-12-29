// run-gate-cli.ts —— run-gate CLI 壳的共享前言（参数 → 会话根 / run bundle，含 --latest 枚举与日志 reader）。
//
// 为什么存在（jscpd 实测 7 处克隆）：三个 run-gate 壳（evidence-audit / node-gate / silent-zone-audit）
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { listRuns } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { cliArgsOf } from '../shared/cli-entry.ts'
import { readZstdText } from '../shared/zstd-read.ts'
import { workspaceRoot } from '../shared/workspace-root.ts'
import { nodeRunSource } from './run-source-node.ts'
export type RunGateBucket = 'root' | 'archive' | 'abandoned'
export interface RunGateTarget {
  readonly sessionsRoot: string
  readonly bundleDir: string
}
export interface RunGateTargetOptions {
  readonly gate: string
  readonly root: string
  readonly argv: readonly string[]
  readonly usage: string
  readonly buckets?: readonly RunGateBucket[] | undefined
  readonly homeMismatchNote?: string | undefined
  /** 允许的布尔旗标（传入后未知 `--*` 旗标直接 exit 2，BUG-1149）。 */
  readonly knownFlags?: readonly string[] | undefined
}
export async function resolveRunGateTarget(options: RunGateTargetOptions): Promise<RunGateTarget> {
  const { gate, root, argv, usage } = options
  // 位置参数与带值选项分离（BUG-406）：--sessions 的值不得漏进 bundleArg；缺值 exit 2。
  const parsed = cliArgsOf(argv, { valueFlags: ['--sessions'], ...(options.knownFlags === undefined ? {} : { knownFlags: options.knownFlags }) })
  if (parsed.error !== null) {
    console.error(`${gate}: ${parsed.error}——用法 node checks/run-gates/${gate}.ts ${usage}`)
    process.exit(2)
  }
  const sessionsValue = parsed.values.get('--sessions')
  const repoHome = join(root, 'runtime', 'harness-home')
  const envHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
  if (sessionsValue === undefined && envHome !== null && envHome !== repoHome) {
    console.error(`${gate}: DSH_HOME=${envHome} 不是本仓 dev home（${repoHome}）——先 \`source tools/env.sh\`，或显式 --sessions <dir>${options.homeMismatchNote ?? ''}`)
    process.exit(2)
  }
  const sessionsRoot = sessionsValue !== undefined ? resolve(sessionsValue) : join(repoHome, 'sessions')
  const latest = argv.includes('--latest')
  const bundleArg = parsed.positionals[0]
  let bundleDir: string | null = null
  if (latest) {
    const ws = workspaceRoot({ argv, env: process.env, defaultRoot: join(root, 'research-workspace') }).root
    const runs = await listRuns(nodeRunSource(ws), { buckets: options.buckets ?? ['root', 'archive'] })
    if (runs.ok && runs.warnings !== undefined && runs.warnings.length > 0) {
      console.error(`${gate}: 无法枚举 run bundle（部分桶不可读：${runs.warnings.join('；')}）`)
      process.exit(2)
    }
    if (!runs.ok) {
      console.error(`${gate}: 无法枚举 run bundle（${runs.reason}${runs.detail === undefined ? '' : `：${runs.detail}`}）`)
      process.exit(2)
    }
    const newest = runs.value[0]
    bundleDir = newest === undefined ? null : join(ws, newest.dir)
  } else if (bundleArg !== undefined) {
    bundleDir = resolve(bundleArg)
  }
  if (bundleDir === null || !existsSync(bundleDir)) {
    console.error(`${gate}: 用法 node checks/run-gates/${gate}.ts <run-bundle-dir> | --latest（bundle 不存在）`)
    process.exit(2)
  }
  return { sessionsRoot, bundleDir }
}
export type SessionLogUnreadable = 'throw' | 'empty'
export interface SessionLogReaderOptions {
  readonly gate: string
  readonly onDecompressFailure: 'skip' | 'empty'
  readonly onUnreadable?: SessionLogUnreadable | undefined
}
export function createSessionLogReader(options: SessionLogReaderOptions): (path: string) => string | null {
  const { gate, onDecompressFailure, onUnreadable = 'throw' } = options
  return (path: string) => {
    if (!path.endsWith('.zstd')) {
      if (onUnreadable === 'empty') {
        try { return readFileSync(path, 'utf8') } catch { return '' }
      }
      return readFileSync(path, 'utf8')
    }
    const read = readZstdText(path)
    if (!read.ok) {
      console.error(onDecompressFailure === 'skip'
        ? `${gate}: 日志解压失败（跳过该文件，语料缺失偏红方向）：${path}`
        : `${gate}: 日志解压失败（按空语料继续，判据偏红方向）：${path}`)
      return onDecompressFailure === 'skip' ? null : ''
    }
    return read.text
  }
}
