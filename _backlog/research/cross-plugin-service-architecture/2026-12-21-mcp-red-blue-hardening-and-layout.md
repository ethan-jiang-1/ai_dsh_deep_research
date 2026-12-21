---
topic: MCP 服务化方案红蓝对抗、他人可用性交付契约、测试模拟环境与根目录归属判断
intent: 对「Phase 0 壳核分离 + Phase 1 根目录 mcp/ 独立服务 + HitlResolver」开展 12 轮源码级红蓝攻防，落定 4 工具最小契约、他人 3 步开箱体验与顶层 mcp/ 根目录准入设计（已按双路中立红队审计修正）
---

# MCP 服务化红蓝对抗、他人交付契约与顶层 `mcp/` 设计

> 前置机制锚点见 [机制底账与双向耦合审计](2026-12-21-dsh-mechanisms-and-coupling-audit.md) 与 [架构方案与 HITL 设计](2026-12-21-architecture-options-and-hitl-design.md)；零人工全自动测试架构（T0–T4）与 14 条负控矩阵见 [零人工自动化测试篇](2026-12-21-zero-human-automated-testing-plan.md)。

---

## 1. 十二轮红蓝对抗（基于 DSH 0.3.0-rc.4 与 `ai_dsh_deals` 真实源码）

| 轮次 | 红方攻击（真实源码陷阱） | 蓝方硬反制（结构性设计） | 验收层 |
|---|---|---|---|
| **R1 · SDK 无关会话与取消方法** | `sdk/protocol/README.md:149` 无 `session/close` 与 `prompt/cancel`。共用 1 个子进程取消会炸死并发任务并泄漏内存。 | **一任务一隔离 SDK Worker 进程** + 有界并发槽（默认 2）；每条任务独占 `<serviceHome>/runs/<runId>/`；取消 = `worker.close()` 精准收割单任务整树。 | T0 + T1 |
| **R2 · MCP 60s 超时 + 重连重发 + stdio Probe** | `mcp-client/README.md:27,54,274`：默认 60s 超时、重连自动重发 1 次、stdio 协商先启临时 probe 进程再启正式进程。 | `research_inquire` 异步返 `runId`（`waitSeconds ≤ 30`）+ **`clientRequestId` 幂等去重** + 轻启动无排他锁（首次调用才惰性拉 Worker）。 | T0 + T2 |
| **R3 · `dsh-mcp-client` 剥离环境变量** | `mcp-client/README.md:187`：`scrubbedParentEnv()` 剥离全部 `*KEY*/*TOKEN*/DSH_*`，直接 401。 | ① DSH 原生 `expandTemplates: true` + `${credential:DEEPSEEK_API_KEY}`（日志 `[redacted]`）；② HTTP 常驻读 `<serviceHome>/.credentials.yaml`；③ `doctor` 启动前预检。 | T2 + T3 |
| **R4 · 装配陷阱 & 他人无 `vendor/dsh`（红队新补）** | ① `dsh plugin add` 进 `dsh.profile.bundles` 会激活整个 Web 壳（28+ UI 警告 + `research-startup` 挂 `FIBER_PENDING`）；不装进 `<profile>/node_modules/` 又会让 `createRequire(baseUrl)` `MODULE_NOT_FOUND`；② `@deepseek-ai/dsh-sdk-client` 强依赖巨型 `@deepseek-ai/dsh`，且当前 pack 为 `staged` 本地 tarball；③ `sdk-app` 含 `skill-office` 与 `action-cards`/`*recommendations` 污染 Lead。 | ① `deep-research-sdk` profile 的 `dsh.profile.bundles` **只保留官方 3 项**（`dsh-base`/`dsh-sdk-app`/`dsh-sdk-preset`），将 `dsh-deep-research-pack` 装进 `dependencies` 但不入 `bundles`，经多 `--patch` 挂 `core.patch.yml` + 7 presets/workers + 独立运行 overlay（含 `default: lead`、关 `skill-office` 与推荐行）；② `mcp/` 内置 **~200 行零 `@deepseek-ai/dsh` 强依赖 stdio JSON-RPC 客户端**，直接复用本机 `dsh`；③ 协议层用 `@modelcontextprotocol/server@2.2.0` + `@modelcontextprotocol/node@2.0.0`（对齐 lockfile v2）；④ `doctor` 支持 `--pack-source <tgz\|dir\|spec>`，T3 用 `pnpm pack` 打包。 | T1 + T3 |
| **R5 · `ASK_CANCELLED` 反触发续步 & `requestId` 失效（红队 P0 修正）** | `sdk/server/user-questions.ts:59-62` + `core/tools/pipeline.ts:392-403` + `agent-loop/agent.ts:588-600` 实证：返回 `{ cancelled: true }` 会把 `ASK_CANCELLED` 当普通 `isError` 喂回活着的 Lead LLM，Lead 会在同 turn 继续推理甚至被 `goal-round-driver` 拉起新一轮！且重启后 `requestId` 失效。 | **禁止用 `{ cancelled: true }` 做休眠！** L2 触发 `suspend` 时：先原子落盘 `job.json`（含 `sessionId`, `status: 'suspended_waiting_caller'`, `pendingQuestion`）→ **直接调 `worker.close()`**（源码实证：`agent-loop` 走 `disposed` 写入合法 `tool/result (ABORTED)` + `turn/end (disposed)` 并 flush，零多余 LLM 调用，且 `goal-round-driver` 仅 `disarm` 不续轮！）；之后 `research_answer` 启新进程调 `session/resume` 送入结构化答复续跑！ | T0 + T1 |
| **R6 · `deals` 防火墙拦截动词与明文 HTTP（红队新补）** | `ai_dsh_deals` `guard-policy.ts:33-44,160-171,446,521`：① `WRITE_VERB_LIST` 拦 `reply/cancel/submit/create/run/dispatch`；② 强制 `maxInstructionBytes: 1`；③ 对 `streamable-http` 硬校 `^https://` 拒绝 `http://127.0.0.1`；④ 要求 `allowedMcpTools`、`sessionConnectorScopes`、`toolCatalogHashes`。 | ① `serverInfo.instructions` 强制 0 字节；② 4 工具命名全避黑名单：`research_inquire / research_status / research_answer / research_report` + 静态确定性 Schema；③ 对接 `deals` 示例 **`deals-butler.overlay.yml` 默认采用 `transport: stdio`**（100% 原生过墙）并列清 4 项配置前提；HTTP 模式注明面向支持 loopback HTTP 的其他客户端。 | T0 + T2 |
| **R7 · `approval/request` 越权与接线顺序（红队新补）** | `DeepSeekHarnessOptions` 无 `onApprovalRequest` 字段，未先挂请求监听就 `start()` 会抛 `SdkProtocolError`；未设 `approvalRequests: true` 无法兜底越权审批。 | 轻量 SDK 客户端在握手发 `approvalRequests: true` **之前**注册确定性 `approval/request` 处理器：工作区正常路径零审批，任何越权审批请求**一律 fail-closed 返回 `{ outcome: 'rejected' }`** 并记审计日志。 | T0 + T1 |
| **R8 · 出境泄密 & 入境 Prompt Injection** | `deals` 模型可能粘贴内部毛利/底价进调研入参；外网恶意网页可能借报告注入 `deals`。 | `research_inquire` 强结构化字段 + 长度上限，禁自由大段粘贴；`research_report` 仅返结构化 JSON；`deals` 维持 `read-only` 沙箱。 | T0 |
| **R9 · `HitlResolver` 分类漂移 + `FAIL` 撞 `validatePresentGuard`（红队 P0 修正）** | ① `hitlKindFromArgs` 未拆 `hitl1_intake`/`hitl1_plan`；② `validatePresentGuard`（`guards/policy.ts:686-700`）对非 `quick_factual` 硬要 `readiness === PASS` 才放行 `present`，故 `FAIL` 超限不能回「定稿」；③ 裸回「补研究」会触发 `rerun-triage` 二次追问。 | ① `research-projection.ts` 单一正本导出 `classifyHitlCard`（`hitl1_intake \| hitl1_plan \| hitl2_delivery \| clarification`）并由 `src/index.ts` 再导出；② `FAIL` 且 `autoReruns < 1` 回 `补研究` 必须带 `custom` 列清缺口并明示免二次分诊直接动手；③ `FAIL` 达上限**不让 Lead 调 `present`**，由 `ResearchService` 直接收割盘上 `final/readable.md` + `readiness.json` 标 `partial_unverified` 并关 Worker；④ 加通用 `resolverTimeoutMs` 兜底。 | T0 + T1 |
| **R10 · stdio 孤儿进程 + HTTP 暴露安全** | 父管道断开留僵尸子进程继续烧钱；HTTP 无鉴权或监听 `0.0.0.0` 被局域网滥用。 | 监听 `stdin end/close` + `SIGINT/SIGTERM` 原子标 `interrupted` 并并发收割全部 Worker（await OS PID 退出）；HTTP 强制只绑 `127.0.0.1` + Bearer Token（`0600`）+ `Origin` 校验。 | T2 |
| **R11 · MCP 单向协议与 L1 边界（审稿 P0 修正）** | MCP 无 Server→Consumer LLM 回调通道，不能假装 Server 主动调 `deals` 代答。 | Phase 1 MCP 明确为两态：`auto`（L0）与 `caller_managed`（挂起暴露 `pendingQuestion`，消费方拉取后自行决定代答或问人再调 `research_answer`）；真回调式 L1 明确归 Phase 2 同进程 Cordis Service。 | T0 + T1 + T2 |
| **R12 · `startMockLlmServer` 无法脚本化多步工具（红队新补）** | `vendor/dsh` `llm-mock-server` 硬编码单一 `mock-call-1` 与静态工具名，无法驱动多轮 HITL/写盘/`present` 脚本。 | T1 自写 ~100 行纯 `node:http` `ScriptedMessagesSseServer`（监听 `127.0.0.1:0`，走 `DEEPSEEK_BASE_URL` 环境变量路由，按 `(stepIndex, req)` 吐标准 Anthropic Messages SSE 帧），`startMockLlmServer` 仅留作传输故障测试。 | T1 |

