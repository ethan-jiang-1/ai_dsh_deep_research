---
status: 已定性
opened: 2026-12-21
---

# 跨插件服务化架构：让 Deep Research 同时服务「人类用户」与「其他 DSH 插件（如生意管家）」

> 状态：已定性
> 问题：深入 DSH 0.3.0-rc.4 源码机制后，`dsh-deep-research-pack` 应如何以「依赖内嵌」或「独立服务（DSH SDK / MCP / ACP）」形态向其他 DSH 插件（以 `/Users/bowhead/ai_dsh_deals/`「生意管家」为首个真实消费者）提供 Deep Research 能力？核心难点：如何同时解耦全壳独占冲突、权限沙箱冲突（`read-only` vs `workspace-write`），以及在「人 vs 插件」双用户下结构性解决 HITL1/HITL2 模拟、代理与防挂死问题？
> 消费者：用户 2026-12-21 调研委托（服务跨插件复用与生意管家集成，见产出实施卡 [Phase 0](../../_archived/settled_issues/2026-12-21-phase0-core-shell-decoupling-and-sdk-pilot.md) · [Phase 1](../../_archived/settled_issues/2026-12-21-phase1-root-mcp-service-and-auto-testbed.md)）
> 产出的卡：[Phase 0：壳核分离与 sdk-preset Pilot](../../_archived/settled_issues/2026-12-21-phase0-core-shell-decoupling-and-sdk-pilot.md) · [Phase 1：根目录 mcp/ 独立服务包与零人工测试台](../../_archived/settled_issues/2026-12-21-phase1-root-mcp-service-and-auto-testbed.md)
> 结论：经两路独立中立审校与源码红队核验，已定案走「Phase 0 壳核分离（白名单作用域收口 + 无头 `core.patch.yml` 以 `dependencies` 非 `bundles` 方式装配 `deep-research-sdk` + `ScriptedMessagesSseServer` 免 Key 拆弹 HITL2 与 `disposed→resumeSession` Pilot）→ Phase 1 根目录正式准入 `mcp/`（独立包 `dsh-deep-research-mcp`、一任务一轻量 SDK Worker、4 工具避开 `deals` 写动词黑名单且 `deals` 走 stdio 默认接入、`auto / caller_managed` 两态防挂死、T0–T4 零人工测试与 14 条负控矩阵）」；`dsh-acp` 留作远期对外生态壳，同进程 Cordis Service（含真回调式 L1）留作 Phase 2 可选融合形态。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-21-dsh-mechanisms-and-coupling-audit.md](2026-12-21-dsh-mechanisms-and-coupling-audit.md) | 机制底账与双向耦合审计：DSH 0.3.0 五条原生跨插件/跨进程原语源码锚点、四道必踩硬红线、以及 `deep-research-pack` 与 `dsh-deals-butler` 双向耦合清单 | 2026-12-21 |
| [2026-12-21-architecture-options-and-hitl-design.md](2026-12-21-architecture-options-and-hitl-design.md) | 架构方案全景对比（Cordis Service / DSH SDK / MCP / ACP）、壳核分离双用户设计、`auto / caller_managed` HITL 防挂死机制、`ai_dsh_deals` 脱敏集成契约与试点路线 | 2026-12-21 |
| [2026-12-21-mcp-red-blue-hardening-and-layout.md](2026-12-21-mcp-red-blue-hardening-and-layout.md) | MCP 方向 12 轮源码级红蓝对抗、4 工具最小契约、他人 3 步开箱体验与顶层 `mcp/` 根目录准入设计 | 2026-12-21 |
| [2026-12-21-zero-human-automated-testing-plan.md](2026-12-21-zero-human-automated-testing-plan.md) | 零人工全自动化测试架构（T0–T4）：自写 `ScriptedMessagesSseServer` 驱动无 API Key 真 `sdk-preset` + 真 HITL2 拆弹 + `disposed→resumeSession` 闭环、`reliability.md` 反 flake 规格与 14 条先红后绿负控矩阵 | 2026-12-21 |
| [architecture-overview.html](architecture-overview.html) | 交互式架构与 HITL 流转图解（单文件零外链，浏览器直开：双用户总览 / 四种部署模式切换 / HITL 防挂死演示 / 生意管家实战全链路 / 12 轮红蓝对抗与 T0–T4 测试台） | 2026-12-21 |
