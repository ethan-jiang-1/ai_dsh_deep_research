---
status: 待落地
opened: 2026-12-21
---

# 推敲：Phase 1 — 根目录 `mcp/` 独立服务包（`dsh-deep-research-mcp`）、`HitlResolver` 与 T0–T4 零人工测试台

> 立卡：2026-12-21 ｜ 状态：待落地 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：implemented — `notes/implemented/architecture/2026-12-21-root-mcp-service-and-auto-testbed.md`（计划路径，交付与 Note 同变更关闭；业务验收 owner：用户）

**问题与期望结果：** 在 [Phase 0 卡](../_archived/settled_issues/2026-12-21-phase0-core-shell-decoupling-and-sdk-pilot.md) 交付绿灯后，以**根目录新增顶层目录 `mcp/`** 的高可见形态交付独立 MCP 服务包 `dsh-deep-research-mcp`（支持 stdio 按需拉起与 Streamable HTTP 常驻复用），让另一个人或另一个 DSH 插件（首推 `/Users/bowhead/ai_dsh_deals/`「生意管家」）3 步开箱接入 Deep Research 能力，且本仓自带 **T0–T4 零人工全自动化测试与消费者模拟环境**，从第一天就不依赖人工测试。
**当前情况：** 已完成 12 轮源码级红蓝对抗、两路独立中立审校、4 工具最小契约、T0–T4 零人工测试架构与 14 条负控矩阵，并经用户 2026-12-21 确认按 `checks/root-layout.json` 正式准入流程在根目录开辟 `mcp/`；详见 [cross-plugin-service-architecture](../research/cross-plugin-service-architecture/README.md)。
**未决问题：** 依赖 Phase 0 壳核分离与 Pilot 绿灯；等待用户下达实施授权（`待落地` 不是实施授权）。
**下一步：** Phase 0 交付后，经用户授权执行根目录 `mcp/` 正式登记与本卡全量落地。

## 已知与未决

- **历史 ADR 与既有门禁约束核对（经红队源码实证）：**
  - **根目录准入**：[docs/contracts/git-boundary.md](../../docs/contracts/git-boundary.md) §根目录准入 与 [`checks/root-layout.json`](../../checks/root-layout.json)（`mcp/` + 登记簿 + 反引号点名 `` `mcp/` `` 的 `notes/implemented/` Note 必须同一次 `git add`）；`.gitignore` 同步忽略 `mcp/lib/`。
  - **脚本与 `layering.test.ts` 对接**：根 `package.json` 的 `test` 被 `tests/checks/test-infra/layering.test.ts:136` 钉死为 `vitest run --project spec --project checks --project vendor`，且 `typecheck`/`lint`/`build` 均显式列举目录 → 本卡同步更新根 `package.json`（新增 `test:mcp` 并接入 CI，或同 diff 更新 `layering.test.ts` 将 `--project mcp` 并入 `pnpm test`；同时把 `mcp/` 接进 `build`/`typecheck`/`lint`）防止空转跳过！
  - **`smoke-cost-budget` 槽位实数**：当前 `checks/smoke/registry.json` 中 `ci`（3/3）与 `nightly`（13/13）已满额、`slow` 为 10/11 → `checks/smoke/mcp-contract.entry.ts` 登记为 **`tier: "dev-only", cost: "slow"`**（11/11 合规），并通过**路径触发工作流 `.github/workflows/mcp.yml`**（按 `docs/testing.md §2.3` 不占 required/nightly 预算）进入 CI，同时吸收并退役 Phase 0 临时 Pilot 探针。
  - **依赖闭包与 MCP v2**：对齐 `vendor/dsh` lockfile 使用 **`@modelcontextprotocol/server@2.2.0` + `@modelcontextprotocol/node@2.0.0`**；SDK 客户端在 `mcp/src/sdk-client.ts` 实现 ~200 行零 `@deepseek-ai/dsh` 强依赖 stdio JSON-RPC 客户端（直接复用本机 `dsh` 并校验 `engines.dsh`），T3 干净室用 `pnpm pack` 打包、`doctor` 支持 `--pack-source <tgz|dir|spec>`。
  - **`ai_dsh_deals` 消费边界**：实证 `guard-policy.ts:446,521` 对 `streamable-http` 强制 `https://` 拒绝 `http://127.0.0.1`，故 `mcp/sandbox/examples/deals-butler.overlay.yml` 以 **`transport: stdio`** 为默认接入并显式列出 `allowedMcpTools`、`sessionConnectorScopes`、`toolCatalogHashes`、`maxInstructionBytes: 1` 四前提。
- **不在本卡范围（Out of Scope）：**
  - 不修改 `/Users/bowhead/ai_dsh_deals/` 仓库源码（本卡提供即拷即用的 `deals-butler.overlay.yml` 与同源防火墙自动化断言）；
  - 不实现 Phase 2 同进程 Cordis Service（含真回调式 L1 `onProxyQuestion` 与独立 `./host` 导出）与 Phase 3 ACP Server Adapter。