---

## 2. 落地级 MCP 工具契约（4 工具最小完备集）

所有工具严格遵守：**`serverInfo.instructions = ""`（0 字节）**、**全避 `deals` `WRITE_VERB_LIST`**、**静态确定性 JSON Schema**、**单次调用永远 < 35s**。

| 工具名（暴露为 `mcp__deep_research__<name>`） | 语义 | 核心入参（Discriminated Union 精确约束） | 核心出参 |
|---|---|---|---|
| `research_inquire` | 提交外部公开调研任务（幂等异步） | `clientRequestId`（必填幂等键）、`topic`（≤120 字）、`entities[]`、`questions[]`（1–5 问）、`depth`（`quick_factual` \| `standard` \| `due_diligence`）、`timeWindow`、`language`、`lenses[]`、`hitlPolicy`（`{ mode: 'auto' \| 'caller_managed', humanWaitTimeoutSec?, fallback: 'recommended' \| 'suspend', maxAutoReruns?: 1, maxPlanRevisions?: 1 }`）、`waitSeconds?`（0–30，默认 0） | `{ runId, status, reusedFromIdempotency, phase, pendingQuestion?, report? }` |
| `research_status` | 查询调研进度、阶段、终态与挂起问题（纯只读） | `runId` | `{ runId, status: 'queued'\|'running'\|'waiting_caller_input'\|'suspended_waiting_caller'\|'delivered'\|'partial_unverified'\|'aborted'\|'failed'\|'interrupted', phase, slug, elapsedSec, wavesCompleted, evidenceCount, pendingQuestion?, errorSummary? }` |
| `research_answer` | 回答挂起问题或中止任意非终态任务（Discriminated Union） | 分支 A（回答挂起题，仅 `waiting_caller_input \| suspended_waiting_caller` 合法）：`{ runId, kind: 'reply_question', questionId, answers: [{ id, selected[], custom? }] }` 或 `{ runId, kind: 'use_recommended', questionId }`；<br>分支 B（中止任意非终态，无需 `questionId`）：`{ runId, kind: 'abort', reason? }`（对已终态返回幂等终态信息） | `{ runId, status: 'running' \| 'resuming' \| 'aborted', resumedFromDisk: boolean }` |
| `research_report` | 只读拉取完结任务的结构化结果、核验摘要与证据卡片 | `runId`、`section?: 'summary' \| 'claims' \| 'evidence' \| 'full'`、`maxChars?` | `{ runId, status, readiness: 'PASS'\|'FAIL'\|'UNKNOWN', summary, briefJson, claims[], evidence[], unverifiedGaps[], artifacts: { bundleDir, finalMdPath, readableMdPath }, hitlAuditLog[] }` |

