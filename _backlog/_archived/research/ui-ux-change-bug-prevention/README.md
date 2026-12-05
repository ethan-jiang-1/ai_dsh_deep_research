---
status: 已定性
opened: 2026-12-05
---

# UI/UX 变动防爆雷：四波复盘与长效防线设计

> 状态：已定性（落地见 [UI/UX 变动不变量防线 v3 Note](../../../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md)）
> 问题：为何在已有 96K 行测试/门禁（产品代码 2.34×）且已落地「质量架构 v2」后，每次 UI/UX 变动仍会引爆数十至上百个真实缺陷（含 v2 落地后同日爆发的 BUG-640..679 四十个 P0/P1 缺陷）？哪些问题该由 Gate/测试资产拦住，哪些必须靠架构唯一门面、真浏览器物理不变量或变更机制治本？
> 消费者：用户 2026-12-05 发起的 UI/UX 防回归长效机制讨论（Owner 直接裁决落地）
> 产出的卡：直接经 Owner 决策落地（见 [v3 Note](../../../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md)）
> 结论：已落地编译器唯一门面与三条语义护栏、Chromium 通用物理几何与活 DOM 选择器命中率门（含 PR 条件工作流 `client-ui.yml`）、P1–P5 永恒扰动契约与 7 维宿主能力矩阵、Seam Hazard Register。
> 归档：2026-12-05

## 本方向范围与承接关系

- **直接承接而非重复**：本调研建立在已归档的 [探索性缺陷大面积逃逸复盘](../exploratory-bug-escape-postmortem/README.md) 与已落地的 [质量架构 v2 Note](../../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md) 之上。不再重复论证 v2 已解决的数据契约/类型逃逸/打包依赖闭环问题，而是聚焦 **v2 落地之后仍然集中爆发的 `BUG-640..679`（40 个 P0/P1 UI/UX 缺陷）** 及 Nov 26–Dec 5 四波 UI/UX 改动曲线。
- **不破既有红线与已否决边界**：严格遵守 `vendor/dsh/` 绝对只读铁律、D60（E2E 是雷达不是回归终点）、`smoke-cost-budget` 慢资产上限，以及既有否决件 [floor-gates 否决](../../../../notes/rejected/process/2026-09-24-floor-gates.md)、[gate-registry 否决](../../../../notes/rejected/process/2026-10-23-gate-registry.md) 与 [ui-skin 否决](../../../../notes/rejected/feature/2026-09-24-ui-skin.md)。
- **调研已毕业归档**：方案结论与长效防线已吸收进活合同与 [v3 Note](../../../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md)。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-05-ui-ux-four-wave-forensics.md](2026-12-05-ui-ux-four-wave-forensics.md) | 四波 UI/UX 改动与 230+ 缺陷纵向实证解剖，以及质量架构 v2 落地后仍逃逸的 `BUG-640..679` 五大失效机理 | 2026-12-05 |
| [2026-12-05-ui-ux-prevention-architecture-and-options.md](2026-12-05-ui-ux-prevention-architecture-and-options.md) | 五类防线手段的诚实能力边界、四条应否决的错路、六项高杠杆组合方案、40 例回放拦截评估与待拍板取舍 | 2026-12-05 |
