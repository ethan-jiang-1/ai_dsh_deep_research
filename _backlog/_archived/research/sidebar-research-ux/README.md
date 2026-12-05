---
status: 已定性
opened: 2026-12-03
---

# 左侧栏研究心智重塑与「正式研究 / 临时对话」隔离 UX 调研

> 状态：已定性（2026-12-04，经 Owner 定案与用户确认产出实施卡）
> 归档：2026-12-05
> 问题：如何消除 DSH 通用底座「新会话」与扁平聊天列表带来的工程感与视觉噪音，在左侧栏建立清晰的「正式研究课题」与「临时对话 / 随手聊」显著隔离及自然“转正（Promotion）”体验，并在不改 `vendor/dsh/` 的约束下给出可落地的架构取舍？
> 消费者：[2026-12-04-manager-research-sidebar-ux.md](../../settled_issues/2026-12-04-manager-research-sidebar-ux.md)
> 产出的卡：[2026-12-04-manager-research-sidebar-ux.md](../../settled_issues/2026-12-04-manager-research-sidebar-ux.md)
> 结论：定型为面向非 AI 专家管理者的「参谋台」方案（见 [Owner 定案](2026-12-04-owner-manager-ux-decision.md)）：严格借用 DSH 原生机制（Loader `disabled: true` 替薄 `sidebar`+`shell.leading` 壳、保持 `ui-workspace` 启用并以 `priority: -1` 接管 `sidebar.workspaces` 零重声明子槽、点击已交付报告复用既有原生 `openSessionFinal` 右栏简报），拆 Slice 1–3 垂直落地。

## 本方向范围与约束

- **直接痛点（来自 2026-12-03 实机体验反馈）**：
  1. 顶栏按钮与空白占位行均写作「新会话」，过于偏向通用对话工具与工程术语，未传达「发起新研究 / 新探索」的产品意图；
  2. `research-workspace` 下将正式深度研究（如 `2026年1–11月工业自动化…`、`华为 GPU 风险与落地尽调`）与随便聊聊、试探问答、未立项草稿平铺在同一平面，仅靠左侧极小圆点区分，缺乏命名与空间上的显著隔离。
- **已有数据底座**：Host 侧 `researchRun` 投影（`packages/deep-research-pack/src/lib/events/research-projection.ts`）已确定性折算每条会话的 `slug / phase / hitlKind / deliveredPath`，无需自建后端协议或靠模型猜测即可严格区分「未进入研究态（`idle && slug === null`）」与「已进入正式研究（`intake / running / hitl_pending / delivered` 或已绑定 `drt_<slug>`）」。
- **红线不变**：`vendor/dsh/` 严格只读（`dsh-v0.2.1-rc.5`）；不伪造归属、不静默丢弃用户历史对话；文案落地时须遵守中英双语守卫。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-03-sidebar-research-isolation-ux.md](2026-12-03-sidebar-research-isolation-ux.md) | 竞品范式调研、命名与“草稿→正式研究”转正生命周期设计、三套侧栏结构方案对比与 DSH 落地 Seam 决策表 | 2026-12-03 |
| [2026-12-04-owner-manager-ux-decision.md](2026-12-04-owner-manager-ux-decision.md) | 面向非 AI 专家管理者的 Owner 产品与架构定案：参谋台三段式侧栏、全链路去黑话、首屏减负、Lead 分流闭环与三期垂直切片路线 | 2026-12-04 |
| [prototype-sidebar-ux.html](prototype-sidebar-ux.html) | 单文件可交互 HTML 原型（默认呈现 **Owner 定案 · 管理者无痛版**，支持与原方案 A / B / C 及改造前现状一键对比，内置报告直达视图、零弹窗转正、明暗主题与 DSH Seam X-Ray 透视） | 2026-12-04 |
