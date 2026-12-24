---
status: 已定性
opened: 2026-12-23
---

# Agentic 缺陷预防：从反复捕获到减少逃逸

> 状态：已定性（2026-12-23；证据经独立历史、控制与反向审阅，试点执行进度见 issue）
> 问题：现有缺陷发现和预防体系为何仍有漏网，参考材料中哪些方法适合本仓，如何用证据检验候选改进？
> 消费者：[缺陷预防链 issue](../../settled_issues/2026-12-23-agentic-defect-prevention.md)。
> 产出的卡：[缺陷预防链 issue](../../settled_issues/2026-12-23-agentic-defect-prevention.md)。
> 结论：先核验真实入口、独立 oracle、执行时机与验收之间的断口，再依据反证把有效改进落到现有 owner；不以规则数量或历史卡数证明效果。
> 归档：2026-12-24（消费者 issue 已结，实施证据归 [边界 Note](../../../../notes/implemented/testing/2026-12-23-defect-prevention-boundaries.md)）。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-23-source-evidence.md](2026-12-23-source-evidence.md) | 外部原始证据与适用边界 | 2026-12-23 |
| [2026-12-23-synthesis.md](2026-12-23-synthesis.md) | 本仓历史、控制和候选方向的综合研究 | 2026-12-23 |
| [2026-12-23-critic-eval-design.md](2026-12-23-critic-eval-design.md) | Critic 单行为评测、隔离、预算与未覆盖 | 2026-12-23 |
