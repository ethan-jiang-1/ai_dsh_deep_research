// startup-budget.ts — channel 启动预算的唯一纯判据（keyless）。
//
// 旧口径是覆盖 profile 重建 + web 启动 + handoff 的单一 120s 总超时；慢机/首次重建会在
// 重建尚未完成时被截断，重试才成功。这里改成“无进展空闲预算 + 总上限”：
//   - 只要启动日志仍有新输出（或 supervisor 回传进展），空闲计时重置；
//   - 连续 STARTUP_IDLE_MS 无进展才判 idle；
//   - 无论是否有进展，超过 STARTUP_MAX_MS 判 max，防止进程永久挂起。
// 判据纯函数，父驱动与子监督器共用同一口径；超时文案必须点名阶段与启动日志。

export const STARTUP_IDLE_MS = 120_000
export const STARTUP_MAX_MS = 15 * 60_000

export type StartupBudgetReason = 'idle' | 'max'

export interface StartupBudgetInput {
  readonly now: number
  readonly startedAt: number
  readonly lastProgressAt: number
  readonly idleMs?: number
  readonly maxMs?: number
}

export interface StartupBudgetVerdict {
  readonly timedOut: boolean
  readonly reason: StartupBudgetReason | null
  readonly idleForMs: number
  readonly elapsedMs: number
  readonly idleMs: number
  readonly maxMs: number
}

/** 启动预算判定：先判总上限，再判空闲；进展时间可晚于 startedAt。 */
export function startupBudgetVerdict(input: StartupBudgetInput): StartupBudgetVerdict {
  const idleMs = input.idleMs ?? STARTUP_IDLE_MS
  const maxMs = input.maxMs ?? STARTUP_MAX_MS
  const elapsedMs = Math.max(0, input.now - input.startedAt)
  const idleForMs = Math.max(0, input.now - input.lastProgressAt)
  if (elapsedMs >= maxMs) {
    return { timedOut: true, reason: 'max', idleForMs, elapsedMs, idleMs, maxMs }
  }
  if (idleForMs >= idleMs) {
    return { timedOut: true, reason: 'idle', idleForMs, elapsedMs, idleMs, maxMs }
  }
  return { timedOut: false, reason: null, idleForMs, elapsedMs, idleMs, maxMs }
}

/** 超时文案：阶段 + 已运行/无进展时长 + 启动日志；不把内部计时器名字泄漏给用户。 */
export function startupTimeoutReason(
  verdict: StartupBudgetVerdict,
  phase: string,
  logPath?: string,
): string {
  const seconds = (ms: number): string => String(Math.max(0, Math.round(ms / 1000)))
  const detail = verdict.reason === 'max'
    ? `超过总上限 ${seconds(verdict.maxMs)}s（已运行 ${seconds(verdict.elapsedMs)}s）`
    : `无进展 ${seconds(verdict.idleForMs)}s（已运行 ${seconds(verdict.elapsedMs)}s）`
  const log = logPath === undefined || logPath.trim() === '' ? '' : `；启动日志 ${logPath}`
  return `启动超时（phase=${phase}，${detail}）${log}`
}
