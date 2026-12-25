---
status: 已定性
opened: 2026-12-25
---

# story-e2e-round1：Story Charter 驱动的端到端探索第一轮

> 状态：已定性
> 问题：以用户旅程（Story Charter）为单位，用真浏览器 / 真入口走核心研究链路，能否找到 contract / 源码扫描没覆盖到的缺陷？发现能否按最低可见层下沉为 keyless 回归？
> 消费者：用户 2026-12-25 直派「Story Charter 端到端找 BUG」；`_backlog/bugs/README.md`（本轮新卡）
> 产出的卡：[BUG-1235](../../_archived/fixed_bugs/BUG-1235-showcase-readiness-contradiction.md)（P2 · e2e · 已修：C6 补 partial + cheap 守卫） · [BUG-1236](../../_archived/fixed_bugs/BUG-1236-locale-tab-title-freeze.md)（P2 · e2e · 已修：final/evidence title slot） · [BUG-1237](../../_archived/fixed_bugs/BUG-1237-cockpit-locale-shortcuts-regex-false-red.md)（P2 · e2e · 已修：settingsLeakHits 纯函数）
> 结论：第一轮 SC-01/02/03/04/06 实跑 → **BUG-1235**（已修 + cheap 守卫）；第二轮补跑 SC-05/02 reload/04 auto/03 孤儿续跑/真安装 → **BUG-1236**（live 切 en 后终稿页签标题不跟随，已修：final/evidence title slot）；门禁/流程候选落地（HTTP 零错共享底线、registry noClaim、flake 归因、Story Charter 模板入 skill）；慢资产审计无退役候选。详见 [执行记录](2026-12-25-execution.md) 与 [第二轮记录](2026-12-25-round2-boundaries-and-candidates.md)。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-25-story-charters.md](2026-12-25-story-charters.md) | 5 条 Story Charter：前置状态 / 跨步动作 / 可见预期 / 领域真态 / 对抗变体 / 预算与停止 | 2026-12-25 |
| [2026-12-25-execution.md](2026-12-25-execution.md) | 第一轮执行记录：实跑、发现、分诊、下沉与未跑边界 | 2026-12-25 |
| [2026-12-25-round2-boundaries-and-candidates.md](2026-12-25-round2-boundaries-and-candidates.md) | 第二轮补跑：未跑边界 + 流程/门禁候选 + BUG-1236 | 2026-12-25 |
| [2026-12-25-slow-asset-audit.md](2026-12-25-slow-asset-audit.md) | 慢资产退役审计（35 条 smoke，无退役候选） | 2026-12-25 |
