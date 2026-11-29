// turn-shape.mjs — 会话回合形状的纯谓词（日志事件数组 → 布尔/计数）。
//
// 为什么单独成文件：`turnOpenOf` 同时服务两条线——
//   ① `shared/run-state.mjs`（run 观测面，经 tsx 读 pack .ts 折算，消费者 = watch-run / hitl-answer）；
//   ② `channel/rebuild-guard.mjs`（run-driver 在飞守卫，被 `node tools/channel/run-driver.mjs`
//      直接执行，**没有 tsx**）。
// 放在 run-state 里会把 pack .ts 的 import 闭包拖进 ②，把 run-driver 变成必须 tsx 才能跑；
// 各写一份又违反"同一判据一个家"。故本文件只持有这一个零依赖谓词，run-state 原样再导出。

/**
 * 回合是否仍开着（turn/start 多于 turn/end——run 还在跑）。
 * @param {any[]} events 已解析的会话事件（seq 序）。
 * @returns {boolean}
 */
export function turnOpenOf(events) {
  const starts = events.filter((j) => j?.type === 'turn/start').length
  const ends = events.filter((j) => j?.type === 'turn/end').length
  return starts > ends
}