---

## 3. 根目录开辟 `mcp/` 顶层目录蓝图（已获 2026-12-21 用户确认）

### 为什么走 `checks/root-layout.json` 正式准入新建顶层 `mcp/`
1. **第一眼坐标系**：把深研从「单个 Web UI 插件」升维为「人类 Web 插件（`packages/deep-research-pack/`）+ 独立 MCP 服务与测试台（`mcp/`）」双面能力，任何人开仓第一眼可见；
2. **合规不破纪律**：按 [`docs/contracts/git-boundary.md`](../../../docs/contracts/git-boundary.md) §根目录准入，同变更落 `notes/implemented/` 决策 Note（反引号点名 `` `mcp/` ``）+ 登记 `checks/root-layout.json`；
3. **高内聚、零污染纯插件包**：`packages/deep-research-pack/` 保持零 runtime `dependencies`，`mcp/` 独立承担 MCP v2 协议、轻量 SDK 客户端、模拟器与纯单测。

```text
mcp/                              ← 新增 tracked 顶层目录（登记 checks/root-layout.json + 决策 Note）
  README.md                       ← 30 秒上手：doctor / stdio & HTTP 接入 / 模拟器与测试命令
  AGENTS.md                       ← 子树开发约束
  package.json                    ← 独立可发布包 `dsh-deep-research-mcp`（bin: dsh-deep-research-mcp）
  tsconfig.json                   ← 严格 TS 工程
  src/
    index.ts                      ← MCP Server 入口（--transport stdio | http 双模式）
    service.ts                    ← ResearchService（一任务一 Worker + 幂等 + 原子 job.json）
    hitl-resolver.ts              ← HitlResolver（auto / caller_managed + 看门狗 + disposed→resume）
    sdk-client.ts                 ← ~200 行零 @deepseek-ai/dsh 强依赖 stdio JSON-RPC 客户端
    sdk-runner.ts                 ← 真实 deep-research-sdk 驱动（先挂 approval/user-question 再 initialize）
    fake-runner.ts                ← 确定性 Fake Runner（供 T0/T2/T3/模拟器离线秒跑）
    bootstrap.ts                  ← dshBin 自动探测 + deep-research-sdk profile 幂等初始化（--pack-source）
    doctor.ts                     ← 一键体检 + --probe-mock + 输出可粘贴 dsh-mcp-client YAML
    tools.ts                      ← 4 工具静态 Schema（0 字节 instructions）
  sandbox/                        ← 本仓自带消费者模拟器与接入示例
    sim-consumer.ts               ← 终端交互模拟器（pnpm mcp:sim，支持 --runner fake | real）
    boot-consumer-dsh.ts          ← 一键拉起隔离 DSH 消费端真联调（pnpm mcp:consumer-dsh）
    examples/
      deals-butler.overlay.yml    ← 对接 ai_dsh_deals 的标准 stdio dsh-mcp-client 配置示例（含 4 项防火墙前提）
      http-client.example.ts      ← 其他支持 loopback HTTP 客户端直连示例
  tests/
    unit/                         ← T0 纯逻辑与 fast-check 属性测试（零子进程/零网络，严格守 layering）
      hitl-resolver.spec.ts
      service-idempotency.spec.ts
      deals-guard-compat.spec.ts
```

