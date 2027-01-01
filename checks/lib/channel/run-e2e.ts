// run-e2e.ts — 无人值守跑完一次研究 run 的**纯判据**核心（keyless；CLI = tools/channel/run-e2e.ts）。
//
// 为什么存在（2026-12-01，用户直派：「端到端手段要顺溜，能借鉴 vendor/dsh 的内化进仓」）：
// 起通道 → 建会话 → 盯场 → HITL 代答 → 收口取证这条环，此前只有 guides/run-ops.md 的散文
// 与四支彼此不认识的脚本（run-driver / run-kickoff / watch-run / hitl-answer）。代理每跑一次
// 都要现场拼 env、读 web.log、手写循环——本件把「下一步该做什么」与「出口怎么算」抽成纯函数，
// CLI 只负责驱动。参照 vendor/dsh 的三条做法：进程由单一 owner 启停（`scripts/dev-web.ts`）、
// 结论只认盘侧事实（`docs/testing.md` verify the world）、未跑与红分开（exit 2）。
//
// 边界：本件不判 run 质量（那是 node-gate / evidence-audit）；只决定驱动策略与退出码。

import { existsSync } from 'node:fs'
import { join } from 'node:path'

/**
 * 目标 home 的凭据文件是否需要从既有 dev home 重新预置（BUG-510 续）：
 * 不存在，或存在但没有 `refs:` 段（DSH 在无凭据首次 boot 时会自己写一个空壳文件——
 * 只按"文件存在"判断会让新实例永远拿不到 key，实测两轮 TIMEOUT 后才炸 no API key）。
 * @param {string | null} text
 * @returns {boolean}
 */
