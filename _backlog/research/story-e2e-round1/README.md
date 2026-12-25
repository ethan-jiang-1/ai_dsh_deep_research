---
status: 已定性
opened: 2026-12-25
---

# story-e2e-round1：Story Charter 驱动的端到端探索第一轮

> 状态：已定性
> 问题：以用户旅程（Story Charter）为单位，用真浏览器 / 真入口走核心研究链路，能否找到 contract / 源码扫描没覆盖到的缺陷？发现能否按最低可见层下沉为 keyless 回归？
> 消费者：用户 2026-12-25 直派「Story Charter 端到端找 BUG」；`_backlog/bugs/README.md`（本轮新卡）
> 产出的卡：[BUG-1235](../../_archived/fixed_bugs/BUG-1235-showcase-readiness-contradiction.md)（P2 · e2e · 已修：C6 补 partial + cheap 守卫）
> 结论：SC-01/02/03 与 SC-04 的 deep 写盘+reload 读回、SC-06 已跑绿；SC-06 发现 **BUG-1235**（showcase-home 的 readiness.json PASS+unverified=1 自相矛盾 → 驾驶舱「审查未定」），同日自授权修复（C6 补 partial → unverified 0；showcase-fixture.spec 加 readiness 守卫）；SC-05 未跑。详见 [执行记录](2026-12-25-execution.md)。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-25-story-charters.md](2026-12-25-story-charters.md) | 5 条 Story Charter：前置状态 / 跨步动作 / 可见预期 / 领域真态 / 对抗变体 / 预算与停止 | 2026-12-25 |
| [2026-12-25-execution.md](2026-12-25-execution.md) | 执行记录：实跑、发现、分诊、下沉与未跑边界 | 2026-12-25 |
