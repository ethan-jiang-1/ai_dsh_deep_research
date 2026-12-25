---
topic: 慢资产退役审计（2026-12-25，story-e2e-round1 补跑）— checks/smoke/registry.json
intent: 逐条对账 35 条 smoke 的 uniqueClaim/noClaim/sunset 是否仍成立，给出留/观察/候选退役结论
---

# 慢资产退役审计 — `checks/smoke/registry.json`（2026-12-25）

口径：35 条（tier：ci 3 / nightly 13 / dev-only 19；cost：fast 11 / medium 13 / slow 11）。
ratchet：required 3/3、nightly 13/13、slow 11/11——已顶格，无新增空间（`smoke-cost-budget`）。
oracle 路径全部在盘（`smoke-oracle-surface` 已验）；本轮给 35 条都补了 `noClaim`（与 uniqueClaim 成对）。

## 结论

- 逐条看 11 条 slow 的 `sunset`：**本轮没有一条明确满足**（条件都是「当 … 时」的未发生事件）。
- 无候选退役 → 不删；不新增慢资产。
- 最接近 sunset 的 3 条（观察，不行动）：product-boot（等 client-load 首启相位）、
  client-load（等 DSH 真浏览器组件几何层）、gates.e2e（等门禁案例并入单测）。
- 本轮补的 `noClaim` 是「这条明确证明不了什么」的反面；退役审计时与 `uniqueClaim` 对读。

## 11 条 slow（逐条）

| 资产 | tier | uniqueClaim（简） | sunset 触发条件 | 本轮结论 |
|---|---|---|---|---|
| cdp-ask.entry.ts | dev-only | 真模型 --ask 双路径 + journal 对账 | client-hitl 的 HITL 代答覆盖发送/排队两路径 | 留 — 未覆盖 |
| client-hitl.entry.ts | dev-only | 真模型 HITL 活标题/挂起/代答落盘 | client-load 能造活挂起且 hitl-provenance 覆盖 UI 面 | 留 — client-load 造不了活挂起 |
| client-load.entry.ts | nightly | 真浏览器薄装配冒烟 | DSH 提供真浏览器组件几何测试层并覆盖 lib/client.js 装配 | 留 — 未提供 |
| gates.e2e.ts | nightly | 注入回归经真实 verify 入口点名报红 | 门禁案例并入单测或 verify 自检 | 留 — 未并入 |
| l4-lite.e2e.ts | dev-only | 全角色真模型响应 + scout web_search | 快照/探针能覆盖真模型行为 | 留 — 不能 |
| mcp-contract.entry.ts | dev-only | 真 MCP stdio/HTTP 契约 | DSH 原生内置跨插件无头研究服务契约测试并覆盖 stdio/HTTP/cleanroom | 留 — 未内置 |
| product-boot.entry.ts | dev-only | 首启 blank Lead Session/cwd/StartCard/目录按钮 | client-load 首启相位覆盖 | 留 — client-load 用 seed home，不是首启 |
| release.entry.ts | ci | 干净室安装（tarball→profile→preset→端口） | 与 lifecycle.entry 合并为统一干净室 L2 入口 | 留 — 未合并 |
| snapshot-replay.entry.ts | nightly | 回放 A/B/C | A/B 进 CI 且 C 降里程碑 | 留 — A/B 未进 CI |
| team-preflight.e2e.ts | dev-only | 0.3.0 具名 subagent 组队 + 预检 | team 行为由快照/探针覆盖 | 留 — 未覆盖 |
| workspace-isolation.entry.ts | dev-only | 双实例 home/session/workspace 隔离 | 隔离面由 lifecycle.entry 干净室安装面覆盖 | 留 — 未覆盖 |
