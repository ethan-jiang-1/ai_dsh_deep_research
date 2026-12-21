---
status: 已结
opened: 2026-12-22
---

# 推敲：MCP V2 — 企业级接口暴露、深研领域能力零影子透出与协议/安全缺陷根治

> 立卡：2026-12-22 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [MCP V2 交付与验证总账 Note](../../../notes/implemented/architecture/2026-12-22-mcp-v2-enterprise-interface-and-domain-exposure.md)（同变更归档；业务验收 owner：用户）

**问题与期望结果：** Phase 1 已跑通 `dsh-deep-research-mcp` 的 V1 工程骨架（4 工具 + 隔离 `deep-research-sdk` + T0–T4 自动化），但站在 **MCP 协议规范 + 企业内部长耗时分析服务标准 + 本仓 Deep Research Owner** 视角，当前暴露仍停留在“提交 → 瞎轮询 → 拿黑盒 60KB Markdown”的初级形态，且经 3 路独立源码评审实证存在 8 类线上会直接踩爆的硬缺陷（跨厂商 `oneOf` 拒收 & DSH PTC 全退化 `unknown`、`clarification` 伪造推荐项击穿 N3、盲 LLM 轮询风暴、截断尾注引诱越权 `read_file` 触发审批弹窗、`hitl-resolver` 影子 `readiness.json` 解析器 fail-open、`sdk-runner` 版本排序与交付误判、HTTP/stdio 运维缺口）。
期望通过本卡一步到位把 `mcp/` 升级到**企业级 V2 标准**：既保持 **0 字节 `instructions` + 100% 穿透只读防火墙（`ai_dsh_deals` 兼容）**，又做到 **Tool-First 100% 自完备（5 个安全动词工具）+ MCP Resources 只读产物树镜像 + `dsh-deep-research-pack` 零影子契约复用 + 现代 MCP `annotations` / `outputSchema` / `structuredContent` / 有界长轮询 / HATEOAS `nextAction`**，让任何下游 DSH 插件或标准 MCP 客户端（Claude Desktop / Cursor / 企业编排器）一挂就能稳定、安全、高信噪比地用出本仓深研护城河。

**当前情况：** 已完成 3 路正交只读 Subagent 全量源码实证评审（① MCP Protocol & DSH Wire Reviewer；② Deep Research Domain & Pack Reuse Reviewer；③ Adversarial Consumer & Enterprise UX Reviewer），所有问题定位、DSH `vendor/dsh` 线协议边界与 `@modelcontextprotocol/server@2.2.0` API 细节均已核实并固化于本卡。

**未决问题：** 两处行为默认值已给出 Owner 推荐方案（见 `## 方案与取舍` §3），开工前仅需确认是否采纳默认推荐：
1. `research_report` 缺省 `view`：**推荐 `"brief"`**（真摘要 + Critic 质量徽章 + 目录大纲 + 前 6,000 字预览 + `nextOffset`，保护下游上下文窗口；需全文传 `view: "full"`）；
2. `research_status` 缺省 `waitSeconds`：**推荐 `15`**（范围 `0..25`，终态/挂起 0ms 秒返、运行中遇状态跃迁即时唤醒，彻底根治盲 LLM 轮询风暴；程序化调用方显式传 `waitSeconds: 0` 即刻返回）。

**下一步：** 已归档，交付证据与全部验证记录见 [implemented Note](../../../notes/implemented/architecture/2026-12-22-mcp-v2-enterprise-interface-and-domain-exposure.md)。

---

## 已知与未决

### 1. 历史 ADR 与否决边界核对（全仓二步找法）

- **Phase 0 & Phase 1 既有决策**：[core-shell-decoupling Note](../../../notes/implemented/architecture/2026-12-21-core-shell-decoupling-and-sdk-pilot.md)、[root-mcp-service-surface Note](../../../notes/implemented/architecture/2026-12-21-root-mcp-service-surface.md)、[root-mcp-service-and-auto-testbed Note](../../../notes/implemented/architecture/2026-12-21-root-mcp-service-and-auto-testbed.md) —— 维持壳核分离、人类 Web 壳 `cordis.patch.yml` 零改动、根目录 `mcp/` 独立服务包与 `vendor/dsh/` 绝对只读铁律。
- **零审批 UX 铁律**：[docs/contracts/approval-ux.md](../../../docs/contracts/approval-ux.md) —— MCP 返回给下游模型的任何文案不得引诱下游去读写工作区外本机路径（否则触发 DSH 审批弹窗）。
- **状态与交付事实正本**：[docs/contracts/data-model.md](../../../docs/contracts/data-model.md) —— 交付判定以盘上 `review/readiness.json` + `final/vN.md` + `deliverables/presented` 为唯一权威，口头宣告或 `session/wait` 静默本身不是交付依据。
- **`notes/rejected/` 核查**：已全量核查 `notes/rejected/`（11 份），特别确认 [2026-10-06-hitl-feedback-protocol.md](../../../notes/rejected/feature/2026-10-06-hitl-feedback-protocol.md) —— 本仓 HITL 走结构化选项卡，不在 MCP 层引入自由文本 `[ACCEPTED]/[EDIT_PLAN]` 标记路由，坚持结构化 `questionId` + `answers: [{ id, selected?, custom? }]`。

