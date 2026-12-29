// client-load-select.ts — client-load 绑定会话的纯选择器（keyless 直测）。
//
// 意图对象 = **lead 根会话**的真实 run 渐进面；method-editor/method-coach 等非研究根即使写过
// drt_ 文件也不能当 run 会话（BUG-142：富 coach 会话被选中 → 状态页按 lead 事实判定假红）。

/** 选择器需要的最小候选面（调用方的候选对象可带更多字段，泛型原样返回）。 */
export interface SelectableSession {
  readonly agentPreset: string
  readonly eventCount: number
  readonly title: string
}

export const selectBoundSession = <T extends SelectableSession>(
  candidates: readonly T[],
  titleCounts: ReadonlyMap<string, number>,
  richFloor = 60,
): T | null => {
  const leads = candidates.filter(candidate => candidate.agentPreset === 'lead')
  const rich = leads.filter(candidate => candidate.eventCount >= richFloor)
  const pool = rich.length > 0 ? rich : leads
  if (pool.length === 0) return null
  const unique = pool.filter(candidate => titleCounts.get(candidate.title) === 1)
  return unique[0] ?? pool[0] ?? null
}
