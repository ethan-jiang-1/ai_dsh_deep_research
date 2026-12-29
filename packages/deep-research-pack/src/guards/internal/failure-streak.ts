/**
 * failure-streak.ts — 按 Agent（WeakMap）隔离的连续工具失败追踪器与守卫/取消错误分类（keyless 纯函数）。
 */

/** 默认 workflow 总 wall-clock 预算（`tools/execute` 包装；可由调用方注入更小值用于测试）。 */
export const DEFAULT_WORKFLOW_TIMEOUT_MS = 600_000

/** 连续工具失败的告警/熔断阈值（非同参失败统一计数；guard 自身拒绝不计数）。 */
export const FAILURE_STREAK_WARN_AT = 4
export const FAILURE_STREAK_BLOCK_AT = 8

/** 工具失败熔断状态快照。 */
export interface ToolFailureStreakSnapshot {
  readonly count: number
  readonly level: 'none' | 'warn' | 'block'
  readonly blocked: boolean
}

/** 识别本包自己的单调守卫错误（不得把守卫拒绝计入连败，避免自锁）。 */
export function isDeepResearchGuardError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const name: unknown = Reflect.get(error, 'name')
  if (name === 'DeepResearchGuardError') return true
  const info: unknown = Reflect.get(error, 'info')
  if (typeof info !== 'object' || info === null) return false
  return Reflect.get(info, 'name') === 'DeepResearchGuardError'
}

const ABORT_ERROR_CODES = new Set(['ABORTED', 'TOOL_ABORTED_BEFORE_DISPATCH'])

/**
 * 识别 caller abort / 取消类结果（BUG-853）：
 * 用户/父代理取消导致的 `AbortError` 或 `TOOL_ABORTED_BEFORE_DISPATCH` 不是工具执行失败，
 * 绝不得计入连败计数；而 `WorkflowTimeoutError` 属于真实工具超时失败，仍照常计入。
 */
export function isAbortToolError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const name: unknown = Reflect.get(error, 'name')
  const code: unknown = Reflect.get(error, 'code')
  if (name === 'AbortError' || (typeof code === 'string' && ABORT_ERROR_CODES.has(code))) return true
  const info: unknown = Reflect.get(error, 'info')
  if (typeof info !== 'object' || info === null) return false
  const infoName: unknown = Reflect.get(info, 'name')
  const infoCode: unknown = Reflect.get(info, 'code')
  return infoName === 'AbortError' || (typeof infoCode === 'string' && ABORT_ERROR_CODES.has(infoCode))
}

/**
 * 按 Agent（WeakMap）隔离的连续工具失败追踪器：成功/人类消息清零，warn=4/block=8。
 * 仅统计真实工具失败；守卫自身拒绝与 caller abort 类取消（BUG-853）不计数。
 */
export class ToolFailureStreakTracker {
  private readonly streaks = new WeakMap<object, number>()

  constructor(
    private readonly warnAt: number = FAILURE_STREAK_WARN_AT,
    private readonly blockAt: number = FAILURE_STREAK_BLOCK_AT,
  ) {}

  /** 当前计数（无记录 = 0）。 */
  countOf(agent: object | undefined): number {
    if (agent === undefined) return 0
    return this.streaks.get(agent) ?? 0
  }

  /** 记录一次工具失败；guard 自身错误与 caller abort 原样返回当前状态、不递增。 */
  recordFailure(agent: object | undefined, error: unknown): ToolFailureStreakSnapshot {
    if (agent === undefined) return this.snapshotOf(0)
    if (isDeepResearchGuardError(error) || isAbortToolError(error)) return this.snapshotOf(this.countOf(agent))
    const next = this.countOf(agent) + 1
    this.streaks.set(agent, next)
    return this.snapshotOf(next)
  }

  /** 恢复连败计数至至少 minCount（取 max(current, minCount)，无条件不受 guard/abort 忽略规则影响，BUG-1109）。 */
  restoreAtLeast(agent: object | undefined, minCount: number): void {
    if (agent === undefined || !Number.isSafeInteger(minCount) || minCount <= 0) return
    const current = this.countOf(agent)
    if (minCount > current) this.streaks.set(agent, minCount)
  }

  /** 成功调用清零。 */
  recordSuccess(agent: object | undefined): void {
    this.reset(agent)
  }

  /** 人类消息/会话重置清零。 */
  reset(agent: object | undefined): void {
    if (agent !== undefined) this.streaks.delete(agent)
  }

  private snapshotOf(count: number): ToolFailureStreakSnapshot {
    const level = count >= this.blockAt ? 'block' : count >= this.warnAt ? 'warn' : 'none'
    return { count, level, blocked: count >= this.blockAt }
  }
}
