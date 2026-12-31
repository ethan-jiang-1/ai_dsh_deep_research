---
status: 已定性
opened: 2026-12-31
---

# 面向非 DSH 用户的 UX 细节打磨：聪明右栏引导与上游工程面收口

> 状态：已定性
> 问题：如何消除不熟悉 DSH 的用户在真实使用 Sousa 深度研究时遇到的几处出戏/困惑体验——特别是右栏无上下文感知的 `🧭 开始` 引导页、顶栏 `隐藏会话面板`（`ui-session-panel`），以及 DSH 0.3.0 仍默认开启的非研究 UI 噪音（个性化推荐、Git 变更、跨设备配对等）？
> 消费者：[2026-12-31-non-dsh-ux-polish-wave1.md](../../settled_issues/2026-12-31-non-dsh-ux-polish-wave1.md)
> 产出的卡：[2026-12-31-non-dsh-ux-polish-wave1.md](../../settled_issues/2026-12-31-non-dsh-ux-polish-wave1.md)
> 结论：经 2026-12-31 红蓝对抗审查，12 项提议排雷收敛为 3 项 Wave 1（禁用 `ui-session-panel` + `action-cards` 6 行；修方法库「切换工作区」折行/短路径/去重标题；右栏 `🧭 开始` 升级为稳健方案 B 上下文聪明卡片），硬否决 #05（`workspaceChanges` 硬依赖）与 #10 改 Skill（击穿冻结与 Gate C），已全量落地验收并沉淀至 [Wave 1 Note](../../../../notes/implemented/feature/2026-12-31-non-dsh-ux-polish-wave1.md)；Wave 2 纯文案与收件台轻按钮延后。
> 归档：2026-12-31

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-31-non-dsh-ux-polish.md](2026-12-31-non-dsh-ux-polish.md) | 实机全屏巡检 12 项 UX 细节痛点、源码依据与红蓝对抗终审裁决（12 项收敛为 3 项 Wave 1） | 2026-12-31 |
| [ux-polish-proposals.html](ux-polish-proposals.html) | 深色 DSH 原生风格交互式提案页（含红蓝对抗终审裁决板、4 处排雷警示、Wave 1 极简聚焦筛选与一键复制拍板清单） | 2026-12-31 |
