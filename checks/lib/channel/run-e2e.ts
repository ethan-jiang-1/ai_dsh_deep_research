// run-e2e.ts — 无人值守跑完一次研究 run 的**纯判据**核心（keyless；CLI = tools/channel/run-e2e.ts）。
//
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
export const INSTANCE_RE = /^[a-z][a-z0-9-]{0,30}$/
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
export function basePortOf(name: string): number {
  let h = 0
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 100_000
  return 3200 + (h % 700)
}
export type RunE2ePortResult =
  | { readonly ok: true; readonly port: number }
  | { readonly ok: false; readonly reason: string }
export interface SelectRunE2ePortInput {
  readonly explicitPort?: number | null | undefined
  readonly livePort?: number | null | undefined
  readonly instance: string
  readonly listenersOn: (port: number) => readonly string[] | null
  readonly maxSteps?: number | undefined
}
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
export type WatchAction =
  | 'settle'
  | 'answer'
  | 'wake'
  | 'stop-timeout'
  | 'stop-regression'
  | 'stop-human'
  | 'continue'
export interface PlanAfterWatchInput {
  state: string | null
  wakeBudget: number
  deliveryCard?: boolean
  autoHitl2?: boolean
}
export interface WatchPlan {
  action: WatchAction
  reason: string
}
export function planAfterWatch({ state, wakeBudget, deliveryCard = false, autoHitl2 = false }: PlanAfterWatchInput): WatchPlan {
  switch (state) {
    case 'RUN-SETTLED':
      return { action: 'settle', reason: '绑定的 final 在场且回合收口' }
    case 'HITL-PENDING':
      if (deliveryCard && !autoHitl2) return { action: 'stop-human', reason: '交付审阅卡在等待人拍板（未开 --auto-hitl2）' }
      return { action: 'answer', reason: deliveryCard ? '交付卡：先跑 run 门再代答推荐档' : 'HITL 卡：代答推荐档' }
    case 'LOG-REGRESSION':
      return { action: 'stop-regression', reason: '日志丢尾，盘侧谓词失效（BUG-007 形态）' }
    case 'TIMEOUT':
      return wakeBudget > 0
        ? { action: 'wake', reason: '本轮无状态变化，发一次「继续」唤醒' }
        : { action: 'stop-timeout', reason: '唤醒预算耗尽，run 未收口' }
    default:
      return { action: 'continue', reason: '无法解析状态（继续下一轮，超预算后如实报未收口）' }
  }
}
export function exitCodeOf({ prereq = false, settled = false, gatesOk = false, needsHuman = false } = {}) {
  if (prereq) return 2
  if (needsHuman) return 1
  return settled && gatesOk ? 0 : 1
}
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
