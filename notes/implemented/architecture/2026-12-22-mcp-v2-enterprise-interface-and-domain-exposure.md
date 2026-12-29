# Agent Note: MCP V2 — 企业级接口暴露、深研领域能力零影子透出与协议/安全缺陷根治

Status: implemented

## Problem

Phase 1（[root-mcp-service-and-auto-testbed Note](../../archived/architecture/2026-12-21-root-mcp-service-and-auto-testbed.md)）交付了 `dsh-deep-research-mcp` 的 V1 工程骨架，但经 3 路正交只读源码评审（MCP Protocol & DSH Wire / Deep Research Domain & Pack Reuse / Adversarial Consumer & Enterprise UX）实证存在 8 类线上必踩的硬缺陷（D1–D8）：
1. **D1 跨厂商与 DSH PTC Schema 退化**：`research_answer` 使用 `z.discriminatedUnion` 导致根部出现 `type: "object"` 与 `oneOf` 共存，Zod 4 原始 `$schema` 与范围关键字触发 `vendor/dsh` `assertSupportedJsonSchema` 拒收，DSH PTC `ToolArgsMap` 全部退化为 `unknown`；
2. **D2 `clarification` 伪造假推荐**：`hitl-resolver.ts` 对未知业务歧义默认 `fallbackToFirst = true`，诱导下游调 `use_recommended` 击穿 N3 防猜答红线；
3. **D3 多题挂起结构丢失**：`research_answer` 缺少按 `questionId` 子题 ID 映射的 `answers[]`；
4. **D4 上下文炸弹与路径泄露**：`research_report` 缺省 60KB 全文撑爆上下文，截断尾注输出服务端绝对路径，既泄露宿主目录又引诱只读消费者调 `read_file` 触发 DSH 审批弹窗（违背 [approval-ux.md](../../../docs/contracts/approval-ux.md)）；
5. **D5 盲 LLM 轮询风暴**：`research_status` 无有界长轮询与实时盘面进度投影；
6. **D6 影子 `readiness.json` 解析器且 fail-open**：`hitl-resolver.ts` 自写解析器与 `review-readiness.ts` 脱节、漏检 BUG-872 且对 `UNKNOWN` 自动放行定稿；
7. **D7 `sdk-runner.ts` 交付误判与版本排序缺陷**：`files.sort()` 字典序错排 `v10/v2`、`readable-v1` 覆盖新 `final/v2`、`session/wait` 结束无条件标 `delivered`、`preferences.audience`/英文偏好未落盘 `research-defaults.json`；
8. **D8 企业运维安全缺口**：虚假 `capabilities.tools.listChanged: true`、缺 `ToolAnnotations`/`outputSchema`/`structuredContent`、HTTP 缺 `Host` 防 DNS-rebinding / 空 `Origin:` 放行 / 缺 256KB 请求体上限与 `/healthz`、`job.json` 塞入全文、`idempotencyKey` 撞不同载荷静默串单、无队列反压与 TTL GC。

## Decision

- **版本同步升至 `0.4.22` 并新增零影子纯领域导出 `dsh-deep-research-pack/domain`**：
  - 因 `tag: 0.4.21` 已指向历史提交，统一推进根包、`packages/deep-research-pack`、`mcp` 与 `_dist/` 至 `0.4.22`；
  - 新增 [domain.ts](../../../packages/deep-research-pack/src/domain.ts)（单文件自包含 `.d.ts` 闭包，零 `@deepseek-ai/*` 污染，同步登记 `tsconfig.host.json`、`tsdown.config.ts`、`package.json`、`type-closure.json`、`shipped-surface.test.ts` 与 `pack.e2e.ts`），并在 `review-readiness.ts` 为 `ReadinessDeclaration` 补齐 `round?: number; at?: string`；
  - 统一由 `./domain` 向 `mcp/` 透出 5 个内置方法真源（`BUILTIN_METHODS` + 双语匹配器）、`serializeResearchDefaults`、零影子 `parseReadinessDeclaration` / `readClaimsAndVerdicts` / `foldEvidenceMatrix` / `selectPreferredFinalFiles`、`projectBundleProgress` 盘面进度投影与 `extractExecutiveSummary` 真摘要提取（跳过 `# Final` 标题行与 `读者版 · 对应 canonical` 元信息行）。
