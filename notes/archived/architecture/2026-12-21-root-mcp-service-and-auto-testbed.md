# Agent Note: Phase 1 交付总账 — 根目录 `mcp/` 独立服务包、三级 `HitlResolver` 与 T0–T4 零人工自动化测试台

Status: implemented
Archived: 2026-12-30

## Problem

在完成 Phase 0 壳核分离（[core-shell-decoupling Note](2026-12-21-core-shell-decoupling-and-sdk-pilot.md)）后，跨插件消费者（特别是只读参谋型 DSH 插件如生意管家，以及任意标准 MCP 客户端）需要：
1. 以根目录 `mcp/` 独立服务包（`dsh-deep-research-mcp`）提供开箱即用的 `stdio` 与 `Streamable HTTP` MCP 接入，零破坏人类 Web 驾驶舱（`cordis.patch.yml`）；
2. 用结构化三级 `HitlResolver` 解决双 HITL 自动防挂起与 `readiness: FAIL` / 未知澄清问题（`clarification`）的安全处置，且不触发越权审批或孤儿进程；
3. 从第一天起建立覆盖 T0（单元/PBT/防火墙）→ T1（真 `deep-research-sdk`）→ T2（真 MCP stdio/HTTP + `@deepseek-ai/dsh-mcp-client`）→ T3（`pnpm pack` 空白 HOME 干净室）→ T4（真模型端到端）的零人工自动化测试体系，并对 14 条负控（N1–N14）逐一完成先红后绿实证。

## Decision

- **根目录 `mcp/` 准入与核心实现**（详见目录准入决策 [root-mcp-service-surface Note](2026-12-21-root-mcp-service-surface.md)）：
  - `mcp/src/{types,hitl-resolver,sdk-client,stdio-client,bootstrap,sdk-runner,fake-runner,service,tools,http-server,doctor,index}.ts` 提供 4 个只读安全动词工具（`research_inquire` / `research_status` / `research_answer` / `research_report`）、0 字节 `serverInfo.instructions`、原子 `job.json` 持久化与 `idempotencyKey` 跨重启去重、有界并发隔离中止、HTTP Bearer `timingSafeEqual`（401）与 `Origin` 白名单（403）、父进程环境变量脱敏与错误清洗（N11）及 `stdin EOF` 整树子进程收割（N7）。
  - `mcp/sandbox/` 提供一键消费者模拟器（`pnpm mcp:sim`）、挂载真实 `ToolRuntime` + `CredentialProvider` + `@deepseek-ai/dsh-mcp-client` 完成 `${credential:DEEPSEEK_API_KEY}` 解析与 4 工具发现往返的 [boot-consumer-dsh.ts](../../../mcp/sandbox/boot-consumer-dsh.ts)（`pnpm mcp:consumer-dsh`），以及只读参谋插件即拷即用 [deals-butler.overlay.yml](../../../mcp/sandbox/examples/deals-butler.overlay.yml)。
- **T0–T4 零人工自动化测试台与 CI 接线**：
  - **T0（`pnpm test:mcp`）**：[hitl-resolver.spec.ts](../../../mcp/tests/unit/hitl-resolver.spec.ts)、[service-idempotency.spec.ts](../../../mcp/tests/unit/service-idempotency.spec.ts)、[deals-guard-compat.spec.ts](../../../mcp/tests/unit/deals-guard-compat.spec.ts)（含 `fast-check` 属性测试、下游 `WRITE_VERB_PATTERN`、静态 Schema SHA-256 与 `ensureSdkProfile` overlay 键名守卫）；
  - **T1–T3（[mcp-contract.entry.ts](../../../checks/smoke/mcp-contract.entry.ts) + [.github/workflows/mcp.yml](../../../.github/workflows/mcp.yml)）**：原生 Node 24 执行，按路径触发 CI（登记于 `checks/smoke/registry.json` 为 `tier: "dev-only", cost: "slow"`，总慢资产 11/11 不突破预算），同时吸收并退役 Phase 0 临时 Pilot 探针；
  - **T4（[mcp-sdk-e2e-probe.ts](../../../probes/behavior/mcp-sdk-e2e-probe.ts)）**：登记进 `smoke-contract.test.ts` `REAL_MODEL` 闭集，在隔离沙箱跑通真实 DeepSeek 模型 `quick_factual` 端到端调研（缺凭据显式 `exit 2`）。