### 2. 三路 Subagent 源码实证发现的 8 大硬缺陷

#### D1（P0 · 协议/跨厂商）：`research_answer` 顶层 `oneOf` 炸裂 + Zod 4 Schema 导致 DSH PTC 全员退化 `unknown`
- **证据**：
  - [mcp/src/tools.ts](../../../mcp/src/tools.ts) 的 `AnswerInputSchema` 使用 `z.discriminatedUnion`，经实测 `@modelcontextprotocol/server@2.2.0` 的 `standardSchemaToJsonSchema` 会强制在根部叠加 `type: "object"` 与 `oneOf`（无顶层 `properties`）—— OpenAI / Gemini API 直接 HTTP 400 拒收，Anthropic / Cursor 剥离后模型看不到任何参数。
  - 核查 `vendor/dsh/packages/core/tools/src/json-schema.ts`（`assertSupportedJsonSchema`）确认其**严格白名单子集**：
    - 仅允许约束关键字：`type`（单字符串，禁 `["string","null"]`）、`oneOf`（禁与 `type`/`properties` 同级共存）、`properties`、`required`（键必须在 `properties` 内）、`additionalProperties`（仅 boolean）、`items`、`enum`、`const`；
    - 仅允许注解关键字：`description`、`title`、`default`、`examples`；
    - **显式拒绝**：`$schema`、`anyOf`、`allOf`、`not`、`$defs`、`$ref`、`minLength`、`maxLength`、`minimum`、`maximum`、`pattern`、`format`、`nullable`、`minItems`、`maxItems`、`discriminator`。
  - 实跑验证：当前 **全部 4 个工具的 `inputSchema`** 因 Zod 4 输出 `$schema` 与 `minLength`/`maxLength`/`minimum`/`maximum` 均未通过 `assertSupportedJsonSchema`，DSH PTC `ToolArgsMap` 全部退化为 `unknown`；同理，若直接将原始 Zod 4 Schema 传入 `outputSchema`，`vendor/dsh/packages/mcp/mcp-client/src/tools.ts` 的 `supportedOutputSchema` 会静默吞错把 PTC `structuredContent` 退化为 `{}`。
- **已验证解法**：
  - `research_answer` 改为**扁平 `type: "object"`** + `.superRefine()` 运行时强校验；
  - `outputSchema` 使用 `@modelcontextprotocol/server` 导出的 `fromJsonSchema` 包装纯 DSH 合法子集 JSON Schema（无 `$schema`、`anyOf`、范围关键字；nullable 用 `{ oneOf: [{ type: 'string' }, { type: 'null' }] }`），同时发 `structuredContent` 与 `content: [{ type: 'text', text: JSON.stringify(...) }]`（`isError: true` 时不发 `structuredContent`）；
  - `inputSchema` 保留 Zod 运行时验证，同时用轻量 `StandardSchemaWithJSON` 包装层让 wire `jsonSchema.input` 输出干净的 DSH 合法子集——实测同步满足 AJV、DSH PTC 强类型、DSH Native 与 OpenAI/Anthropic/Gemini。

#### D2（P0 · 安全/防越权）：`clarification` 伪造假 `recommendedAnswers`，在下游击穿 N3 红线
- **证据**：[mcp/src/hitl-resolver.ts](../../../mcp/src/hitl-resolver.ts) 中 `buildRecommendedAnswers` 对 `cardKind === 'clarification'` 仍以 `fallbackToFirst = true` 强行把选项 `[0]` 填成 `recommendedAnswers`。
- **后果**：下游盲 LLM 收到 `pendingQuestion` 后看到非空 `recommendedAnswers`，直接调 `research_answer(action="use_recommended")` 替人类猜答业务歧义问题，彻底绕过 N3。
- **解法**：`clarification` 传 `fallbackToFirst = false`（仅选项文案显式带 `推荐/recommended/默认/default` 时才填，否则 `[]`）；`pendingQuestion` 增 `mustAskUser: boolean`；当 `recommendedAnswers` 为空时硬拒 `use_recommended`（错误码 `NO_RECOMMENDED_ANSWER`）。

#### D3（P0 · 交互契约）：多题挂起卡片结构丢失
- **证据**：[mcp/src/types.ts](../../../mcp/src/types.ts) 的 `PendingQuestion.questions` 是多题数组（HITL1-A 有 3 题），但 [mcp/src/tools.ts](../../../mcp/src/tools.ts) 与 [mcp/src/service.ts](../../../mcp/src/service.ts) 只接扁平 `selected?: string[]` + `custom?: string`，无题号映射。
- **解法**：`research_answer` 新增 `answers?: Array<{ id: string; selected?: string[]; custom?: string }>`，并保留 `selected`/`custom` 作为单题简写向后兼容。