## 方案与取舍

1. **根目录 `mcp/` 正式准入与 7 处仓级接线**：建 `mcp/{README.md,AGENTS.md,package.json,tsconfig.json,src/,sandbox/,tests/unit/}`，同变更同步 `checks/root-layout.json` + 决策 Note、`.gitignore`、`pnpm-workspace.yaml`、`tsconfig.json`、`vitest.config.ts`、根 `package.json`（`build`/`typecheck`/`lint`/`test:mcp`）、`f-repo.ts`（`host-paths` 纳管 `mcp/`）与根 `AGENTS.md` 布局表。
2. **MCP Server 与 `ResearchService`（完整落地 R1–R12 反制）**：
   - **一任务一隔离 Worker（R1）**：独占进程与 `<serviceHome>/runs/<runId>/`，有界并发槽（默认 2），强停 A 零影响 B；
   - **4 工具最小完备契约（R2/R6/R8/R11）**：`serverInfo.instructions` 强制 0 字节；静态 Schema 暴露 `research_inquire`（强结构化脱敏 + `clientRequestId` 幂等 + `waitSeconds ≤ 30`）、`research_status`（完整含 `aborted`、`waiting_caller_input`、`suspended_waiting_caller`）、`research_answer`（discriminated union：`reply_question` / `use_recommended` 必填校验 `questionId`；`abort` 无需 `questionId` 可停任意非终态）、`research_report`；
   - **`HitlResolver` 与四道防挂死保险丝（R5/R7/R9/R11）**：复用 `dsh-deep-research-pack` 根出口的 `classifyHitlCard`；支持 `auto`（L0 契约秒答；`FAIL` 补研究带 `custom` 缺口与免二次分诊授权；达 `maxAutoReruns` 上限直接收割 `partial_unverified` 关进程不闯 `present`；含通用 `resolverTimeoutMs`）与 `caller_managed`（拉模型挂起，消费方自行决定代答或问人；看门狗超时按 `fallback: 'recommended'` 续跑或 `fallback: 'suspend'` 原子写盘后直接 `worker.close()` 走 `disposed` 收口、后续 `research_answer` 调 `session/resume` 断点续跑）；先挂 `approval/request`（越权 fail-closed `rejected`）与 `user-question/ask` 再 `initialize`；
   - **他人 3 步开箱与安全（R3/R4/R10）**：`dsh-deep-research-mcp doctor [--pack-source ...] [--probe-mock]` 自动探测 `dshBin`、幂等初始化 `deep-research-sdk`（`bundles` 仅留官方 3 项，pack 装进 `dependencies`）；stdio 监听 `stdin EOF` 整树收割零孤儿；HTTP 仅绑 `127.0.0.1` + `0600` Bearer Token + `Origin` 校验。
3. **本仓消费者模拟器与 T0–T4 零人工自动化测试**：
   - `mcp/tests/unit/*.spec.ts`（T0 纯单测 + `fast-check`）；
   - `checks/smoke/mcp-contract.entry.ts`（统一收束 T1 `--suite=sdk-wire` / T2 `--suite=mcp-wire` / T3 `--suite=cleanroom`，吸收并退役 Phase 0 Pilot 探针，配 `.github/workflows/mcp.yml`）；
   - `mcp/sandbox/{sim-consumer.ts,boot-consumer-dsh.ts,examples/}`（`pnpm mcp:sim` 与 `pnpm mcp:consumer-dsh`）；
   - `probes/behavior/mcp-sdk-e2e.probe.ts`（T4 真模型探针，自动 `node-gate` + `evidence-audit`，接入 `model-smoke.yml`）。

## 判据形状

- **权威事实**：每条任务状态以 `<serviceHome>/runs/<runId>/job.json`（临时文件 + rename 原子写，`schemaVersion: 1`）为唯一持久状态；交付终局仍以 `drt_<slug>/review/readiness.json` + `final/vN.md` 为权威。
- **读取方**：`research_status`、`research_report`、重启恢复路径与 T0–T4 自动化测试。
- **坏输入**：`job.json` 损坏/缺字段/版本不匹配 → fail-loud；非法 `clientRequestId` / 超长字段 / 未知 `runId` / 过期 `questionId` / 非挂起态发 `reply_question` → 显式拒绝；无 Token / 坏 `Origin` → 401 / 403。
- **旧形态**：全新能力面，无迁移债务。
- **反证**：负控 N3–N14（见 [零人工自动化测试篇 §4](../research/cross-plugin-service-architecture/2026-12-21-zero-human-automated-testing-plan.md)；N1–N2 已随 Phase 0 交付），全部先红后绿留证。

## 验收标准

