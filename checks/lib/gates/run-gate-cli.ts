// run-gate-cli.ts —— run-gate CLI 壳的共享前言（参数 → 会话根 / run bundle，含 --latest 枚举与日志 reader）。
//
// 为什么存在（jscpd 实测 7 处克隆）：三个 run-gate 壳（evidence-audit / node-gate / silent-zone-audit）
// 曾各自抄同一段前言——`--sessions` 缺值 → 用法行 exit 2、继承的 DSH_HOME 指向别处 → 先自拒 exit 2、
// `--latest` 枚举失败 → exit 2、bundle 缺席 → 用法行 exit 2，外加一份 `.jsonl.zstd` 日志 reader。
// 本件只回答「审哪个 bundle、读哪个会话根」；判据仍住各壳（门禁语义一行不改）。
//
// 输出契约（**逐字保形**：gate 名是消息的一部分，改前缀等于改门禁契约）：
//   - `<gate>: <解析错误>——用法 node checks/run-gates/<gate>.ts <usage>`；
//   - `<gate>: DSH_HOME=<env> 不是本仓 dev home（<repo>）——先 \`source tools/env.sh\`，或显式 --sessions <dir>`
//     （可带各壳尾注——evidence-audit 的"不自作主张换 home"实测说明）；
//   - `<gate>: 无法枚举 run bundle（部分桶不可读：…）` / `<gate>: 无法枚举 run bundle（<reason>：<detail>）`；
//   - `<gate>: 用法 node checks/run-gates/<gate>.ts <run-bundle-dir> | --latest（bundle 不存在）`。
// 失败一律 exit 2（verdict 契约：用法/前置错 = 未跑，不是红）。
//
// 范围纪律：本件属 CLI 驱动面（process.exit 是退出码契约的一半），keyless 回归不直测——
// 目录枚举判据在 run-source-node / run-context 有直测，会话日志选择在 session-log 有直测。

import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { listRuns } from '../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import { cliArgsOf } from '../shared/cli-entry.ts'
import { readZstdText } from '../shared/zstd-read.ts'
import { workspaceRoot } from '../shared/workspace-root.ts'
import { nodeRunSource } from './run-source-node.ts'

/** `--latest` 枚举的桶（与 run-context 的 `Bucket` 同集；那边未导出该类型，这里按同一闭集声明）。 */
export type RunGateBucket = 'root' | 'archive' | 'abandoned'

/** 一个 run-gate 的解析结果：会话根与目标 bundle 都已绝对化，且 bundle 已验在场。 */
export interface RunGateTarget {
  /** 会话根（`--sessions` 显式值，或 `<repoHome>/sessions`）。 */
  readonly sessionsRoot: string
  /** 目标 run bundle 目录（绝对路径）。 */
  readonly bundleDir: string
}

/** `resolveRunGateTarget` 的入参。 */
export interface RunGateTargetOptions {
  /** 门禁名 = 诊断前缀（如 `node-gate`）。 */
  readonly gate: string
  /** 仓根（调用方按 `import.meta.url` 解析，绝不依赖 cwd）。 */
  readonly root: string
  /** `process.argv.slice(2)`。 */
  readonly argv: readonly string[]
  /** 解析错误行的用法后缀（`node checks/run-gates/<gate>.ts` 之后的部分，含尖括号占位）。 */
  readonly usage: string
  /** `--latest` 的枚举桶；缺省 `['root', 'archive']`（`_abandoned` 是停放桶，要审请显式点名）。 */
  readonly buckets?: readonly RunGateBucket[] | undefined
  /** 继承 `DSH_HOME` 不是本仓 dev home 时追加的消息尾注（缺省无）。 */
  readonly homeMismatchNote?: string | undefined
  /** 允许的布尔旗标（传入后未知 `--*` 旗标直接 exit 2，BUG-1149）。 */
  readonly knownFlags?: readonly string[] | undefined
}

/**
 * 解析 run-gate 的公共前言：`--sessions` 带值参数 → dev home 护栏 → `--latest` 枚举 / 位置参数 →
 * bundle 在场校验。失败打印诊断后 exit 2（未跑 ≠ 通过），成功返回绝对路径。
 * @param options 门禁名 / 仓根 / argv / 用法行 + 可选桶与尾注。
 * @returns 会话根与目标 bundle 目录。
 */
