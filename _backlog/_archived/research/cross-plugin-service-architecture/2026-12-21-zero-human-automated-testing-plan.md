---
topic: MCP 服务化与 HITL 防挂死的零人工全自动化测试与负控架构
intent: 基于 docs/testing.md、DSH 原生武器库、Scripted Messages-SSE Mock 与 reliability.md 铁律，设计从纯单测到真 sdk-preset/真 MCP 协议/他人干净室冷启动的 T0-T4 零人工自动化验证体系与 14 条负控红配方矩阵（已按双路中立红队审计修正）
---

# 零人工全自动化测试架构（T0–T4）与 14 条负控矩阵

> 核心原则：**绝不指望人工手工测试，也绝不拿假 Mock 自欺欺人。**
> 对齐本仓验证宪法 [`docs/testing.md`](../../../../docs/testing.md) 与 [`adding-a-test-asset/references/reliability.md`](../../../../.agents/skills/adding-a-test-asset/references/reliability.md)。

---

## 1. 为什么「免 API Key、零人工」也能把真 `sdk-preset` + 真 HITL2 拆弹测透？

经红队源码实证：
- `vendor/dsh` 的 `llm-deepseek` 完全接受启动进程环境变量 `DEEPSEEK_BASE_URL`（`llm-deepseek/src/config.ts:327` + `app-boot/src/index.ts:197-244`），且当 baseURL 非公网地址时自动跳过远端 `/models` 探测（`llm-deepseek-api-key/src/config.ts:54`），配合任意非空假 Key 即可零外网跑通真实 `dsh --profile deep-research-sdk` 子进程！
- **但实查 `vendor/dsh/packages/test-support/llm-mock-server/src/index.ts:415-425` 发现：`startMockLlmServer` 硬编码单一 `mock-call-1` 与静态 `toolName`/`toolArguments`，只能测传输层故障，无法编排多步异构 `tool_use` 脚本！**
- **修正方案**：在测试支撑层自写 ~100 行纯 `node:http` 的 **`ScriptedMessagesSseServer`**（`checks/lib/harness/scripted-messages-mock.ts`，监听 `127.0.0.1:0`，接收 `POST /v1/messages`，按 `(stepIndex, requestBody)` 输出标准 Anthropic Messages SSE 帧），即可在 **100% 无 API Key、100% 无人值守、100% 确定性** 下，驱动**真实的 `dsh --profile deep-research-sdk` 子进程 + 真实的 `SdkUserQuestionBridge` + 真实的 `deep-research-guards`（`validatePresentGuard`） + 真实的 `goal-round-driver`** 走完所有正向与负控脚本！

---

## 2. T0–T4 五层零人工全自动测试金字塔

