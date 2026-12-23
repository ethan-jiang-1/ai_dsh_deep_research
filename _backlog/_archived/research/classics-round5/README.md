---
status: 已定性
opened: 2026-12-22
---

# classics-round5：post-MCP-V2 全仓深度探索与 83 张缺陷系统性修复计划

> 状态：已定性
> 问题：如何消化 `RE-51` / `RE-31` 对 `packages/deep-research-pack`、`checks/lib`、`presets`、`vendor/dsh` 组合边界与 `0f724974` 回归进行系统性扫描，并将 83 张 P0/P1 缺陷收口为先 P0、后按 6 大根因族执行的修复计划
> 消费者：[`_backlog/bugs/README.md`](../../../bugs/README.md)（`BUG-996–1078` 共 83 张已修归档缺陷卡（`dfbf98dc` / `c817efda` / `d853401d` / `4be352fe`））
> 产出的卡：[`BUG-996–1078`](../../../bugs/README.md)（P0×11 + P1×72，全数已修复并归档入 `_backlog/_archived/fixed_bugs/`）
> 结论：已完成 8 条正交 Charter 探索与 11 P0 + 72 P1 建档，并收口为「Wave 0（11 张 P0）+ 6 大根因族（13 个无冲突小组）」系统性修复计划，详见 [2026-12-22-fix-plan.md](2026-12-22-fix-plan.md)
> 归档：2026-12-23

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-22-fix-plan.md](2026-12-22-fix-plan.md) | `BUG-996–1078` 先 P0 后 6 大根因族的系统性修复计划（共享 helper、执行序、守卫落点、GC 前置与红绿收口约束） | 2026-12-22 |
