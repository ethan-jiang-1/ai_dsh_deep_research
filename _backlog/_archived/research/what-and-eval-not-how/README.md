---
status: 已定性
opened: 2026-12-28
---

# what-and-eval-not-how：对照 06 思想包与 Matt Pocock Skills 的全仓根因诊断与根本改观研究

> 状态：已定性（2026-12-28 产出 3 张卡均已结归档；支柱 4 治理减负与 `test-surface.test.ts:129-144` 延后登记 `triggers.md`）
> 问题：对照 `/Users/bowhead/mattpocock-skills/_for_coding_agents/06-what-and-eval-not-how` 与 Matt Pocock 底层技能，结合本仓 1,243+ 历史 BUG 与 12-26→12-27 刚落地又漏 29 缺陷的现场，为什么现有重治理体系仍持续漏出大量缺陷，以及如何在硬功夫、研发流程、编码习惯与智能体质量四条主线上实现根本改观？
> 消费者：用户 2026-12-28 直派调研与 owner 闭环（已无活跃消费卡）
> 产出的卡：[2026-12-28-review-standards-and-host-seam-unification.md](../../settled_issues/2026-12-28-review-standards-and-host-seam-unification.md) · [2026-12-28-cockpit-seam-fixes-and-brittle-test-retirement.md](../../settled_issues/2026-12-28-cockpit-seam-fixes-and-brittle-test-retirement.md) · [2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md](../../settled_issues/2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md)
> 结论：已通过两轮一手盘面与源码深挖定位「治理自重反噬环」与 3 组高置信垂直靶点，经上述 3 张卡全部交付并同变更归档；支柱 4 治理减负与 `test-surface.test.ts:129-144` 直连条款延后至 [_backlog/triggers.md](../../../triggers.md)。
> 归档：2026-12-28

## 核心命题

本仓并不缺规则、门禁或测试数量——恰恰相反，验证与维护资产已达生产代码的约 `3.0×`（`checks/` 单面 57,364 LOC），却仍在 2026-12-27 一轮探索中紧贴前一天交付漏出 29 张缺陷（含 1 个 P0 与 19 个 P1）。根本解法不是继续叠规则与逐 BUG 补丁，而是把重心切回 `06-what-and-eval-not-how` 的核心方程：锁死**领域概念与 Schema + 深模块公开 Seam + 硬不变量与不可糊弄的验收/Eval**，放手局部实现过程，并以真模型能力评测门与治理减法打破「治理自重反噬环」。

本研究只产出诊断、边界与待拍板决策树，不修改任何生产源码、运行态提示词、门禁、活合同文档、`notes/` 或 `vendor/dsh/`。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-28-repo-reality-and-bug-forensics.md](2026-12-28-repo-reality-and-bug-forensics.md) | 全仓一手盘面仪表盘、12-26→12-27 29 缺陷冒烟枪证、四大结构病灶与「治理自重反噬环」 | 2026-12-28 |
| [2026-12-28-06-and-matt-skills-gap-analysis.md](2026-12-28-06-and-matt-skills-gap-analysis.md) | 核心方程双面映射、五大维度逐项对照 `06` 与 Matt 技能、既有红线尊重与 3 处待复议旧结论 | 2026-12-28 |
| [2026-12-28-fundamental-turnaround-roadmap.md](2026-12-28-fundamental-turnaround-roadmap.md) | 四支柱先减后加改观路线、6 项反虚荣北极星指标与待拍板 Design-Tree Frontier（F1–F5） | 2026-12-28 |
| [2026-12-28-deep-audit-and-execution-plan.md](2026-12-28-deep-audit-and-execution-plan.md) | 第二轮三路只读源码深挖实证、伪重构淘汰清单、机制锁与三批高置信垂直推进队列 | 2026-12-28 |