| 层级 | 载体与位置 | Key / 人工 | 耗时与触发 | 唯一证明面 |
|---|---|---|---|---|
| **T0 · 纯内核单测 + `fast-check` 属性测试** | `mcp/tests/unit/*.spec.ts`（Vitest `mcp` project，零网络/零子进程，严守 layering） | Keyless / **0 人工** | **< 1s**；`pnpm test:mcp` + CI | 证明 `HitlResolver`、`classifyHitlCard`、`job.json` 原子写、`clientRequestId` 幂等、discriminated union 校验、看门狗状态转移、`fast-check` 200+ 随机交错序列零死锁零双跑；静态验 `deals` 同源 `WRITE_VERB_PATTERN`、`maxInstructionBytes: 1`、静态 Schema SHA-256 与入参长度上限。 |
| **T1 · 真 `sdk-preset` + `ScriptedMessagesSseServer` 闭环** | `checks/smoke/mcp-contract.entry.ts --suite=sdk-wire`（Phase 0 先作为独立 Pilot 探针，Phase 1 吸收并退役旧探针） | Keyless / **0 人工** | **~8–15s**；Phase 0/1 必跑 + `.github/workflows/mcp.yml` | **核心承重层**：真 `dsh --profile deep-research-sdk` + `core.patch.yml` + 7 presets/workers + `ScriptedMessagesSseServer`：① 断言 `session_search` 真实挂载且无 `skill-office` 泄漏；② 跑通 HITL1-A → HITL1-B → `timeout: -1` HITL2 拆弹 → 真 `validatePresentGuard` 校验 → `final/v1.md` 落盘；③ 跑通 L2 `suspend` 走 **`disposed` 优雅关进程（验 OS PID 退出、零多余 LLM step、零 `goal` 续轮）→ `research_answer` 调真 `session/resume` 续跑交付**；④ 跑通 `FAIL` 达上限收割 `partial_unverified`（不闯 `present`）与越权 `approval/request` 返回 `rejected`；⑤ 跑通并发 2 任务强停任务 A 不影响任务 B。 |
| **T2 · 真 MCP 协议 + 真 `dsh-mcp-client` 双传输冒烟** | `checks/smoke/mcp-contract.entry.ts --suite=mcp-wire` | Keyless / **0 人工** | **~5s**；Phase 1 必跑 + `mcp.yml` | 真拉起 `dsh-deep-research-mcp`（stdio & HTTP `127.0.0.1:0`）+ 真 `@deepseek-ai/dsh-mcp-client`：① stdio 双进程 probe 握手不撞锁；② `scrubbedParentEnv` + `expandTemplates: true`（`${credential:...}`）脱敏；③ HTTP 断连重连同 `clientRequestId` 不重跑；④ HTTP 无 Token 401 / 坏 `Origin` 403；⑤ 父管道 EOF 后 3s 内零孤儿 PID。 |
| **T3 · 无人值守「他人干净室冷启动」冒烟** | `checks/smoke/mcp-contract.entry.ts --suite=cleanroom` | Keyless / **0 人工** | **~10s**；`mcp.yml` / 发布前 | 用 **`pnpm pack`** 打包 `dsh-deep-research-pack` + `dsh-deep-research-mcp`（替换 `workspace:*`）→ 空白 `mkdtemp` `HOME` 与空 `serviceHome`（剥离仓内开发 env）跑 `dsh-deep-research-mcp doctor --pack-source <tgz> --probe-mock` → 验自动 bootstrap profile、exit 0、输出的 stdio YAML 被真 DSH Loader 零警告解析；缺 `dsh`/缺 key 给清晰诊断。 |
| **T4 · 真模型端到端自动化探针** | `probes/behavior/mcp-sdk-e2e.probe.ts`（接入 `model-smoke.yml`，同步刷 `probes/INDEX.generated.md`） | 需 Key / **0 人工** | **2–4 min**；master push / 手动 | 真 DeepSeek 模型在 `sdk-preset` 下自动走完 1 场 `quick_factual`（真 HITL1/HITL2 拆弹），自动跑 `node-gate` + `evidence-audit` exit 0 机器判分。 |

> **槽位预算合规（`smoke-cost-budget.test.ts` 红队实测修正）**：当前 `checks/smoke/registry.json` 中 `ci`（3/3）与 `nightly`（13/13）**均已满额**、`slow` 为 10/11。因此 `checks/smoke/mcp-contract.entry.ts` 统一登记为 **`tier: "dev-only", cost: "slow"`**（11/11 合规），并通过**路径触发工作流 `.github/workflows/mcp.yml`**（触及 `mcp/**` 或 `packages/deep-research-pack/core.patch.yml` 时自动跑，按 `docs/testing.md §2.3` 路径面不占 required/nightly 预算）进入 CI！

---

## 3. 反 Flake 与资源静默铁律（对照 `reliability.md` 七问）

1. **零硬编码端口**：`ScriptedMessagesSseServer` 与 Streamable HTTP MCP Server 均用 `127.0.0.1:0`（`listen(0)`）。
2. **零共享临时目录**：全部临时 `HOME` / `DSH_HOME` / `serviceHome` / `runs/` 统一用 `mkdtemp` 落在 **`runtime/smoke-workspace/e2e-mcp-*`**（走 [`e2e-sandbox.ts`](../../../../checks/lib/harness/e2e-sandbox.ts) 沙箱，成功自清、失败/`--keep` 留现场）。
3. **零固定 `sleep`**：就绪靠显式握手/谓词轮询；并发竞态靠 Barrier / Deferred Promise；超时靠 T0 假时钟或 T1/T2 注入极短 `humanWaitTimeoutMs: 300` + 宽外层 deadline（`10_000ms`）。
4. **释放到静默**：获取资源下一行立刻注册 `try/finally`；清理必须 `await` OS 子进程 `exit` 与 `server.close()`，并断言 `process.kill(pid, 0)` 抛 `ESRCH`。
5. **外部世界真值断言**：重读盘上 `job.json`、`question.md §Decisions`、`review/readiness.json`、`final/v1.md`、`final/readable-v1.md`，且断言模拟 `deals-workspace/生意管家/` 逐字节零变动。
6. **全局态隔离**：临时改 `process.env` 必记原值缺失/存在并在 `finally` 精确还原。
7. **并发自证**：交付前连续 3 遍并发跑绿无 flake。

