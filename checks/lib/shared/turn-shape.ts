// turn-shape.ts — 会话回合形状的纯谓词（日志事件数组 → 布尔/计数）。
//
// 为什么单独成文件：`turnOpenOf` 同时服务两条线——
//   ① `shared/run-state.ts`（run 观测面，经 tsx 读 pack .ts 折算，消费者 = watch-run / hitl-answer）；
//   ② `channel/rebuild-guard.ts`（run-driver 在飞守卫，被 `node tools/channel/run-driver.ts`
//      直接执行，**没有 tsx**）。
// 放在 run-state 里会把 pack .ts 的 import 闭包拖进 ②，把 run-driver 变成必须 tsx 才能跑；
// 各写一份又违反"同一判据一个家"。故本文件只持有这一个零依赖谓词，run-state 原样再导出。

/** 事件最小可读视图：JSONL 事件按 unknown 收口，这里只读 `type`。
 *  保留本件实现（不复用 canonical `isRecord`）：数组也按对象视图返回，canonical 把数组判为 false。 */
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null

/**
 * 回合是否仍开着（turn/start 多于 turn/end——run 还在跑）。
 * @param events 已解析的会话事件（seq 序）。
 */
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