- **Tool-First 5 安全动词工具 + Read-Only MCP Resources 镜像**：
  - 保持 **0 字节 `serverInfo.instructions`**、`capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } }` 与 100% 穿透 `DEALS_WRITE_VERB_PATTERN`；
  - 暴露 5 个扁平 Schema 工具（[schemas.ts](../../../mcp/src/schemas.ts) + [tools.ts](../../../mcp/src/tools.ts)）：`research_inquire`、`research_status`（有界长轮询 `waitSeconds: 0..25` 缺省 `15` + `ctx.mcpReq.signal` + `notifications/progress` + 磁盘权威 `progress.stage` + HATEOAS `nextAction`）、`research_answer`（扁平对象 + `.superRefine` + 多题 `answers[]` + `NO_RECOMMENDED_ANSWER` 守卫）、`research_report`（缺省 `view: "brief"` 6000 字真摘要/目录/质量徽章 + `view: "full"` 12000 字 `offset`/`section` 分页 + `view: "artifact"` 下钻 `findings`/`review`/`readiness`/`evidence_list`/`evidence` + 默认隐藏宿主绝对路径 + `partial_unverified` 置顶强警示横幅）与 `research_list`；全部工具带完整 `ToolAnnotations`、通过 DSH `assertSupportedJsonSchema` 的纯净线协议 `inputSchema`/`outputSchema` 与 `structuredContent`（`isError: true` 时省略）；
  - 暴露 8 项只读 MCP Resources 镜像（`deep-research://methods`、`deep-research://jobs`、`deep-research://jobs/{jobId}/{report,readiness,review,findings,evidence,evidence/{evidenceId}}`），共用硬化文件读取器 [artifacts.ts](../../../mcp/src/artifacts.ts)（`EVIDENCE_ID_RE` 拒 `..`/尾点、`lstatSync` 拒 symlink/悬空链/`st.nlink > 1` hardlink、`realpathSync` 沙箱锚定、512KB 上限）。
- **内核、传输与运维加固（含独立对抗自审根治项）**：
  - [sdk-runner.ts](../../../mcp/src/sdk-runner.ts)：启动前写入隔离工作区 `research-defaults.json`；过滤子代理 `sessionId` 防止误写主进度；在 `tool/result` 实时刷新盘面进度；`session/wait` 结束时严格校验 `final/vN.md`、`readiness.json`（非 `quick_factual` 禁止缺失/未确认放行）与 `lastTurnError`/守卫熔断，绝不误标 `delivered`；累计跨 `suspend→resume` 墙钟 `maxDurationMs`（超时报 `JOB_TIMEOUT`）；
  - [service.ts](../../../mcp/src/service.ts)：per-job `EventEmitter` 支撑事件唤醒（`dispose()` 唤醒所有等待者）；`job.json` 瘦身为紧凑元数据（正文不驻留 RAM）；补齐 `IDEMPOTENCY_CONFLICT`、`QUEUE_SATURATED`、TTL/容量 GC 与 `partial_unverified` 准确分页偏移；
  - [http-server.ts](../../../mcp/src/http-server.ts) & [bootstrap.ts](../../../mcp/src/bootstrap.ts) & [index.ts](../../../mcp/src/index.ts)：预读校验 `Host`（防 DNS-rebinding，含畸形 `Host` 403）、空/非法 `Origin` 403、常量时间 Bearer 401、无鉴权 `GET /healthz` 200、单遍有界流读取强制拦截 `Content-Length` 与 chunked >256KB 请求（413）、IPv6 URL 方括号、`mcpHandler.close()`、`transport.onclose` 收割、扩展 `SECRET_LIKE_RE` 脱敏，以及 `bootstrap.ts` 覆盖 `presets/`/`workers/` 的原子 staging + 内容戳切换。