export function shouldProvisionCredentials(text: string | null | undefined): boolean {
  if (typeof text !== 'string') return true
  const normalized = text.replace(/\r\n?/g, '\n')
  return !/^refs:[ \t]*(?:\n[ \t]+[^\s#][^\n]*)+/m.test(normalized)
}

/** 实例名：小写字母开头，字母数字与连字符；同时是 home/state/workspace 的目录名。 */
export const INSTANCE_RE = /^[a-z][a-z0-9-]{0,30}$/

/**
 * 实例根下的四件套路径（home / state / workspace / 证据目录）。
 * @param {{ root: string, name: string }} input
 * @returns {{ home: string, state: string, workspace: string, runs: string }}
 */
export function instancePaths({ root, name }: { root: string; name: string }): {
  home: string
  state: string
  workspace: string
  runs: string
} {
  if (typeof name !== 'string' || !INSTANCE_RE.test(name)) {
    throw new Error(`instance 名必须匹配 ${INSTANCE_RE}（收到 ${JSON.stringify(name)}）`)
  }
  const base = `${root}/runtime/instances/${name}`
  return { home: `${base}/home`, state: `${base}/state`, workspace: `${base}/workspace`, runs: `${base}/runs` }
}

/**
 * 实例缺省端口：名字哈希落到 3200–3899（避开 3080 开发 GUI / 3083 默认通道 / 3101–3137 冒烟段）。
 * 冲突由 CLI 用 `listenersOn` 递增规避——纯函数只给起点。
 * @param {string} name
 */
export function basePortOf(name: string): number {
  let h = 0
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 100_000
  return 3200 + (h % 700)
}

/** `selectRunE2ePort` 的返回值（`null` 探测一律 fail-closed，避免把 `lsof` 缺席误当端口空闲）。 */
export type RunE2ePortResult =
  | { readonly ok: true; readonly port: number }
  | { readonly ok: false; readonly reason: string }

/** `selectRunE2ePort` 的输入参数。 */
export interface SelectRunE2ePortInput {
  readonly explicitPort?: number | null | undefined
  readonly livePort?: number | null | undefined
  readonly instance: string
  readonly listenersOn: (port: number) => readonly string[] | null
  readonly maxSteps?: number | undefined
}

/**
 * 解析并探测 `run-e2e` 使用的端口：显式 `--port` 直接使用；否则若已记录活通道监听中则复用，
 * 否则从 `basePortOf(instance)` 起顺延寻找空闲端口；若 `listenersOn` 返回 `null` 则 fail-closed 拒跑。
 */
export function selectRunE2ePort({
  explicitPort = null,
  livePort = null,
  instance,
  listenersOn,
  maxSteps = 20,
}: SelectRunE2ePortInput): RunE2ePortResult {
  if (explicitPort !== null) return { ok: true, port: explicitPort }
  if (livePort !== null) {
    const liveListeners = listenersOn(livePort)
    if (liveListeners === null) {
      return { ok: false, reason: `lsof 不可用，无法确认端口 ${livePort} 状态（fail-closed）` }
    }
    if (liveListeners.length > 0) return { ok: true, port: livePort }
  }
  const base = basePortOf(instance)
  for (let i = 0; i <= maxSteps; i += 1) {
    const candidate = base + i
    const listeners = listenersOn(candidate)
    if (listeners === null) {
      return { ok: false, reason: `lsof 不可用，无法确认端口 ${candidate} 状态（fail-closed）` }
    }
    if (listeners.length === 0) return { ok: true, port: candidate }
  }
  return { ok: false, reason: `从 ${base} 起顺延 ${maxSteps} 个端口均被占用` }
}

/** 盯场结束后的下一动作（CLI 只执行返回值）。 */
export type WatchAction =
  | 'settle'
  | 'answer'
  | 'wake'
  | 'stop-timeout'
  | 'stop-regression'
  | 'stop-human'
  | 'continue'

/** 盯场判据的入参。 */
export interface PlanAfterWatchInput {
  state: string | null
  wakeBudget: number
  deliveryCard?: boolean
  autoHitl2?: boolean
}

/** 盯场结论（action + 人读理由）。 */
export interface WatchPlan {
  action: WatchAction
  reason: string
}

/** run-e2e 交付门的固定顺序：先写 audit.md，再让 node-gate 读它，最后静默区审计。 */
export interface RunGateSpec {
  readonly name: 'evidence-audit' | 'node-gate' | 'silent-zone-audit'
  readonly script: string
  readonly args: readonly string[]
}

/**
 * 交付门命令的单一顺序正本。`evidence-audit --write` 必须最先：node-gate 门 A 要求
 * audit.md 在场，先跑 node-gate 会把干净证据链误判成红；silent-zone 最后只读。
 */
export function runGateSpecsOf(bundleDir: string, sessionsDir: string): readonly RunGateSpec[] {
  return [
    { name: 'evidence-audit', script: 'checks/run-gates/evidence-audit.ts', args: [bundleDir, '--sessions', sessionsDir, '--write'] },
    { name: 'node-gate', script: 'checks/run-gates/node-gate.ts', args: [bundleDir, '--sessions', sessionsDir] },
    { name: 'silent-zone-audit', script: 'checks/run-gates/silent-zone-audit.ts', args: [bundleDir, '--sessions', sessionsDir] },
  ]
}

/** HITL2 拍板前可判定的 node-gate 子集；②/③/④/A/C 是拍板后/交付后判据，不能要求此刻全绿。 */
export type PreHitl2GateKey = 'hitlAsk' | 'leads' | 'findings' | 'topics' | 'plan' | 'degeneration'

/** 拍板前 node-gate 子集里仍非 PASS/N/A/PRE-CONTRACT 的门（RED/UNATTESTED/未知都阻断）。 */
export function preHitl2GateBlockers(
  gates: Readonly<Record<PreHitl2GateKey, { readonly status?: string }>>,
): PreHitl2GateKey[] {
  const allowed = new Set(['PASS', 'N/A', 'PRE-CONTRACT'])
  return (['hitlAsk', 'leads', 'findings', 'topics', 'plan', 'degeneration'] as const)
    .filter(key => !allowed.has(gates[key].status ?? ''))
}

/** 拍板前只跑可判定的两项（evidence-audit --write / silent-zone）；完整 node-gate 留到交付后。 */
export function preHitl2GateSpecsOf(bundleDir: string, sessionsDir: string): readonly RunGateSpec[] {
  return runGateSpecsOf(bundleDir, sessionsDir).filter(spec => spec.name !== 'node-gate')
}

/** 收口门判据：显式跳过、无 bundle、零门执行或任一非 0 都不算绿（未跑 ≠ 通过）。 */
export function gatesGreenOf({
  gates,
  noGates = false,
  bundlePresent = true,
}: {
  gates: Readonly<Record<string, number | null>>
  noGates?: boolean
  bundlePresent?: boolean
}): boolean {
  if (noGates || !bundlePresent) return false
  const values = Object.values(gates)
  return values.length > 0 && values.every(value => value === 0)
}

/**
 * 交付卡的自动代答执行闸：只有拍板前门全绿、未跳过、有绑定 bundle 才调用 answer。
 * 返回 answered/stopped，调用方据此决定是否 needsHuman；answer 是唯一实际代答入口。
 */
export function answerDeliveryAfterPreGates({
  preGatesOk,
  noGates = false,
  bundlePresent = true,
  answer,
}: {
  preGatesOk: boolean
  noGates?: boolean
  bundlePresent?: boolean
  answer: () => void
}): 'answered' | 'stopped' {
  if (!preGatesOk || noGates || !bundlePresent) return 'stopped'
  answer()
  return 'answered'
}

/**
 * 一轮盯场结束后该做什么（纯判据；CLI 只执行返回值）。
 *
 * `wake` = 发一次「继续」唤醒（预算有限，避免把停摆当正常）；`stop-timeout` = 预算耗尽，
 * 如实报「未收口」（exit 1 而非 2：run 起了但没跑到交付）；`stop-human` = 交付卡需要人拍板
 * 而本进程不许代签（`--auto-hitl2` 未开）。
 */
export function planAfterWatch({ state, wakeBudget, deliveryCard = false, autoHitl2 = false }: PlanAfterWatchInput): WatchPlan {
  switch (state) {
    case 'RUN-SETTLED':
      return { action: 'settle', reason: '绑定的 final 在场且回合收口' }
    case 'HITL-PENDING':
      if (deliveryCard && !autoHitl2) return { action: 'stop-human', reason: '交付审阅卡在等待人拍板（未开 --auto-hitl2）' }
      return { action: 'answer', reason: deliveryCard ? '交付卡：先跑 run 门再代答推荐档' : 'HITL 卡：代答推荐档' }
    case 'LOG-REGRESSION':
      return { action: 'stop-regression', reason: '日志丢尾，盘侧谓词失效（BUG-007 形态）' }
    case 'RUNNING':
      return { action: 'continue', reason: '观察窗到点仍在跑（turnOpen 且未 stall）——不唤醒，继续下一轮' }
    case 'UNREADABLE':
      return { action: 'continue', reason: '会话日志不可读——不猜也不唤醒，继续下一轮（到预算仍不齐则如实未收口）' }
    case 'TIMEOUT':
      return wakeBudget > 0
        ? { action: 'wake', reason: '本轮无状态变化，发一次「继续」唤醒' }
        : { action: 'stop-timeout', reason: '唤醒预算耗尽，run 未收口' }
    default:
      return { action: 'continue', reason: '无法解析状态（继续下一轮，超预算后如实报未收口）' }
  }
}

/**
 * 退出码三态（0 绿 / 1 红 / 2 未跑）：`prereq` = 前置缺席（无凭据、通道未起、产物缺失），
 * 与「跑了但没绿」严格分开——未跑 ≠ 通过。
 * @param {{ prereq?: boolean, settled?: boolean, gatesOk?: boolean, needsHuman?: boolean }} input
 */
export function exitCodeOf({ prereq = false, settled = false, gatesOk = false, needsHuman = false } = {}) {
  if (prereq) return 2
  if (needsHuman) return 1
  return settled && gatesOk ? 0 : 1
}

/**
 * 从 WATCH 输出里取状态行（`STATE: XXX`；取最后一条——多轮日志拼接时以最新为准）。
 * @param {string} output
 * @returns {string | null}
 */
export function parseWatchState(output: string): string | null {
  const matches = [...output.matchAll(/^STATE:\s*([A-Z-]+)/gm)]
  const last = matches[matches.length - 1]
  return last === undefined ? null : last[1] ?? null
}


/**
 * 新实例的凭据来源（BUG-510）：`runtime/instances/<name>/home` 是全新目录，没有
 * `.credentials.yaml`——不预置就会在第一次模型调用时炸 `no API key`，而且是在烧了 TUI
 * 与几轮盯场之后。凭据不是本工具的财产（永不自造），只从**开发 home**复制：
 * 候选序 = `DSH_DEV_HOME` → 仓内 `runtime/harness-home`。
 *
 * **绝不读 ambient `DSH_HOME`**：会话里的 DSH_HOME 常是日用平台 home（`~/.dsh`），
 * 从那里拿 key 等于把开发外的凭据拉进隔离实例（实测 2026-12-01 抓到）。双 home 隔离
 * 是仓级红线（AGENTS §硬红线 2），本函数只认开发 home。
 *
 * @param input.env 注入的进程 env（只读）；input.root 仓根；input.exists 存在性检查（测试注入）。
 * @returns {string | null} 可复制的凭据文件路径；null = 没有可用来源（调用方应 exit 2，不硬跑）
 */
export function credentialSourceOf({ env = {}, root, exists = existsSync }: {
  env?: Record<string, string | undefined>
  root: string
  exists?: (path: string) => boolean
}) {
  for (const home of [env.DSH_DEV_HOME, join(root, 'runtime', 'harness-home')]) {
    if (typeof home !== 'string' || home === '') continue
    const file = join(home, '.credentials.yaml')
    if (exists(file)) return file
  }
  return null
}