| Behavior | Class | Input/state | Pass/fail signal | Negative/recovery | Evidence owner | Human judgment |
|---|---|---|---|---|---|---|
| 根目录 `mcp/` 合规准入与全量门禁/构建/类型接线 | Orchestration | `mcp/` + `checks/root-layout.json` + 决策 Note + 根 `package.json`/`tsconfig`/`vitest`/`pnpm-workspace`/`AGENTS.md` 同变更暂存 | `pnpm verify`（含 `root-layout`/`host-paths`/`md-links`）、`pnpm typecheck`、`pnpm lint`、`pnpm build`、`pnpm test:mcp` 全绿，且 `mcp/` 确认被实际扫描而非跳过 | 移除登记簿条目或 Note 反引号路径时 `root-layout` 红；`smoke-cost-budget` 与 `layering` 全绿 | `pnpm verify && pnpm test && pnpm test:mcp && pnpm typecheck && pnpm lint` | 无（根目录准入已获用户 2026-12-21 确认） |
| `HitlResolver`、幂等、并发、看门狗、`deals` 防火墙与入参守卫（T0） | Deterministic logic | `fast-check` 200+ 随机交错序列 + 固定边界；`deals` 同源 `WRITE_VERB_PATTERN`、`maxInstructionBytes: 1`、静态 Schema 哈希、discriminated union 校验 | 0 死锁、0 双跑、原子 `job.json` 一致、4 工具名过动词检、`instructions === ""`、Schema 哈希稳定 | 负控 N3/N4/N6/N9/N13/N14（含超长 `topic` 拒收、并发强停隔离）全先红后绿 | `mcp/tests/unit/*.spec.ts`（`pnpm test:mcp`） | 无 |
| 真 `deep-research-sdk` + `ScriptedMessagesSseServer` 全链路、并发隔离与 `disposed→resume`（T1） | Orchestration | 真 `dsh --profile deep-research-sdk` + `ScriptedMessagesSseServer`（`listen(0)`）+ 隔离 `e2e-sandbox` | L0 自动过 HITL1-A/B/`timeout: -1` HITL2 写盘 `final/v1.md`；`FAIL` 达上限直接收割 `partial_unverified`；L2 `disposed` 关进程验 OS PID 退出且零多余 step → `research_answer` 调 `resumeSession` 续跑完结；并发 2 任务强停 A 不影响 B；模拟 `生意管家/` 逐字节零变动 | 负控 N3/N4/N5/N8/N12/N13 全先红后绿 | `checks/smoke/mcp-contract.entry.ts --suite=sdk-wire`（keyless） | 无 |
| 真 MCP 协议（stdio + HTTP）+ 真 `dsh-mcp-client` 双传输与安全（T2） | Orchestration | 真 `dsh-deep-research-mcp`（stdio & HTTP `127.0.0.1:0`）+ 真 `@deepseek-ai/dsh-mcp-client`（真实 probe 双进程、`scrubbedParentEnv`、`expandTemplates: true`） | 双传输工具发现/调用/结果全通；断连重发同 `clientRequestId` 不重跑；父管道 EOF 3s 内零孤儿 PID | 负控 N6/N7/N9/N10/N11（无 Token 401、坏 `Origin` 403、零明文 key 泄露、孤儿进程存活即红） | `checks/smoke/mcp-contract.entry.ts --suite=mcp-wire`（keyless） | 无 |
| 无人值守「他人干净室冷启动」（T3） | Orchestration | `pnpm pack` 打包产物 + 空白 `mkdtemp` `HOME` 与空 `serviceHome`（剥离仓内开发 env） | `dsh-deep-research-mcp doctor --pack-source <tgz> --probe-mock` exit 0；自动初始化 `deep-research-sdk`；输出 stdio YAML 被真 DSH Loader 零警告解析 | 负控 N14：缺 `dsh` 或缺 key 返回可执行诊断（非静默 401） | `checks/smoke/mcp-contract.entry.ts --suite=cleanroom`（keyless） | 无 |
| 真模型端到端自动化验证（T4） | Model behavior | 隔离沙箱 + 真 `DEEPSEEK_API_KEY` + 1 道 `quick_factual`（`auto` 策略） | 全程 0 人工干预完成交付，且 `node-gate` + `evidence-audit` exit 0 | 缺 key 时 exit 2（未跑≠通过），绝不假绿 | `probes/behavior/mcp-sdk-e2e.probe.ts`（显式/`model-smoke.yml`） | 仅需用户抽检一份真实生成报告的业务可读性 |

## 关闭条件

- Phase 0 卡已交付关闭；
- 上述 `## 验收标准` T0–T3 全部全绿且负控 N3–N14 留证完备（N1–N2 随 Phase 0 交付），T4 真模型探针完成运行并记账（无 key 显式标未跑）；
- `source tools/env.sh && pnpm verify && pnpm test && pnpm test:mcp && pnpm typecheck && pnpm lint` 全绿，且连续 3 遍运行 `mcp/tests/unit/` 与 `mcp-contract.entry.ts` 无 flake；
- 写出 `notes/implemented/architecture/2026-12-21-root-mcp-service-and-auto-testbed.md` 并在同变更将本卡归档至 `_backlog/_archived/settled_issues/`。