#### D4（P0 · 零审批 UX & 上下文安全）：`research_report` 60KB 上下文炸弹 + 本机路径引诱越权读盘
- **证据**：[mcp/src/service.ts](../../../mcp/src/service.ts) 默认 `maxChars = 60_000` 会直接撑爆下游对话上下文；截断提示写 `...[truncated; read full file at /Users/.../readable-v1.md]`，不仅在 HTTP 模式泄露服务端 OS/目录结构，更会引诱沙箱内的 `ai_dsh_deals` 调 `read_file` 越界读盘触发 DSH 审批弹窗；同时缺 `offset` 分页与 `review`/`readiness`/`findings`/`evidence` 下钻入口。
- **解法**：默认隐藏本机绝对路径（仅显式 `--expose-local-paths` 开启，HTTP 模式默认禁止/告警）；`research_report` 支持 `view: "brief" | "full" | "artifact"` + `offset` / `maxChars` / `section` + `artifact` / `evidenceId`，截断尾注改为自包含续读指令（`offset` 或 `resourceUri`）。

#### D5（P0 · LLM 轨迹）：`research_status` 缺有界长轮询，盲 LLM 一接即发“轮询风暴”
- **证据**：DSH 默认 `DEFAULT_TOOL_CALL_TIMEOUT_MS = 60_000`（`vendor/dsh/packages/mcp/mcp-client/src/config.ts`），Claude Desktop / Cursor / 企业代理常在 30–60s 超时；当前无 `waitSeconds`、无进度投影、无 `nextAction`，无 `sleep` 的只读 Agent 会在几秒内连调几十次 `research_status` 耗尽轮次。
- **v2 SDK 实证陷阱**：`@modelcontextprotocol/server@2.2.0` 的 handler 第二参数是 **`ctx: ServerContext`**（取消信号 = **`ctx.mcpReq.signal`**，进度令牌 = **`ctx.mcpReq._meta?.progressToken`**，进度通知 = **`ctx.mcpReq.notify({ method: 'notifications/progress', params })`**），**不是** v1 的 `extra.signal`；已实证 `toNodeHandler` 会在 HTTP 客户端断连时干净触发 `ctx.mcpReq.signal` 中止（DSH v2.2.0 自动协商 2026-07-28 协议，per-request stream abort 干净回收）。
- **解法**：`research_status` 增加 `waitSeconds`（整数 `0..25`，默认推荐 `15`，远低于 30s/60s 超时），订阅内存 per-job 状态变更事件，状态一变或 `ctx.mcpReq.signal` 取消立刻返回并清理监听；客户端提供 `progressToken` 时顺带推送 `notifications/progress`。

#### D6（P0 · 零影子契约）：`hitl-resolver.ts` 藏有影子 `readiness.json` 解析器且 fail-open
- **证据**：[mcp/src/hitl-resolver.ts](../../../mcp/src/hitl-resolver.ts) 手写 `inspectWorkspaceReadiness`，存在 5 处与本仓正本 [review-readiness.ts](../../../packages/deep-research-pack/src/lib/review/review-readiness.ts) 脱节的 bug：
  1. 读取 `readiness.json` v2 闭集里根本不存在的 `summary` 字段；
  2. 不验 `version === 2`、不验重复键、不验 BUG-872（`PASS` 含 `critical > 0 || unverified > 0` 必须判非法）；
  3. 丢弃 `minor`、`unverified`、`rechecked_urls`、`round`、`conditional`；
  4. 按字典序选 `drt_*` 而非当前会话 `writeSlug` 或最新 `mtimeMs`；
  5. **fail-open 漏洞**：对 `UNKNOWN`（缺失/损坏）直接落入自动确认 `定稿（按现稿交付）`，当场撞碎 `validatePresentGuard`（`PRESENT_PREREQ_UNMET`）。
- **解法**：删除影子解析器，通过 pack 纯导出直接调用 `parseReadinessDeclaration`、`readinessOfSources`、`reviewVerdictOf` 与 `runTypeFromQuestionText`；仅 `verdict === 'pass'`（或 `quick_factual` 明确豁免）才自动定稿。