### 仓级 7 处同步接线清单（Phase 1 同变更一次绿）
1. `checks/root-layout.json` 登记 `mcp` + 配套 `notes/implemented/architecture/...` 决策 Note（与 `mcp/` 同一次 `git add`）；
2. `.gitignore` 忽略 `mcp/lib/`；
3. `pnpm-workspace.yaml` 加 `- mcp`；
4. `tsconfig.json` 加 `{ "path": "./mcp" }`，且**根 `package.json` 同步接通** `build`、`typecheck`、`typecheck:noemit`、`lint:staged`、`lint:type-aware` 与 `test:mcp`（及按需更新 `tests/checks/test-infra/layering.test.ts:136` 或保持 `pnpm test` 3 project + 独立 `pnpm test:mcp` 并入 CI，避免空转跳过！）；
5. `vitest.config.ts` 新增 `mcp` project（`include: ['mcp/tests/unit/**/*.spec.ts']`）；
6. `checks/verify/gates/f-repo.ts` 的 `host-paths` `LIVE_PREFIXES` 加 `'mcp/'` + 根 `AGENTS.md` 布局表登记 `mcp/`；
7. 真进程/真协议/干净室慢测（T1+T2+T3）统一收束进 **`checks/smoke/mcp-contract.entry.ts`**（登记为 `tier: "dev-only", cost: "slow"` 符合 `smoke-cost-budget` 11/11 上限，并配路径触发 workflow `.github/workflows/mcp.yml` 不占 required/nightly 槽位）；所有运行态统一落 **`runtime/smoke-workspace/e2e-mcp-*`**。