---

## 4. 十四条必测负控矩阵（N1–N14，先红后绿）

> **门禁覆盖说明（审稿 P1-6 透明标注）**：`checks/verify/gates/f-repo.ts` 的 `guard-red-record` 仅自动扫描 `tests/` 下的 `BUG-nnn`/`*conformance*`，不自动扫 `mcp/tests/` 与 `checks/smoke/`。故 N1–N2 进 `tests/pack/` 受机械留证检查；N3–N14 同样在测试文件头写 `// 负例留证 YYYY-MM-DD：` 块，作为 Phase 1 交付审稿必检项（或可选扩展 `guard-red-record` 覆盖 `mcp/tests/unit/`）。

| # | 失败类 | 目标防线 | 必做负控（注入什么必须报红） | 所在层 | 归属卡 |
|---|---|---|---|---|---|
| N1 | C2 | `manual-filter.ts` 白名单 | 传 `'deals'` 仍返回非空手册 → **红** | T0 (`tests/pack/`) | Phase 0 |
| N2 | C2 | `guards/index.ts` 研究作用域短路 | `deals` 会话连续 8 次工具失败被深研熔断拦截或被改名 → **红** | T0 (`tests/pack/`) | Phase 0 |
| N3 | C1 | `HitlResolver` 拆弹 `timeout: -1` HITL2 + 通用 `resolverTimeoutMs` | 注释掉 `hitl2_delivery` 应答分支 → `resolverTimeoutMs`（300ms）抓到挂起报红 | T0 + T1 | Phase 0/1 |
| N4 | C5 | `maxAutoReruns: 1` / `maxPlanRevisions: 1` + `FAIL` 安全收割 | Scripted Lead 连续 2 次给 `readiness: FAIL` → 若未直接收割为 `partial_unverified` 关进程（或试图回「定稿」撞 `present`）→ **红** | T0 + T1 | Phase 1 |
| N5 | C5 | L2 `suspend` 走 `disposed` 收口（禁 `{ cancelled: true }`）→ `resumeSession` | 改为返回 `{ cancelled: true }` → Scripted Mock 断言收到多余 `step + 1` 或 `goal` 续轮请求 → **红**；正常 `disposed` 路径验 `turn/end (disposed)` 且零多余请求 | T1 | Phase 0/1 |
| N6 | C5 | `clientRequestId` 幂等去重 | 去掉幂等查重 → 并发/断连重发同 `clientRequestId` 启了 2 个 Worker → **红** | T0 + T2 | Phase 1 |
| N7 | C5 | `stdin EOF` 整树收割 | 去掉 EOF 收割 → 父管道关闭 3s 后 Worker PID 仍存活 → **红** | T2 | Phase 1 |
| N8 | C6 | `approvalRequests: true` fail-closed | 改为回 `allowed-once` → Scripted SDK 越权审批被放行 → **红** | T1 | Phase 0/1 |
| N9 | C6 | `deals` `WRITE_VERB_PATTERN` + `maxInstructionBytes: 1` + 静态 Schema | 临时把工具改名 `research_reply` 或填非空 `instructions` → **红** | T0 + T2 | Phase 1 |
| N10 | C6 | HTTP `127.0.0.1` + Bearer Token + `Origin` | 无 Token 未返 401 或坏 `Origin` 未返 403 → **红** | T2 | Phase 1 |
| N11 | C6 | `expandTemplates` 凭据脱敏 | 连接失败错误诊断出现明文模拟 key 而非 `[redacted]` → **红** | T2 | Phase 1 |
| N12 | C7 | 真 `validatePresentGuard` 反证 | Scripted Lead 未写 `readiness: PASS` 直接调 `present` 若被放行 → **红** | T1 | Phase 0/1 |
| N13 | C5 | R1 一任务一 Worker 并发隔离 | 并发跑任务 A 与任务 B，对 A 调 `research_answer({ kind: 'abort' })` → 若 B 被连带炸死或 A 的 OS PID 未退出 → **红** | T0 + T1 | Phase 1 |
| N14 | C6 | R8 出境入参校验 + T3 缺前置 fail-loud 诊断 | `research_inquire` 传入超长 `topic`（>120 字）未拒收，或 T3 缺 `dsh`/缺 key 未给可执行指引 → **红** | T0 + T3 | Phase 1 |