#### D7（P0/P1 · 交付正确性与偏好生效）：`sdk-runner.ts` 产物采集与交付判定的 5 处真实缺陷
- **证据**：[mcp/src/sdk-runner.ts](../../../mcp/src/sdk-runner.ts)：
  1. `files.sort().at(-1)` 字典序把 `v10.md` 排在 `v2.md` 前面；
  2. `readablePath ?? finalPath` 无条件偏爱旧 `readable-v1.md` 压过新 `final/v2.md`（BUG-887）；
  3. `session/wait` 任意正常返回都被盲标 `delivered`，即使 Lead 因 `PRESENT_PREREQ_UNMET` 或 `TOOL_FAILURE_CIRCUIT_OPEN` 中途停机根本没交付；
  4. `partial_unverified` 在还没写出 `final.md` 时不回退采集 `findings.md` / `review.md`，只吐出最后一句助理短文本；
  5. `summary` 取第一行非空文本（实测总是 `# Final — drt_xxx` 标题行）；且 `preferences.audience` 在 `hitl-resolver.ts` 被丢弃、英文偏好（`quick`/`comparison`/`en`）正则匹不到中文选项；`maxDurationMs` 只限单次 `session/wait`，未跨 `suspend→resume` 计总墙钟且超时错误码未区分 `JOB_TIMEOUT`。
- **解法**：复用 pack `finalVersionOf` / `preferredFinalPathOf` / `applyResearchRunEvent` / `runHealthOf` / `parseBriefDocument` + 开跑前用 `serializeDefaults` 写入隔离工作区 `research-defaults.json` + 中英双语规范别名匹配 + 真实 Executive Summary 提取。

#### D8（P1 · 协议卫生与企业运维加固）
- **协议层**（[mcp/src/tools.ts](../../../mcp/src/tools.ts) · [mcp/src/http-server.ts](../../../mcp/src/http-server.ts) · [mcp/src/index.ts](../../../mcp/src/index.ts)）：
  - `capabilities: { tools: {} }` 导致 SDK 默认上报虚假 `tools.listChanged: true` → 显式设为 `{ tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } }`；
  - 缺 MCP `ToolAnnotations`；
  - HTTP 缺 `Host` 头防 DNS-rebinding（`validateHostHeader`）、`origin !== null && origin !== ''` 放过空 `Origin: ` 头、关闭时未调 `await mcpHandler.close()`、缺 `onerror` 脱敏写 stderr、缺无鉴权 `GET /healthz`、缺 256KB body 上限（`413`）、缺非 loopback 明文 HTTP 启动告警；
  - Stdio 缺 `transport.onclose` 钩子（`stdout` EPIPE 时可能漏杀底层 worker）；
  - Server 版本号 `'0.4.21'` 硬编码 → 改从 `mcp/package.json` 读取；
  - `SECRET_LIKE_RE` 漏掉 `api_key=`、`Basic `、`x-api-key`、`DEEPSEEK_API_KEY=`、`?token=`。
- **服务与并发层**（[mcp/src/service.ts](../../../mcp/src/service.ts) · [mcp/src/bootstrap.ts](../../../mcp/src/bootstrap.ts)）：
  - `report.content` 全文塞进 `job.json` 且常驻 RAM（应将全文留在隔离工作区文件按需读取，`job.json` 只存紧凑元数据）；
  - `this.queue` 无上限（加 `--max-queued`，默认 20，超限报 `QUEUE_SATURATED`）；
  - 无历史任务 TTL / 数量上限 GC（加 `--job-ttl-hours` 默认 168h、`--max-retained-jobs` 默认 200，并清崩溃遗留 `*.tmp`）；
  - `idempotencyKey` 用不同 `topic`/`context`/`hitlMode` 重入时静默返回旧任务 → 存 `requestFingerprint`（SHA-256），不匹配抛 `IDEMPOTENCY_CONFLICT`；
  - `bootstrap.ts` 多进程并发启动共享 `DSH_HOME` 时 `rmSync` + `cpSync` 存在竞态 → 加版本/内容戳检测与同目录临时 staging + 原子切换。

### 3. 消费者矩阵实证：为什么必须走「Tool-First + Resource 镜像」双面架构

| 消费者形态 | Tools | MCP Resources 对 LLM 自主可见？ | 工程结论 |
|---|---|---|---|
| DSH（`dsh-mcp-client` + `dsh-mcp-resources`） | 原生 | **条件可见**（仅挂载 `mcp-resources` 时自动注 `list_mcp_resources` / `list_mcp_resource_templates` / `read_mcp_resource`；无文本分页） | 声明 `capabilities.resources` 对 `maxInstructionBytes: 1` **0 字节影响**；未装 `mcp-resources` 零报错；装了则天然过 `DEALS_WRITE_VERB_PATTERN` 且支持 `resource_link` |
| Claude Desktop | 原生（按 `readOnlyHint` 免审批） | **否**（仅人类 UI `+` 手动附加） | 只放 Resource 的能力对 Claude 不可见 |
| Cursor / LangGraph / 通用企业编排器 | 原生 | **大多否**（Tool-only 是最大公约数） | **Tools 必须 100% 自完备** |
| VS Code / MCP Inspector / 程序化 SDK | 原生 | **是** | Resource 镜像提供极佳结构化浏览与 URI 引用 |

