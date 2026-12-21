---
status: 已定性
opened: 2026-12-21
---

# 2026-12-21 classics 第二轮探索：从「上一批 33 个」的剩余面再抓 20+ P0/P1

> 状态：已定性
> 问题：消化 classics-dynamic（RE-31）与 classics-craft（RE-51）后，在 2026-12-20 第一轮 33 张（BUG-856–888）已全部修复、全量测试全绿的 HEAD 上，还有哪些 P0/P1 的静默做错 / 假绿 / 假红可被对抗性读合同 + 最小 PoC 抓住？第一轮的「预防资产」补了哪些面、还漏了哪些同类相邻形态？
> 消费者：用户 2026-12-21 直派「再来一轮，至少 20+ 个 P0/P1，直接报 bug，暂时别修」
> 产出的卡：BUG-889–BUG-909 共 21 张 P1（[活跃列表](../../bugs/README.md)）
> 结论：21 张 P1 命中集中在上一轮修复的**同族相邻形态**——`agent-preset/selected` durable 投影只修一半、Markdown 结构判据未过 mask、quick_factual 仍被围栏/模板占位触发、路径文本归一各写一份、v4 事件形状漂移、follow clean-end 只修两个消费者、finalMissing 只补几个投影点。
> 归档：—

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-21-charter-plan.md](2026-12-21-charter-plan.md) | 两份 classics 手册的消化结论 + 第一轮 charter 计划（假设 / 层 / oracle / 预算 / 停止条件 / 证据落点） | 2026-12-21 |
| [2026-12-21-round2-result.md](2026-12-21-round2-result.md) | 结果收口：21 张 P1 的分布、按 charter 的命中、空假设与证据落点 | 2026-12-21 |