- **T4 真模型首跑与独立对抗交付自审捕获并根治的真实缺陷**：
  1. **多代理团队静默边界（`session/wait`）**：Lead 派发 `scout-1` 队友后会短暂进入 `session.status=idle` 等队友回报；初版 `SdkResearchRunner` 监听首条 `idle` 导致提前收口。已切换为 DSH 原生 `session/wait` RPC（循环 `agent.whenIdle()` + `subagents.waitForTreeWork(agent)`），保证整棵 Agent Team 子树完全结束后才收口。
  2. **无头 web provider 键名与默认 CLI 开关（`bootstrap.ts` / `index.ts`）**：修正 `searchProvider: deepseek-search-api` / `fetchProvider: deepseek-fallback-fetch`，并使 CLI 默认开启（`--no-configure-web` 可关闭），避免 `deepseek-fallback-fetch` 与 `dsh-base` 默认 `http` 冲突；同时补齐目录模式 `locale-fetch-fallback` 复制并在 `deals-guard-compat.spec.ts` 补锁 T0 回归。
  3. **DSH 模板语法与真消费者挂载（`doctor.ts` / `deals-butler.overlay.yml` / `boot-consumer-dsh.ts`）**：按 `vendor/dsh` `assertTemplateSyntax` 合同统一改用 `${credential:DEEPSEEK_API_KEY}` 与 `Bearer ${credential:DSH_MCP_AUTH_TOKEN}`；升级 `boot-consumer-dsh.ts` 挂载真实 `ToolRuntime` + `NativeToolRegistry` + `CredentialProvider` + `failOnStartupError: true`，消除空转风险。
  4. **外部子代理隔离与 HTTP 兜底脱敏（`guards/index.ts` / `http-server.ts`）**：`isForeignResearchIdentity` 优先按显式 `rootPreset` 裁决，避免外部根派出的无预设子代理或 `rootPreset: null` 被误判；`http-server.ts` 顶层异常接入 `sanitizePublicError` 并检查 `res.headersSent`。

## Alternatives considered

- **继续使用 `session.status === 'idle'` 辅以定时防抖等待队友**：定时防抖既引入 flake 又无法感知长耗时子代理；直接调用 DSH 0.3.0-rc.4 官方 `session/wait` 由引擎原生保证树级静默。
- **把 `mcp-contract.entry.ts` 塞进 `ci.yml` 主流**：`ci`（3/3）与 `nightly`（13/13）槽位已满；采用与 `client-ui.yml` 同构的路径触发工作流 `.github/workflows/mcp.yml`，既守住改动面又不拖慢无关提交。

## Consequences

- **全链路实测结论（零人工、全部在修复后重新跑绿）**：
  - 仓级门禁：`pnpm verify` 全绿、`pnpm test` 404/404（3205 tests）、`pnpm test:mcp` 3/3（17 tests）、`pnpm typecheck` 全绿、`pnpm lint` 全绿、`pnpm dup` 全绿；
  - 人类 Web 零退化：`pack.e2e`（103 条目 + publint + 9 个 NodeNext `.d.ts`）、`preset.e2e`（5 角色 + 2 worker 真挂载）、`release.entry --install-only`（干净室安装验收）全绿；
  - T1–T3 抗抖动：`pnpm test:mcp && node checks/smoke/mcp-contract.entry.ts --suite=all` 连续 **3/3 次全绿**（含 T1-A/B/C/D、T2-A/B/C、T3 干净室 `pnpm pack` 双包验收，零孤儿进程，沙箱全部自动清理）；
  - T4 真模型实证（默认 CLI 参数、无 `--configure-web`）：`source tools/env.sh && node probes/behavior/mcp-sdk-e2e-probe.ts` **exit 0**（C1 0 字节指令 + 4 工具 → C2 真模型自动过 HITL1/HITL2 达 `delivered` → C3 返回 5,184 字符报告、5 份 `evidence/*.md` 且 Critic `readiness=PASS` → C4 `stdin EOF` 0 孤儿退出）；
  - 14 条负控（N1–N14）全部完成真实注入 → 必红 → 还原重绿留证（N1 手册白名单、N2 guards/标题外部预设短路、N3 `clarification` 拒猜答、N4 `FAIL` 达上限拒放行 `present` 转 `partial_unverified`、N5 `{ cancelled: true }` 泄露额外 LLM step、N6 幂等去重、N7 `stdin EOF` 遗留孤儿 DSH 进程、N8 越界写盘/提权双拦截、N9 写动词工具名与 0 字节指令、N10 HTTP 同长错 Bearer 401 & 恶意 Origin 403、N11 父进程密钥剥离与错误脱敏、N12 提前 `present` 守卫、N13 并发双任务中止隔离、N14 `doctor` 缺前置非零修法）。
- **延期范围（Out of Scope）**：Phase 2（同进程 Cordis Service / 回调式 L1）与 Phase 3（ACP Server Adapter）及下游仓自身配置改动留待后续独立演进。