---

## 方案与取舍

### 1. Pack 零影子导出：`dsh-deep-research-pack/domain`（复用 `./hitl` 模式）

新建零 Cordis / 零 React / 零 Node I/O 的纯子路径导出 `packages/deep-research-pack/src/domain.ts`（单文件 `.d.ts` 闭包，不泄露 `@deepseek-ai/*` 类型），同步登记 5 处守卫文件（`tsconfig.host.json`、`tsdown.config.ts`、`package.json` `files`/`exports`、`tests/fixtures/shipped/type-closure.json`、`tests/checks/repo/shipped-surface.test.ts`）：
- **方法与默认真源**：重导出 `BUILTIN_PREFERENCES`（5 个内置方法 `事实核查` / `领域地图` / `主张核查` / `方案比较` / `时间线与信号`）+ `builtinWhenToUse` + `BASELINE_DISCIPLINES` + `EFFORT_BANDS` / `OUTPUT_SHAPES` / `SOURCE_FAMILIES` + `serializeDefaults`（供 `service.ts` 写入隔离工作区 `research-defaults.json`）；并补轻量的中英规范别名表供 `hitl-resolver.ts` 双向匹配。
- **审稿与进度真源**：在 `review-readiness.ts` 为 `ReadinessDeclaration` 无破坏补回已校验的 `round?: number; at?: string`；重导出 `parseReadinessDeclaration` / `readinessOfSources` / `reviewVerdictOf` / `runTypeFromQuestionText` / `readClaimsAndVerdicts` / `foldEvidenceMatrix` / `parseEvidenceMeta` / `sourceTierBreakdownOf` / `parseBriefDocument` / `finalVersionOf` / `readableVersionOf` / `preferredFinalPathOf` / `initialResearchRunState` / `applyResearchRunEvent` / `runHealthOf`。
- **新增两支无 locale 纯投影函数**：
  - `projectBundleProgress(...)`：输入盘上文件存在态 + `evidence` / `readiness` / `claims` + 实时事件状态，输出确定性 `stage`（`initializing | intake | planning | scouting | evidence_mining | synthesis | review | reader_prep | hitl2_pending | delivered`）、`evidenceCount`、`gapCount`、`reviewCounts`、`claimsCounts` 与 `guardBlock`。
  - `extractExecutiveSummary(...)`：严格按优先级 `final/brief-vN.json (thesis.headline + verdict)` → `final/readable-vN.md (## 结论/Conclusion)` → `final/vN.md (## 决策摘要/Executive Summary/答案)` → 跳过 H1 与元信息引用的首段正文，彻底告别 `# Final — drt_xxx` 伪摘要。

### 2. MCP 协议元数据与零退化 Schema 契约

- `serverInfo`：`{ name: 'dsh-deep-research-mcp', version: pkg.version }`，**严格省略 `instructions`（0 字节）**；
- `capabilities`：`{ tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } }`；
- 所有 5 个工具：
  - `inputSchema`：全部为扁平 `type: "object"` + 明确 `properties`（零根级 `oneOf`/`anyOf`/`allOf`，零 `$schema`/范围关键字溢出至线协议），运行时保留完整 Zod + `.superRefine()` 强校验；
  - `outputSchema`：通过 `fromJsonSchema` 注册纯 DSH 合法子集 JSON Schema；成功返回同时提供 `structuredContent` 与 `content: [{ type: 'text', text: JSON.stringify(payload) }]`（`isError: true` 时仅发脱敏 `content`、不发 `structuredContent`）；
  - `annotations`：全部填齐 4 个布尔提示（`readOnlyHint` / `destructiveHint` / `idempotentHint` / `openWorldHint`）；
  - `description`：在 0 字节 `instructions` 约束下，直接写清**调用时机、预计耗时、状态跃迁规则与失败/未过审披露纪律**（对标 `vendor/dsh/packages/computer-use/cua-mcp/src/server.ts`）。

### 3. 五个纯安全动词 Tools 完整规格（全部 100% 穿透 `DEALS_WRITE_VERB_PATTERN`）

