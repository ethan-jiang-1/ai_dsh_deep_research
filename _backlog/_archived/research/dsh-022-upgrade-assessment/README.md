---
status: 已定性
opened: 2026-12-06
---

# DSH 0.2.1 → 0.2.2 升级评估与风险摸底

> 状态：已定性
> 问题：① 是否应立刻升级全局 DSH 到 `0.2.2` 以提高本仓判断准确度；② 本仓 `vendor/dsh` 与 `packages/deep-research-pack` 从 `0.2.1-rc.5` 升至 `0.2.2-rc.5` 的真实障碍、隐蔽深坑与全量实跑红灯盘面如何；③ 如何彻底、安全地迁移本插件至 `0.2.2-rc.5`。
> 消费者：[2026-12-06-upgrade-dsh-022.md](../../settled_issues/2026-12-06-upgrade-dsh-022.md)
> 产出的卡：[2026-12-06-upgrade-dsh-022.md](../../settled_issues/2026-12-06-upgrade-dsh-022.md)
> 结论：已通过静态全量深挖（101 篇新增 upgrade-guide + 32 组依赖符号 + 5 组 DOM 锚点）、分支 `feat/upgrade-dsh-0.2.2` 阶段 1 真机升 pin 实跑，以及动工前 10 项全灰区实源终核（`ROOT_AGENT_NAME='lead'`、队友 persona 解禁、`role-list-sync` 零硬编码判权、`skill-office` 技能污染屏蔽、`>=0.2.2-rc.5 <=0.2.2` 双端实测、`pin-agreement` 归档豁免、`goal-round-driver` 原生等待子树等）证实——无架构死胡同，全部未知数已清零。Repo Owner 长远定案与 S1–S5 落地切片已收口至 [2026-12-06-upgrade-dsh-022.md](../../settled_issues/2026-12-06-upgrade-dsh-022.md)。
> 归档：2026-12-06

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-06-upgrade-risk-assessment.md](2026-12-06-upgrade-risk-assessment.md) | 证据级二轮深挖评估（含全局顺序判断、单向版本契约、101 篇指南全量分诊、32 组符号与 5 组 DOM 实测、10 项真障碍/隐蔽坑逐锚剖析、方案取舍表与 4 阶段落地验证计划） | 2026-12-06 |
| [2026-12-06-phase1-real-redlights.md](2026-12-06-phase1-real-redlights.md) | 阶段 1 底座升 pin（`0.2.2-rc.5`）后的真实构建、`typecheck`、`test` 与 `verify` 全量红灯账本、ADR 核对与动工前 10 项全灰区实源终核 | 2026-12-06 |
