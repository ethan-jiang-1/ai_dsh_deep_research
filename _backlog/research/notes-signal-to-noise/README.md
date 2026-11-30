---
status: 已定性
opened: 2026-11-30
---

# notes 信噪比：三症状、一根因、四存储

> 状态：已定性
> 问题：notes/ 迭代久了会同时出现「与代码/prompt 不一致」「收件质量随 agent 波动」「废弃件变噪声」三类问题；要弄清根因、分清哪些可机械防、哪些只能靠判断，并给出可执行的目标形态。
> 消费者：[notes 信噪比计划卡](../../_archived/settled_issues/2026-11-30-notes-signal-to-noise-program.md)（总卡）及其五张子卡
> 产出的卡：[计划卡（已结）](../../_archived/settled_issues/2026-11-30-notes-signal-to-noise-program.md) · [C1 语料清账（已结）](../../_archived/settled_issues/2026-11-30-notes-corpus-fact-cleanup.md) · [C2 收件单点化（已结）](../../_archived/settled_issues/2026-11-30-notes-intake-single-home.md) · [C3 owner 边（已结）](../../_archived/settled_issues/2026-11-30-notes-owner-edge-gate.md) · [C4 prompt oracle（已结）](../../_archived/settled_issues/2026-11-30-notes-prompt-oracle-binding.md) · [C5 归档体检（已结）](../../_archived/settled_issues/2026-11-30-notes-archive-triage.md) · [C6 阶段二收紧（已结）](../../_archived/settled_issues/2026-11-30-notes-owner-tightening.md)
> 结论：三症状同一失配——Note 同时承担「现状文档 / 交付报告 / 决策记忆」，而上线物是 prompt + 组合；把存储按 now / rule+then / proof / sealed 拆开、把现状事实赶回 `docs/`，三症状同时消一半，另一半是质量判断（无门禁，靠样例与对抗自审）。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-11-30-notes-signal-to-noise.md](2026-11-30-notes-signal-to-noise.md) | 体检数据、根因、四存储模型、机制清单与复现命令 | 2026-11-30 |

## 边界

- 只讨论 notes/ 的文体、收件、活性与归档；不改 DSH 上游制度，不改 `docs/` 的当前事实职责。
- 结论不授予实施授权；实施按计划卡与子卡的验收标准推进。