| 工具名 | `annotations` | 核心入参（全扁平对象） | 核心出参 & HATEOAS `nextAction` |
|---|---|---|---|
| `research_inquire` | `readOnly: false, destructive: false, idempotent: true, openWorld: true` | `topic` (1..2000), `context?` (≤16000), `hitlMode?` (`auto_all` / `auto_hitl1_only` / `interactive_bridge`), `preferences?` (`method` 动态列出 5 内置方法真源、`depth` `quick\|standard\|deep`、`language`、`audience`、`maxAutoReruns` 0..3、`maxDurationMs`), `idempotencyKey?` | `{ jobId, topic, status, hitlMode, deduplicated, createdAt, nextAction }`（撞不同载荷抛 `IDEMPOTENCY_CONFLICT`） |
| `research_status` | `readOnly: true, destructive: false, idempotent: true, openWorld: false` | `jobId`, `waitSeconds?` (`0..25`, **默认推荐 `15`**；终态/挂起 0ms 立即返；运行中状态一变或 `ctx.mcpReq.signal` 中止立即返) | `{ jobId, topic, status, hitlMode, progress: { stage, slug, runType, method, elapsedSec, evidenceCount, gapCount, hitlStepsCompleted, autoReruns, maxAutoReruns, guardBlock? }, updatedAt, reportReady, verified, readinessDetails?, claimsSummary?, pendingQuestion? (含 mustAskUser), recommendedNextPollSec?, nextAction, error? }` |
| `research_answer` | `readOnly: false, destructive: true, idempotent: false, openWorld: true` | `jobId`, `action` (`reply_question` / `use_recommended` / `abort`), `questionId?`, `answers?` (`[{ id, selected?, custom? }]`), `selected?`, `custom?`, `reason?` | `{ jobId, status, updatedAt, nextAction }`（`.superRefine` + Service 强校验 `questionId`；空 `recommendedAnswers` 硬拒 `use_recommended`） |
| `research_report` | `readOnly: true, destructive: false, idempotent: true, openWorld: false` | `jobId`, `view?` (`brief` / `full` / `artifact`, **默认推荐 `brief`**), `section?`, `artifact?` (`readable` / `final` / `findings` / `review` / `readiness` / `evidence_list` / `evidence`), `evidenceId?`, `offset?` (≥0), `maxChars?` (256..60000；`brief` 默认 6000，`full`/`artifact` 默认 12000) | `{ jobId, status, verified, readinessDetails, claimsSummary?, verificationWarning?, view, artifact, summary, outline?, content, offset, returnedChars, totalChars, hasMore, nextOffset?, availableArtifacts, resourceUri, localPaths? (仅 --expose-local-paths), nextAction }` + `resource_link` 内容块；`partial_unverified` 强制置顶 `[!WARNING] UNVERIFIED PARTIAL DRAFT` 横幅 |
| `research_list` | `readOnly: true, destructive: false, idempotent: true, openWorld: false` | `status?` (`JobStatus`), `limit?` (`1..50`, 默认 10) | `{ jobs: [{ jobId, topic, status, verified, readiness, createdAt, updatedAt }], total }` |

> **工具数取舍**：从 4 增至 **5**（仅新增 `research_list` 解决会话压缩/重启后 `jobId` 找回，方法目录动态嵌入 `research_inquire.preferences.method` 描述 + `deep-research://methods` Resource，产物下钻收口进 `research_report(view="artifact")`），既不膨胀工具槽位又保证 Tool-only 客户端 100% 完备。

### 4. 只读 MCP Resources 镜像 & 硬化文件读取器

共用同一套硬化读取器（`JOB_ID_RE` + `EVIDENCE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/` 拒 `..` + `lstatSync` 仅允许普通文件拒 symlink/hardlink + `realpathSync` 严格限定在 `bundleDir + sep` 内 + 512KB 单次读上限 + `sanitizePublicError`）：
- 静态 Resource：`deep-research://methods`（JSON 方法目录，直读 `domain`）、`deep-research://jobs`（近期任务列表）；
- URI Template：`deep-research://jobs/{jobId}/report`、`.../readiness`、`.../review`、`.../findings`、`.../evidence`、`.../evidence/{evidenceId}`。

### 5. `SdkResearchRunner` / `ResearchService` / `HttpServer` / `Bootstrap` 根治项

- `SdkResearchRunner`：监听 `session.event` 实时折叠 `applyResearchRunEvent` + `runHealthOf`，绑定真实 `writeSlug` / `deliveredPath`；若 `session/wait` 结束但未达成真实交付条件（缺 `final/vN.md` 或被守卫熔断），绝不误标 `delivered`，自动降级为 `partial_unverified` 或 `failed` 并附带真实 guard error code；统一追踪跨 `suspend→resume` 累计 `maxDurationMs`（超时返回 `JOB_TIMEOUT`）。
- `ResearchService`：加 per-job `EventEmitter` 支撑 `waitSeconds` 事件即时唤醒；`report.content` 不再写入 `job.json` 或常驻内存（仅存紧凑报告元数据 + 持久化 `bundleSlug`，按需走硬化读取器现读）；加 `requestFingerprint` 幂等冲突检测、`maxQueuedJobs`（`QUEUE_SATURATED`）与 TTL/保留数自动 GC + 启动扫 `*.tmp`。
- `http-server.ts` & `index.ts` & `bootstrap.ts`：补 `Host` 头校验、修空 `Origin:` 绕过、加无鉴权 `GET /healthz`、256KB body 上限（`413`）、`await mcpHandler.close()`、`onerror` 脱敏写 stderr、非 loopback 明文 HTTP 警告、stdio `transport.onclose` 兜底收割、版本读 `package.json`、扩充 `SECRET_LIKE_RE`、`bootstrap` 戳校验 + 原子 staging 目录切换。

