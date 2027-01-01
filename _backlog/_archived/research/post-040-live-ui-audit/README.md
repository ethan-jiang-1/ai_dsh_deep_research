---
status: 已定性
opened: 2027-01-01
---

# 0.4.0 后真 e2e 逐页巡检：原生 subagent 状态、浏览器衔接与界面语义

> 状态：已定性
> 问题：DSH 从 0.3.0 升到 0.4.0-rc.2、且 Sousa 驾驶舱连续调整之后，真实研究端到端跑起来，界面、状态衔接与底层支持还漏了什么？哪些是同一类根因？
> 消费者：用户 2027-01-01 直派「启动端到端、逐页看界面、详细跑完先发现问题，报告到 `_backlog/research`，系统性地弄清后再想体系化解决」
> 产出的卡：[C1 watcher](../../settled_issues/2027-01-01-c1-native-subagent-liveness.md) · [C2 HITL 首答](../../settled_issues/2027-01-01-c2-hitl-answer-first-answer.md) · [F14 自动交付闸](../../settled_issues/2027-01-01-c4-auto-hitl2-gate-hard-stop.md)
> 结论：已定性：14 项观察归为 C1–C8；第一批三张卡（C1 watcher、C2 首答、F14 自动交付闸）已立；C3/C4/C5/C6 仍需产品拍板；旧 0.3 会话读取迁移通过，标准启动仍被 120s 截断，旧会话有 changes.summary 404。
> 归档：2027-01-01

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2027-01-01-live-audit-findings.md](2027-01-01-live-audit-findings.md) | 逐页巡检、实机证据、14 项发现与逐项证据 | 2027-01-01 |
| [2027-01-01-systemic-synthesis.md](2027-01-01-systemic-synthesis.md) | 把发现收敛为 C1–C8 体系性根因，列出解决选项、建议顺序与待拍板口径 | 2027-01-01 |
