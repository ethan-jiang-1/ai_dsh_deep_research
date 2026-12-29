// turn-shape.ts — 会话回合形状的纯谓词（日志事件数组 → 布尔/计数）。
//
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
export function turnOpenOf(events: readonly unknown[]): boolean {
  let starts = 0
  let ends = 0
  for (const event of events) {
    const record = asRecord(event)
    if (record?.type === 'turn/start') starts += 1
    if (record?.type === 'turn/end') ends += 1
  }
  return starts > ends
}