### 6. 不在本卡范围（Out of Scope）

- 绝对不修改 `vendor/dsh/` 任何文件；
- 不修改人类 Web 壳 [cordis.patch.yml](../../../packages/deep-research-pack/cordis.patch.yml)；
- 不修改下游 `ai_dsh_deals` 仓库；
- 不引入 MCP Tasks 实验扩展（DSH 0.3.0-rc.4 `mcp-client` 明确拒绝 `taskSupport: 'required'`）。

---

## 判据形状

- **权威事实**：任务元数据与状态以 `<jobsRoot>/<jobId>/job.json`（原子写、不含大正文）为权威；研究阶段、证据矩阵、Critic 裁决与交付终局以 `<jobsRoot>/<jobId>/workspace/drt_<bundleSlug>/` 盘上文件 + `dsh-deep-research-pack/domain` 纯解析函数为唯一权威（零影子解析器）。
- **读取方**：`research_status`、`research_report`、`research_list`、MCP Resources、`HitlResolver` 与 T0–T4 自动化测试。
- **坏输入**：
  - 非法 `jobId`/`evidenceId`、包含 `..`/`/`/空字节或 symlink 指向 `bundleDir` 外 → 显式错误拒收（绝不读盘）；
  - `idempotencyKey` 载荷指纹不一致 → `IDEMPOTENCY_CONFLICT`；
  - `clarification` 无显式推荐时调 `use_recommended` → `NO_RECOMMENDED_ANSWER`；
  - `readiness.json` 缺失/畸形/BUG-872 矛盾 → 判非法/降级，绝不放行 `定稿`；
  - 队列满 → `QUEUE_SATURATED`；HTTP 坏 `Host`/空或恶意 `Origin`/超 256KB body/错 Bearer → 403/413/401。
- **旧形态**：V1 4 工具旧调用形态保持平滑兼容（`research_answer` 保留 `selected`/`custom` 单题简写；`research_report` 通过 `view: "full"` 读正文；`research_status` 支持 `waitSeconds: 0` 立即返回；`--expose-local-paths` 可选回退本地路径字段）；同步更新 `mcp/README.md`、`mcp/AGENTS.md`、`mcp/sandbox/` 与 `deals-guard-compat.spec.ts` 契约锁。
- **反证**：在既有 N1–N14 基础上新增 **N15–N26 先红后绿负控矩阵**（见下表），全部实证注入缺陷必红 → 修复重绿。

---

## 验收标准