---

## 4. 面向「另外一个人」的 3 步开箱体验

1. **安装与一键体检**：
   ```sh
   dsh-deep-research-mcp doctor [--pack-source <local-tgz|dir|npm-spec>]
   ```
   自动检查 Node、探测本机 `dsh` 并校检 `engines.dsh`、幂等初始化 `~/.dsh-deep-research-mcp/profiles/deep-research-sdk/`（`bundles` 仅留官方 3 项，pack 装进 `dependencies`）、验 `DEEPSEEK_API_KEY`、并打印可直接粘贴的 `dsh-mcp-client` YAML。
2. **接入任意 DSH 插件**：
   - **`ai_dsh_deals` / 单机免运维（stdio，默认）**：粘贴 `doctor` 输出的 stdio 配置（`expandTemplates: true`、`maxInstructionBytes: 1`），DSH 启动自动拉起、退出自动收割；
   - **多端共享常驻（Streamable HTTP）**：`dsh-deep-research-mcp serve --transport http --port 3456`，输出 `127.0.0.1` 地址与 `0600` Bearer Token。
3. **3 秒无 Key 验通**：`dsh-deep-research-mcp doctor --probe-mock` 走内置 Fake Runner 完成一次 MCP 握手 + HITL 拆弹 + 报告读取，全绿后再跑真调研。

> 注：本调研已定案并拆立正式实施卡 [Phase 0](../../_archived/settled_issues/2026-12-21-phase0-core-shell-decoupling-and-sdk-pilot.md) 与 [Phase 1](../../_archived/settled_issues/2026-12-21-phase1-root-mcp-service-and-auto-testbed.md)。