## Alternatives considered

- **用 MCP Resources 替代 `research_report(view="artifact")` 与 `research_list`**：Claude Desktop / Cursor / 多数企业编排器默认不对 LLM 自主暴露 Resources，且 DSH `mcp-resources` 无分页参数；采用「Tool-First 100% 自完备 + Resources 只读镜像」兼顾所有客户端。
- **直接把原始 Zod 4 Schema 传给 `outputSchema` / `inputSchema`**：实证会触发 `vendor/dsh` `assertSupportedJsonSchema` 静默降级为 `unknown`/`{}`；通过轻量线协议纯 JSON Schema 封装 + Zod `.superRefine()` 运行时强校验同时满足 DSH PTC、AJV 与跨厂商模型 API。
- **引入 MCP Tasks 实验扩展**：DSH 0.3.0-rc.4 `mcp-client` 明确拒绝 `taskSupport: 'required'`，坚持零实验依赖的有界异步任务 + `waitSeconds` 长轮询模型。

## Consequences

- **全量验证与抗抖动结论（全部在独立对抗自审全部 3 P0 / 4 P1 / 7 P2 根治及摘要元信息跳过加固后实跑绿灯）**：
  - 仓级门禁与回归：`pnpm build`、`pnpm verify`（68/68）、`pnpm test`（410/410 文件，3,249+ 用例）、`pnpm test:mcp`、`pnpm typecheck`（全 5 份 tsconfig）、`pnpm lint`、`pnpm lint:type-aware`、`pnpm dup`（0 克隆）、`pnpm release:check`（`0.4.22`）、`pack.e2e`（109 条目 + publint + 10 份外部 NodeNext `.d.ts`）、`pnpm mcp:sim`、`pnpm mcp:consumer-dsh`（真实 `ToolRuntime` + `CredentialProvider` + `McpResourceRuntime` + `@deepseek-ai/dsh-mcp-client` 发现 5 工具 + 3 资源工具并校验 DSH `structuredContent`）全绿；
  - T1–T3 抗抖动：`node checks/smoke/mcp-contract.entry.ts --suite=all`（T1-A/B/C/D/E + T2-A/B/C 含畸形 `Host` 403 与真实 chunked >256KB 413 + T3 干净室双 `.tgz` 真安装）修复后连续 **3/3 次全绿**；
  - T4 真模型端到端：`source tools/env.sh && node probes/behavior/mcp-sdk-e2e-probe.ts` 修复后实跑 **exit 0**（C1 0 字节指令 + `listChanged=false` + 5 工具 → C2 真模型自动过双 HITL 达 `delivered`，完整实时观测 9 个盘面阶段 `intake → initializing → planning → scouting → synthesis → review → reader_prep → hitl2_pending → delivered` → C3 返回 `brief` / `full` / 7 类产物与 `evidence_list` 且 Critic `readiness=PASS` → C4 `stdin EOF` 0 孤儿退出）；
  - 负控闭环：在既有 N1–N14 基础上，新增 N15–N26（含 `./domain` 零影子、根级 `oneOf`/`$schema`、写动词防火墙、`clarification` 拒假推荐、长轮询 `signal` 取消、本机路径防泄露、路径穿越/symlink/hardlink 阻断、`v10/v2` 数值排序、缺 `final/present` 拒标 `delivered`、坏 `Host`/空 `Origin:`/chunked 超限、`IDEMPOTENCY_CONFLICT`、`QUEUE_SATURATED`）全部在单测与冒烟资产中锁定。
- **硬边界保持零触碰**：`vendor/dsh/` 0 改动、人类 Web 壳 `cordis.patch.yml` 0 改动、下游 `ai_dsh_deals` 0 改动、`runtime/smoke-workspace/` 0 残留沙箱。
