// run-activity.ts — 研究 run 活性的唯一派生判据（watcher / HeaderPill / Sidebar 共用）。
//
// 旧模型在不同面各自拼 `turnOpen` / `sessionRunning` / `liveSubagents`：Lead 回合结束、
// 原生 worker 仍活跃时，watcher 已判 RUNNING，但侧栏/顶栏仍显示“未完成 · 点此继续”。
// 本模块把“谁在推进”收成一个 discriminated union；调用方只消费结果，不再各自猜。

export type RunActivity =
  | 'hitl'
  | 'reopened'
  | 'delivered'
  | 'stalled'
  | 'waiting-workers'
  | 'lead-running'
  | 'idle'

export interface RunActivityInput {
  readonly hitlPending?: boolean
  readonly reopened?: boolean
  readonly delivered?: boolean
  readonly stalled?: boolean
  readonly activeWorkers?: number
  readonly sessionRunning?: boolean
  readonly turnOpen?: boolean
}

/** 仅“仍在推进”的活性：HITL 等待人、已交付、真停摆都不算 live。 */
export function isLiveRunActivity(activity: RunActivity): boolean {
  return activity === 'reopened' || activity === 'waiting-workers' || activity === 'lead-running'
}

/** 活性优先级：人待决 → 重开 → 已交付 → 停摆 → 等队员 → Lead 回合 → 空闲。 */
export function runActivityOf(input: RunActivityInput): RunActivity {
  if (input.hitlPending === true) return 'hitl'
  if (input.reopened === true) return 'reopened'
  if (input.delivered === true) return 'delivered'
  if (input.stalled === true) return 'stalled'
  if ((input.activeWorkers ?? 0) > 0) return 'waiting-workers'
  if (input.sessionRunning === true || input.turnOpen === true) return 'lead-running'
  return 'idle'
}

/** 父会话的 subagentCatalog 中，子会话仍 running 的成员数。 */
export function activeWorkerCountOf(
  catalog: readonly { readonly id: string }[] | undefined,
  byId: Readonly<Record<string, { readonly running?: boolean } | undefined>> | undefined,
): number {
  if (catalog === undefined || catalog.length === 0 || byId === undefined) return 0
  let active = 0
  for (const entry of catalog) {
    if (byId[entry.id]?.running === true) active += 1
  }
  return active
}
