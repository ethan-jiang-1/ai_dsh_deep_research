---
status: 已定性
opened: 2026-12-07
---

# DSH 0.2.2 测试、探针、检测、端到端与日志侦测能力借鉴调研

> 状态：已定性
> 问题：本仓 `vendor/dsh` 升级至 `dsh-v0.2.2-rc.5`（`9c2670d3bc`，较旧钉位 `b830ec95` 跨越 15,101 次提交）后，上游在测试工具、探针、静态检测、端到端手段、日志与运行时侦测方面有哪些新增或尚未充分复用的原生能力值得借鉴进本仓？回溯本仓 690 张历史逃逸缺陷（横跨 0.2.1 与 0.2.2），最顺手、最通畅、最终应落到 `tools/` / `probes/` / `checks/` / `tests/` 的最小高杠杆组合是什么？
> 消费者：[2026-12-07-dsh-022-dev-tooling-adoption.md](../../settled_issues/2026-12-07-dsh-022-dev-tooling-adoption.md)
> 产出的卡：[2026-12-07-dsh-022-dev-tooling-adoption.md](../../settled_issues/2026-12-07-dsh-022-dev-tooling-adoption.md)
> 结论：已通过三轮由广入深调研（全景盘点 → Agent QA 侦探深挖 → 690 张历史逃逸缺陷回溯）收敛为零 Vitest 侵入、不涨慢冒烟的 DSH 0.2.2 原生「五件套」，并按 3 批全量交付收口（见 [Note](../../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md)）。
> 归档：2026-12-07

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-07-dsh-022-dev-tooling-audit.md](2026-12-07-dsh-022-dev-tooling-audit.md) | 第一遍（全景盘点）：逐项对照本仓现状与 `vendor/dsh`（`dsh-v0.2.2-rc.5`）六大工程面，给出实证缺口、优先级决策矩阵与反过度工程清单 | 2026-12-07 |
| [2026-12-07-agent-qa-forensic-deep-dive.md](2026-12-07-agent-qa-forensic-deep-dive.md) | 第二遍（Agent QA 与侦探式质量保证深挖）：从 `BUG-680..702`、L4 人工盲区与长程多角色 Agent 退化面反向解剖 `vendor/dsh` 底层源码，提炼 7 根侦探级质量支柱与 Top 10 排行榜 | 2026-12-07 |
| [2026-12-07-historical-bug-retrospective-shortlist.md](2026-12-07-historical-bug-retrospective-shortlist.md) | 第三遍（690 张历史缺陷回溯与最终收敛蓝图）：基于全量 690 张已归档缺陷（含全部 9 张 P0）的 E2E 逃逸聚类，收敛为最顺手、最通畅、零 Vitest 侵入、精确对应 `tools/` / `probes/` / `checks/` / `tests/` 落点的「五件套」 | 2026-12-07 |
