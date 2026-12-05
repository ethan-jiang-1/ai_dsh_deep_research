---
status: 已定性
opened: 2026-12-05
---

# 探索性缺陷大面积逃逸复盘：为什么 88K 行测试与 62 道门禁仍漏出 205 个 Bug

> 状态：已定性（2026-12-05，Owner 深度战略结论已由质量架构 v2 卡落地交付）
> 问题：本仓已建设 62 道 L0 门禁、328 份测试资产（88,082 行测试/检查代码，是产品代码的 2.19 倍）、492 条守卫台账与完整验证宪法，为何 2026-12-03 至 2026-12-05 借助探索性测试（尤其是 UI/UX 大改之后）仍连续暴露 205 处真实缺陷（含 2 P0、116 P1）？根因在测试体系、架构边界还是开发流程？今后应如何系统性重构质量工程建设以换取长期高收益？
> 消费者：[2026-12-05-quality-architecture-v2-typed-seams-and-rebalance.md](../../settled_issues/2026-12-05-quality-architecture-v2-typed-seams-and-rebalance.md)
> 产出的卡：[2026-12-05-quality-architecture-v2-typed-seams-and-rebalance.md](../../settled_issues/2026-12-05-quality-architecture-v2-typed-seams-and-rebalance.md)
> 结论：本仓产品已代际跃迁为 88.5% 富客户端+状态投影插件，但质量防线仍滞留在「无类型 `.mjs` + 手写 Stub + 77% 元治理外壳门禁」阶段；长期做对必须完成五大战略转向（真类型测试与真 DSH 运行时夹具、DSH 防腐缝层清零强转、全仓 TypeChecker 共享原语禁绕过、核心状态机属性测试与僵尸冒烟清算、合入前薄片独立对抗与元治理减法），已按 M0–M4 显性化进实施卡并落地交付（[Note](../../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md)）。
> 归档：2026-12-05

## 本方向范围与约束

- **调查窗口与样本基线**：聚焦 2026-12-03 至 2026-12-05 的六波集中探索缺陷（`EXP-001..074` 74 项 + `90ffac42` 6 项 + `BUG-515..531` 17 项 + `BUG-532..556` 25 项 + `BUG-557..594` 38 项 + 工作树批 `BUG-595..639` 45 项，合计 **205 项**），并以 2026-09 至 2026-12 全量 627 张归档缺陷卡及对应月度提交数为分母参照。
- **不破既有红线与已否决边界**：严格遵守 `vendor/dsh/` 只读铁律、D60（E2E 是雷达不是回归终点）、D61（减法代谢与带分母度量），并已核对 [gate-registry 否决](../../../../notes/rejected/process/2026-10-23-gate-registry.md)、[floor-gates 否决](../../../../notes/rejected/process/2026-09-24-floor-gates.md) 与 [ui-skin 否决](../../../../notes/rejected/feature/2026-09-24-ui-skin.md)，不重踩「靠再堆一层慢速 E2E 或文档元数据门禁来治标」的老路。
- **本轮只产出实证调研与可拍板路线**：不擅自改产品代码、测试基建或门禁规则，先让问题结构与最高杠杆抓手完全透明。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-05-escape-anatomy-and-data.md](2026-12-05-escape-anatomy-and-data.md) | 205 项探索缺陷的实证解剖：测试/产品代码比、带分母月度趋势、UI/UX 增量 vs 存量债 vs 二次回归拆解、高频热点文件与六条典型逃逸/复发链 | 2026-12-05 |
| [2026-12-05-structural-blind-spots-and-roadmap.md](2026-12-05-structural-blind-spots-and-roadmap.md) | 七大结构性盲区深度反思、备选方案与否决对照、四柱长期改进架构（含后续 Goal 里程碑、Pilot 试跑计划与可证伪退出判据） | 2026-12-05 |
| [2026-12-05-owner-strategic-shift.md](2026-12-05-owner-strategic-shift.md) | 项目 Owner 深度战略反思：从四个月全周期曲线、`vendor/dsh` 防御架构对照与 AI 研发非对称性出发，确立五大长期战略转向、资产负债表再平衡与四条反虚荣北极星指标 | 2026-12-05 |