| Behavior | Class | Input/state | Pass/fail signal | Negative/recovery（新增 N15–N26） | Evidence owner | Human judgment |
|---|---|---|---|---|---|---|
| Pack 零影子导出 `dsh-deep-research-pack/domain` | Deterministic logic | `src/domain.ts` + 5 处守卫文件更新 | `pack.e2e`、`shipped-surface`、`src-lib-faces`、`typecheck` 全绿；`.d.ts` 闭包零 `@deepseek-ai/*` 污染；`ReadinessDeclaration` 带 `round`/`at` | **N15**：`hitl-resolver.ts` 恢复影子解析或放行 `UNKNOWN`/BUG-872 矛盾 `PASS` → T0 必红 | `pnpm test` + `pnpm test:mcp` + `pack.e2e` | 无 |
| 线协议 Schema（DSH PTC + 跨厂商）与 `outputSchema`/`annotations` | Deterministic logic | 真实 `tools/list` + `tools/call` 线输出过 DSH `assertSupportedJsonSchema` 与 `AjvJsonSchemaValidator` | 5 工具均通过 `DEALS_WRITE_VERB_PATTERN`；`instructions` 0 字节；`capabilities.tools.listChanged === false`；全部 `inputSchema`/`outputSchema` 零根级 `oneOf`/零 `$schema` 且通过 DSH PTC 类型推导；成功带 `structuredContent`、失败不带 | **N16**：给任一工具重新引入根级 `oneOf` 或原始 Zod 4 `$schema` → 线协议契约测试必红；**N17**：把 `research_list` 改含写动词 → 防火墙断言必红 | `mcp/tests/unit/deals-guard-compat.spec.ts` + `checks/smoke/mcp-contract.entry.ts` | 无 |
| `clarification` 无假推荐 + 多题 `answers[]` | Deterministic logic | 歧义问询卡 + 3 题 HITL1 卡 | `clarification` 的 `recommendedAnswers` 为 `[]` 且 `mustAskUser === true`；`use_recommended` 报 `NO_RECOMMENDED_ANSWER`；多题 `answers[]` 逐题准确回传 | **N18**：`fallbackToFirst` 改回 `true` 或放行空推荐 `use_recommended` → T0 必红 | `mcp/tests/unit/hitl-resolver.spec.ts` + `service-idempotency.spec.ts` | 无 |
| `research_status` 长轮询 + 实时盘面进度 + `nextAction` | Orchestration | 运行中任务 + 状态跃迁 + 客户端中途 cancel / HTTP 断连 | `waitSeconds` 遇状态变化 `<100ms` 即时唤醒；`ctx.mcpReq.signal` 中止零泄露监听；`progress` 准确反映盘面阶段与证据数；`progressToken` 触发 `notifications/progress` | **N19**：忽略 `ctx.mcpReq.signal` 或不唤醒 → T0/T2 超时或泄露检测必红 | `mcp/tests/unit/service-idempotency.spec.ts` + `mcp-contract.entry.ts` | 无 |
| `research_report` 分层分页 + 证据/审稿下钻 + 路径防泄露 + MCP Resources | Orchestration | 大报告（>20k）+ `v2/v10` + `partial_unverified` + 越权 symlink | 默认 `view: "brief"` 返回真摘要/目录/质量徽章；`offset` 完整拼回全文；默认响应零本机绝对路径；`partial_unverified` 置顶强警示横幅；`v10 > v2` 且新 `final/v2` 不被旧 `readable-v1` 覆盖；MCP Resources 全通（含真实 DSH `dsh-mcp-resources` 挂载） | **N20**：截断尾注含本机路径 → 必红；**N21**：`../` 路径穿越或 `evidence/` 内 symlink 指向外部凭据文件 → 必拒；**N22**：`v10`/`v2` 字典序错选 → 必红 | `mcp/tests/unit/` + `mcp/sandbox/boot-consumer-dsh.ts` + `mcp-contract.entry.ts` | 无 |
| `SdkResearchRunner` 交付真判与 `research-defaults.json` 注入 | Orchestration | 真 `deep-research-sdk` + `ScriptedMessagesSseServer` | Lead 因守卫停机未 `present` 时绝不标 `delivered`；`partial_unverified` 无 `final.md` 回退 `findings.md`；`preferences` 写入 `research-defaults.json` 且双语匹配生效 | **N23**：无 `final/vN.md` 仍标 `delivered` → T1 必红 | `checks/smoke/mcp-contract.entry.ts --suite=sdk-wire` | 无 |
| 安全与运维加固（HTTP/stdio/Service/Bootstrap） | Orchestration | 恶意 `Host`/空 `Origin:`/超 256KB body/`GET /healthz`/串单 `idempotencyKey`/超队列上限/TTL GC/stdout EPIPE | 坏 `Host`/空 `Origin:` → 403；超 body → 413；`/healthz` → 200（无敏感信息）；不同 topic 同 key → `IDEMPOTENCY_CONFLICT`；超队列 → `QUEUE_SATURATED`；TTL 过期清理且不误删活跃任务；`job.json` 不内嵌大正文 | **N24**：放过空 `Origin:` 或坏 `Host` → T2-C 必红；**N25**：串单 `idempotencyKey` 静默返回旧单 → T0 必红；**N26**：超队列无反压 → T0 必红 | `mcp/tests/unit/` + `mcp-contract.entry.ts --suite=mcp-wire` | 无 |
| 全链路回归、3× 抗抖动与真模型 T4 | E2E / Model | `verify` + `test` + `test:mcp` + `typecheck` + `lint` + `dup` + `release:check` + T1–T3 3× + T4 | 全部 exit 0；T4 真模型通过 V2 契约完成交付（含真实 `progress`、`brief` + `full` + `evidence_list` 读取、零孤儿） | 缺 key 时 T4 显式 exit 2（未跑≠通过） | `checks/smoke/mcp-contract.entry.ts` + `probes/behavior/mcp-sdk-e2e-probe.ts` | 抽检 1 份 V2 `brief` + `status.progress` 实际输出体验 |

---

## 关闭条件

- 上述 `## 验收标准` 全部机器项绿灯，新增负控 N15–N26 与既有 N1–N14 全部完成先红后绿实证留档；
- `source tools/env.sh && pnpm build && pnpm verify && pnpm test && pnpm test:mcp && pnpm typecheck && pnpm lint && pnpm dup && pnpm release:check && pnpm mcp:sim && pnpm mcp:consumer-dsh` 全绿；
- `node checks/smoke/mcp-contract.entry.ts --suite=all` 连续 **3/3 遍**无 flake，`probes/behavior/mcp-sdk-e2e-probe.ts` 实跑 exit 0（并更新 `_dist` 安装包保持 `release:check` 绿灯）；
- 完成独立对抗交付自审并根治发现项；
- 写出 `notes/implemented/architecture/2026-12-22-mcp-v2-enterprise-interface-and-domain-exposure.md` 并在同变更将本卡归档至 `_backlog/_archived/settled_issues/`。
