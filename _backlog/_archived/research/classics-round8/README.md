---
status: 已定性
opened: 2026-12-25
---

# classics-round8：RE-51 × RE-31 第八轮——第七轮修复后质量加固面的低信心边界再探索

> 状态：已定性
> 问题：在 BUG-1135–1196 已全部修复、回归全绿之后，哪些「最近改动 / 门禁自证 / 双投影漂移 / 解析边界 / 生命周期竞态」仍低信心，能否用 RE-51 的契约-投影-三域与 RE-31 的变异/差分/PBT/Fuzz/特征化手段抓到 30+ 张新 P0/P1？
> 消费者：`_backlog/bugs/README.md`（本轮新卡）
> 产出的卡：[BUG-1197–1234](../../../bugs/README.md)（38 张 P1；contract 13 · gate 12 · audit 10 · runtime 2 · toolchain 1）
> 结论：38 张 P1（BUG-1197–1234）全部修复并归档（6 波，`9f7eb21b` → `a609f0d2`）；逐波见 [2026-12-25-fix-record.md](2026-12-25-fix-record.md)，探索证据见 [2026-12-25-execution-summary.md](2026-12-25-execution-summary.md)。
> 归档：2026-12-25

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-25-round8-plan.md](2026-12-25-round8-plan.md) | 第八轮探索计划：锚点、低信心面清单、十条 charter、oracle 与停止条件 | 2026-12-25 |
| [2026-12-25-execution-summary.md](2026-12-25-execution-summary.md) | 执行摘要：12 轨产出、38 张 P1 分布、聚类与未跑边界 | 2026-12-25 |
| [2026-12-25-fix-record.md](2026-12-25-fix-record.md) | 六波修复记录、红绿守卫与最终归档状态 | 2026-12-25 |