export async function resolveRunGateTarget(options: RunGateTargetOptions): Promise<RunGateTarget> {
  const { gate, root, argv, usage } = options
  // 位置参数与带值选项分离（BUG-406）：--sessions 的值不得漏进 bundleArg；缺值 exit 2。
  const parsed = cliArgsOf(argv, { valueFlags: ['--sessions'], ...(options.knownFlags === undefined ? {} : { knownFlags: options.knownFlags }) })
  if (parsed.error !== null) {
    console.error(`${gate}: ${parsed.error}——用法 node checks/run-gates/${gate}.ts ${usage}`)
    process.exit(2)
  }
  const sessionsValue = parsed.values.get('--sessions')
  // 会话根解析（2026-09-26 实测修复）：**不能盲信继承来的 DSH_HOME**。实测：在日用 GUI 的 shell 里
  // DSH_HOME 常已被设成 `~/.dsh`（日用 home），于是本脚本会去审计**另一个 home 的会话**——同一 bundle
  // 两次跑出 7/88 与 85/88（1807 vs 330 个日志文件），足以把好报告判成"伪造链接"。处置：默认锚定本仓
  // dev home；DSH_HOME 指向别处时**先自拒**（同 L1/L2 的 exit 2 纪律），要审别的 home 就显式 --sessions。
  const repoHome = join(root, 'runtime', 'harness-home')
  const envHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
  if (sessionsValue === undefined && envHome !== null && envHome !== repoHome) {
    console.error(`${gate}: DSH_HOME=${envHome} 不是本仓 dev home（${repoHome}）——先 \`source tools/env.sh\`，或显式 --sessions <dir>${options.homeMismatchNote ?? ''}`)
    process.exit(2)
  }
  const sessionsRoot = sessionsValue !== undefined ? resolve(sessionsValue) : join(repoHome, 'sessions')
  const latest = argv.includes('--latest')
  // 位置参数与带值选项分离后，bundle 只会是第一个位置参数（旗标与 --sessions 的值都已消费）。
  const bundleArg = parsed.positionals[0]
  let bundleDir: string | null = null
  if (latest) {
    // 枚举规则归 run-context；桶是显式参数（D28：根 / archive / _abandoned 都是操作桶，取哪些由壳定）。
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

/** 非 zstd 日志读失败契约：`throw` = 原样抛（readFileSync 语义）；`empty` = 吞成空语料。 */
export type SessionLogUnreadable = 'throw' | 'empty'

/** 会话日志 reader 的失败契约（zstd-read.ts 头注：失败语义刻意不收敛，由消费壳声明）。 */
export interface SessionLogReaderOptions {
  /** 诊断前缀（门禁名）。 */
  readonly gate: string
  /** `.jsonl.zstd` 解压失败：`skip` = 返回 null 跳过该文件（半份语料不得当全份）；`empty` = 返回 '' 按空语料继续。 */
  readonly onDecompressFailure: 'skip' | 'empty'
  /** 非 zstd 日志读失败（缺件/权限）：缺省 `throw`（readFileSync 原样抛）；`empty` = 吞成 '' 。 */
  readonly onUnreadable?: SessionLogUnreadable | undefined
}

/**
 * 造一个会话日志 reader：`.jsonl` 直读 / `.jsonl.zstd` 走 zstd CLI（多帧拼接 CLI 可解全帧）。
 * 解压失败先 stderr 报文件名、再按 `onDecompressFailure` 降级——红必须带线索是消费壳的 fail-loud
 * 最低义务；降级方向刻意保留在调用点（evidence-audit 跳过该文件，node-gate/silent-zone 按空语料继续）。
 * @param options 诊断前缀 + 两条失败契约。
 * @returns `(path) => 文本`；`skip` 契约下不可解压的文件返回 null。
 */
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
      // 本壳失败契约：跳过（null）或按空语料继续（''）——缺失都偏红方向，但红必须带线索。
      console.error(onDecompressFailure === 'skip'
        ? `${gate}: 日志解压失败（跳过该文件，语料缺失偏红方向）：${path}`
        : `${gate}: 日志解压失败（按空语料继续，判据偏红方向）：${path}`)
      return onDecompressFailure === 'skip' ? null : ''
    }
    return read.text
  }
}
