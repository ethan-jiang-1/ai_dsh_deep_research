# Agent Note: Agent 本体评测底座、DSH 原生运行态硬边界与测试资产代谢演进（D61）

Status: implemented

## Problem

研发控制面与产品运行态此前的硬边界分散在散文与第三方框架选项里：`probes/behavior/` 保留 `--runs 1` 的开发快探，换代与发版门禁拿不到 `--runs >= 3` 的统计口径；`notes/archived/` 冻结历史被 `md-links` / `md-anchors` 逼改出链；`lead.patch.yml` / `critic.patch.yml` 里堆着冲突的 `tool-web` 行与误报偏好句，运行期结构性红线只靠 prompt 措辞维持。Agent 本体评测则缺无偏 `pass@k` / `pass^k` 与定分母条件 NFR、`Mb = 0` 附带损伤对账、穿透 Retry-Masking 的首轮拆报，Critic 也没有混淆矩阵与防抵消门禁。若不做这些收口，`executed_tests == 0` 或宽抑制仍可能换来绿灯，评测结论分不清模型能力与重试掩盖，`.claude/`、`CLAUDE.md` 与脏 `vendor/dsh` 的回归也没有机械拦截。

## 判据形状

- **权威事实**：
  1. [`tools/test/run-silent.mjs`](../../../tools/test/run-silent.mjs) / [`run-silent-core.mjs`](../../../checks/lib/test-infra/run-silent-core.mjs)：直接解析测试 runner 结构化摘要与进程真实退出码（`set -euo pipefail`），不靠 grep 日志文本猜绿；
  2. [`packages/deep-research-pack/src/guards/`](../../../packages/deep-research-pack/src/guards/index.ts)：读取工具调用实参 + bundle 磁盘权威 JSON/Markdown（`review/readiness.json`、`question.md §Decisions`、`evidence/*.md`、`leads.md`、`findings.md`、`review/claims.json`），经 `ctx.get(...)` 读取可选 DSH 服务（如 `agentTeams`）并挂载 `ctx.tools.guard` + `'tools/post-execute'`；
  3. [`checks/lib/probes/eval-stats.mjs`](../../../checks/lib/probes/eval-stats.mjs) / [`collateral-check.mjs`](../../../checks/lib/probes/collateral-check.mjs) / [`first-attempt.mjs`](../../../checks/lib/analyze/first-attempt.mjs)：读取独立采样 `0/1` 结果、版本三元组（`model_snapshot_id` + `pack_git_sha` + `eval_set_sha`）、目标外文件前后快照/日志（`Mb`）与 DSH v4 会话首轮事件；
  4. [`checks/lib/probes/judge-calibration.mjs`](../../../checks/lib/probes/judge-calibration.mjs)：读取 24 题人工金标与 Judge 结构化 JSON 裁决生成的混淆矩阵 `(TP, FP, TN, FN)` 与 Agresti-Coull 95% CI；
  5. [`checks/lib/repo/escape-ledger.mjs`](../../../checks/lib/repo/escape-ledger.mjs) + [`checks/lib/harness/write-boundary.mjs`](../../../checks/lib/harness/write-boundary.mjs)：读取窗口 `commits` 分母与盘上 `_backlog/` BUG 卡实名验证逃逸率，并通过 [`tools/hooks/pre-commit`](../../../tools/hooks/pre-commit) 与 `secrets-untracked` 拦截 `vendor/dsh/`、`notes/archived/` 冻结历史修改、凭据及 `.claude/`/`CLAUDE.md`。
- **读取方**：本地 `pre-commit`、Push CI、DSH 运行态 `ToolRuntime`、`probes/behavior/`、`docs/reference/escape-rate-ledger.md`。
- **坏输入（fail-closed）**：`executed_tests == 0` / `skipped > 0`、`/* oxlint-disable */` / `@ts-nocheck`、Critic 写禁区 / 缺件 `present`、`n < k` / `M_old != 1` / `case_id` 失配、`n_pos == 0` / `n_neg == 0` / 低 `J` / `|ΔJ|·|ΔTPR|·|ΔTNR|` 反向抵消、`denominator <= 0` / 求和失配 / 悬空 `BUG-NNN`、脏 `vendor/dsh` / 篡改 `notes/archived` / 入库 `.claude/` 或 `CLAUDE.md` 全部阻断报红或判 `REJECT_FALLBACK_HUMAN_OR_CODE`。
- **旧形态**：`probes/behavior/` 保留 `--runs 1` 开发快探兼容（换代/发版门禁要求 `--runs >= 3`）；`notes/archived/` 冻结历史不再被 `md-links` / `md-anchors` 逼改出链。
- **反证**：每个新模块均有先红后绿单元测试或 `gates.e2e` 注入回归（0 用例、宽抑制、`guards-effect` 4/4、低 `J`/正负抵消、`Mb` 非零篡改自检、零分母、`write-boundary` 对脏 `vendor/dsh`/`notes/archived`/`.claude`/`CLAUDE.md` 拦截）。

## Decision

按 **R0 → R4** 五个垂直轮完成研发减负与产品本体评测升级，并内化为 [D61](../../../docs/decisions.md#d61)：

1. **R0 研发控制面止血与减负**：落地 `tools/test/run-silent.mjs`（绿灯静音 + `executed_tests > 0` + `skipped == 0` + `set -euo pipefail`）、`no-wide-suppress` L0 门禁与 `oxlint` 扩面、`md-links`/`md-anchors` 免扫 `notes/archived/` 出链、清理 `_backlog/triggers.md` 已清偿项、`pre-commit` 基于 [`change-scope-route.mjs`](../../../checks/lib/harness/change-scope-route.mjs) 分域路由（重型全仓 TS 编译扫描与 `pnpm typecheck` 留 Push CI `ci.yml`），并同步写入 [policy](../../../docs/policy.md) 与 [dev-loop](../../../docs/guides/dev-loop.md)。
2. **R1 产品瘦身与 DSH 工具流水线硬边界**：删除 [`critic.patch.yml`](../../../packages/deep-research-pack/presets/critic.patch.yml) 的误报偏好句，删去 [`lead.patch.yml`](../../../packages/deep-research-pack/presets/lead.patch.yml) 中冲突的 `tool-web` 与冗余散文；在 [`packages/deep-research-pack/src/guards/`](../../../packages/deep-research-pack/src/guards/index.ts) 基于 DSH `ctx.tools.guard` + `'tools/post-execute'` 随包落运行态单调守卫与写后即时修法 `additionalContexts`，使用 `ctx.get('agentTeams')` 对齐 `@deepseek-ai/dsh-experimental-agent-team`，以进程内 `guards-effect.spec.mjs` 直测全部边界并在 [`packages/deep-research-pack/AGENTS.md`](../../../packages/deep-research-pack/AGENTS.md) 内化条款。
3. **R2 Agent 本体评测底座**：实现无偏 U-statistic `pass@k`/`pass^k` 与定分母条件 NFR（`eval-stats.mjs`）、`Mb = 0` 工作区附带损伤对账（`collateral-check.mjs`）、穿透 Retry-Masking 的 `first-attempt` 拆报（`first-attempt.mjs` + `run-trajectory-core.mjs`）；全部 6 支行为探针接入 `--runs k`，修复 [`rerun-triage-probe.mjs`](../../../probes/behavior/rerun-triage-probe.mjs) 提示泄题，在 [`wave-execution-probe.mjs`](../../../probes/behavior/wave-execution-probe.mjs) 落地 `Mb = 0` 断言，并从历史 `drt_*` run 做 Open/Axial Coding 冻结 24 题 `Regression`/`Capability` 评估集（[`tests/fixtures/agent-eval/`](../../../tests/fixtures/agent-eval/README.md)），原则记入 [`probe-playbook.md`](../../../docs/guides/probe-playbook.md)。
4. **R3 Critic 校准闭环**：建立 24 题（`n_pos=14` 埋雷阻断基准正例 + `n_neg=10` 合规放行负例，见 [`tests/fixtures/critic-calibration/`](../../../tests/fixtures/critic-calibration/README.md)）与混淆矩阵诊断/防抵消门禁（`judge-calibration.mjs`）；新增 [`critic-calibration-probe.mjs`](../../../probes/behavior/critic-calibration-probe.mjs)，实测 `deepseek-official` 同模基线并打通经 `@deepseek-ai/dsh-llm-pi-ai` 切换异源模型对比路线（`tests/vendor/bundle-composition.vendor.spec.mjs ③` 验证 strict schema 与路由防撞）。
5. **R4 宪章内化、写边界与减法代谢**：落地 [testing §2.5](../../../docs/testing.md#agent-eval-and-metabolism-charter)、[D61](../../../docs/decisions.md#d61)、[CONTRIBUTING §Development charter](../../../CONTRIBUTING.md#development-charter)、[reviewing-a-delivery](../../../.agents/skills/reviewing-a-delivery/SKILL.md) 独立上下文 Evaluator 与两轮盲修熔断；彻底移除与本仓开发工具链无关的 `.claude/` 与 `CLAUDE.md`（同步退役 `claude-symlink` 门禁并在 [`alignment-ledger.json`](../../../docs/reference/alignment-ledger.json) 登记缺席活性校验），以原生 Git [`write-boundary-check.mjs`](../../../tools/hooks/write-boundary-check.mjs) + [`tools/hooks/pre-commit`](../../../tools/hooks/pre-commit) + `vendor-clean` + `secrets-untracked` + `.github/CODEOWNERS` 承担写边界守卫，清理 `_backlog/triggers.md` 滞留行；建带分母月度逃逸率台账（[escape-rate-ledger.md](../../../docs/reference/escape-rate-ledger.md)）；执行一轮 `dsh-find-simplifications` 净减法（将 `dist-manual-fresh` 并入 `dist-manual-version`、`dist-freshness` 并入 `dist-tarball`、退役 `claude-symlink`、`smoke-identifiers.test.mjs` 并入 `scripts-typecheck.test.mjs`、`release-copies.test.mjs` 并入 `install-copies.test.mjs`、`client-file-size.test.mjs` 对齐受控例外表、13 个存量 `self-referential` 测试迁移为 `canonical`/`structured`/`external` 守卫）。

## Alternatives considered

- **在仓内保留 `.claude/`、`CLAUDE.md` 与 `dsh-hooks-claude-code` 桥接配置**：本仓完全不使用 Claude Code 参与开发，保留空壳目录与无关适配只会制造死配置与维护漂移；改由原生 Git `pre-commit` 写边界检查与 `secrets-untracked` / `align-ledger` 双门封禁 `.claude/` 与 `CLAUDE.md` 回归。
- **在仓内引入 Promptfoo / DeepEval / Ragas 等第三方重型 Eval 框架**：新增庞大依赖树与平行会话协议，且在 `vendor/dsh` 原生已有 `ctx.tools.guard`、`tools/post-execute`、`dsh-llm-pi-ai`、`dsh-llm-replay`、`dsh-workspace-changes`、`dsh-session-stats` 的前提下纯属重复造轮子，违背 [D60](../../../docs/decisions.md#d60)。
- **继续向 `lead.patch.yml` / `critic.patch.yml` 追加规则散文与误报偏好词**：仅增加 per-step input tokens、加剧指令稀释与 Judge leniency 偏移；运行期结构性红线必须交由确定性 `src/guards/` 与 `node-gate` 承担，LLM Judge 只做事实校准判定。
- **直接 import `vendor/dsh/packages/llm/llm-pi-ai/src/config.ts` 进无密钥回归测试层 `tests/run/`**：会经传递闭包引入网络/配置边界违反 `layering`；正确分层是纯字符串/overlay 构建函数留在 `checks/lib/probes/judge-calibration.mjs`，真 `resolveProfiles(..., 'strict')` 契约验证住 `tests/vendor/bundle-composition.vendor.spec.mjs`。

## Verification

- **R1 瘦身与运行态守卫实测**：
  - `wc -c` 与 YAML 解析对比基线（`HEAD` → 当前）：`lead.patch.yml` 全量 `16,066 B → 8,942 B`（其中 persona `10,750 B → 4,551 B`）；计入 `content/manual.md`（`16,997 B`）后，完整配置 + 手册 `33,063 B → 25,939 B`（Lead persona + 手册 `27,747 B → 21,548 B`）。
  - `guards-effect.spec.mjs` 经 DSH `Context` + `ToolRuntime` 进程内直测 `4/4 PASS`（覆盖 `ctx.get('agentTeams')` 可选服务解析、Critic 越权与 `..` 路径穿越拒写、祖先路径含 `/packages/` 隔离不误放行、跨 bundle 夹带 `present` 拒绝、`tools/post-execute` 即时纠偏与 HMR `dispose()` 卸载）。
- **R2 `--runs 3` 行为探针与无密钥评估集实测**：
  - `node probes/behavior/rerun-triage-probe.mjs --runs 3`（去掉提示泄题后）：未放宽同义判定正则前初测（`runtime/smoke-workspace/r2-rerun-triage-runs-raw.json`）`runs=3, c=2, pass@1=0.6667, pass@3=1, pass^3=0, CI95=[0.20766, 0.938508]`（第 3 次模型输出「证据体量不够」）；扩展真实同义表达匹配并重跑（`runtime/smoke-workspace/r2-rerun-triage-runs.json`）`runs=3, c=3, pass@1=100.0%, pass@3=100.0%, pass^3=100.0%, CI95=[43.9%, 100.0%]`（`triplet=deepseek-official@e31a4b017ed9/7d2f12ff656bc6aa`）。
  - `node probes/behavior/wave-execution-probe.mjs --runs 3`（`runtime/smoke-workspace/r2-wave-execution-runs.json`）：`runs=3, c=3, pass@1=100.0%, pass@3=100.0%, pass^3=100.0%, CI95=[43.9%, 100.0%]`，三轮全部 `C0–C7 PASS` 且无关文件附带损伤 `Mb = 0`（`triplet=deepseek-official@e31a4b017ed9/81ba64dbf979eb15`）。
  - `agent-eval.spec.mjs` 与 `first-attempt.spec.mjs` 验证 `tests/fixtures/agent-eval/`（24 题历史 `drt_*` 失效集）+ `dsh-llm-replay` v4 重试掩盖会话回放 `ALL PASS`。
- **R3 Critic 同模 vs 异源校准实测**：
  - `judge-calibration.spec.mjs` 经红→绿单测验证（初跑缺模块报 `ERR_MODULE_NOT_FOUND` 红，实现后 `4/4 PASS`，拦红零分母/低 `J`/双侧抵消）。
  - `node probes/behavior/critic-calibration-probe.mjs`（24 题真实 `drt_*` 校准集：`n_pos=14` 埋雷阻断正例, `n_neg=10` 合规放行负例）：
    - `deepseek-official` Critic（`runtime/smoke-workspace/critic-calibration-baseline.json` / `critic-calibration-report.md`，`--runs 1`）：`TP=14, FP=0, TN=10, FN=0, TPR=1 (95% CI [0.748525, 1]), TNR=1 (95% CI [0.679113, 1]), J=1, leniency=null, action=ACCEPT`；
    - 异源路由 `--judge-provider pi-ai --pi-ai-provider moonshotai-cn --pi-ai-model kimi-k2.6 --baseline runtime/smoke-workspace/critic-calibration-baseline.json`（`critic-calibration-piai.json` / `critic-calibration-piai-report.md`）：`TP=14, FP=0, TN=10, FN=0, TPR=1, TNR=1, J=1, leniency=null`，`--baseline` 漂移门禁报告 `ACCEPT (ΔJ=0, ΔTPR=0, ΔTNR=0)`；
    - 异源 `--pi-ai-provider openrouter`（`anthropic/claude-sonnet-4.5` 与 `google/gemini-2.5-flash`）均于首轮立即捕获 HTTP 403 `AUTH` ToS 受限并以诚实 `exit 2` 退出（未卡死、未伪绿）。
- **R4 写边界、逃逸率与 `dsh-find-simplifications` 减法实测**：
  - `write-boundary.test.mjs` 与 `escape-ledger.test.mjs` 先红（`ERR_MODULE_NOT_FOUND`）后绿，验证 Git `pre-commit` 对脏 `vendor/dsh/`、`notes/archived/` 冻结史篡改、凭据文件及 `.claude/`/`CLAUDE.md` 入库的阻断；`escape-ledger` 实算月度分母/分子：`2026-09` `2/197 (1.0%)`、`2026-10` `43/595 (7.2%)`、`2026-11` `432/451 (95.8%)`，累计 `477/1243 (38.4%)`。
  - `tests/fixtures/asset-ledger/ledger.json` 实测（`HEAD` 297 项 → 当前 305 项）：13 个存量 `self-referential` 用例迁移至 `canonical`/`structured`/`external`（另有本轮新增的 `write-boundary.test.mjs` 与 `run-silent-core.test.mjs` 两件纯核单测入账），`self-referential` 由基线 `42`（R3 期中 `44`）净降至 `31`（`{"canonical":180,"structured":60,"external":34,"self-referential":31}`）；合并/退役 3 道门禁（`dist-manual-fresh`→`dist-manual-version`、`dist-freshness`→`dist-tarball`、`claude-symlink` 退役）与 2 份冗余测试文件（`smoke-identifiers`→`scripts-typecheck`、`release-copies`→`install-copies`）。
- **全仓收尾与 L1/L2 验证**：
  - 独立上下文 `Independent Delivery Evaluator` 对工作树实施对抗复核并检出 `src/guards/` 路径穿越/祖先目录免检与多 bundle 漏洞、`change-scope-route` 循环缺陷及若干口径漂移，全部逐一先红后绿修净；随后按维护者指令移除 `.claude/` 与 `CLAUDE.md` 并迁移为原生 Git `write-boundary`。
  - 静态/类型/回归全套全绿：`pnpm verify`（61 道 L0 门禁全绿）、`pnpm test:silent`（`2122 tests executed, 0 failed, 0 skipped`）、`pnpm lint`（351 文件 0 warning / 0 error）、`oxlint probes/behavior/ probes/analyze/`（19 文件 0 error）、`pnpm typecheck`、`pnpm test:vendor`（5/5 PASS）、`pnpm release:check`（`OK version=0.3.8`）、`pnpm docs:check`、`record-skill-golden --check` 与 `record-type-closure --check` 全部零漂移通过。
  - 反控与实装冒烟全绿：`gates.e2e.mjs --gate=secrets-untracked,no-wide-suppress,dist-manual-version,md-links,md-anchors`（18 注入案例 + 3 对照全绿）、`run-silent` 零用例反控失败退出 1、`pre-commit` 分域路由耗时 `docs/policy.md` `3.19s` / `guards/policy.ts` `2.43s` / `write-boundary-check.mjs` `4.80s`（全部 `<15s`）、L1 `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.mjs`（5 角色 + 2 worker profile ALL PASS）、L2 `node checks/smoke/pack.e2e.mjs`（94 条目 tarball ALL PASS）。

## Related

> 2026-11-29 ｜ 决定载体：[D61](../../../docs/decisions.md#d61) · [testing §2.5](../../../docs/testing.md#agent-eval-and-metabolism-charter) · [policy](../../../docs/policy.md) · [packages/deep-research-pack/AGENTS](../../../packages/deep-research-pack/AGENTS.md) · [CONTRIBUTING](../../../CONTRIBUTING.md) · [已结问题卡](../../../_backlog/_archived/settled_issues/2026-11-29-agent-eval-and-harness-evolution.md) · [调研题归档](../../../_backlog/_archived/research/eval-and-harness-evolution/README.md)
> 关联既有制度：[三环四账五关（D54）](./2026-11-13-test-strategy-operating-model.md) · [oracle 独立化（D55）](./2026-11-14-verification-oracle-hardening.md) · [E2E 只作发现雷达（D60）](./2026-11-29-e2e-as-radar-dsh-native-assets.md)（在其之上立住研发控制面代谢、产品运行态硬边界与 Agent 本体评测闭环，不取代既有制度）

## Consequences

- **代价 = 五个轮次全落在文件与门禁上**：R0–R4 分别新增/改写 `run-silent`、`pre-commit` 分域路由、`src/guards/`、`probes/behavior/` 的 `--runs k` 与 24 题评估集、`write-boundary-check.mjs` 与逃逸率台账，每件都要同 diff 更新 policy / dev-loop / AGENTS；换来的是绿灯不再靠 grep 日志文本猜（`executed_tests > 0`、`skipped == 0`、`set -euo pipefail`，实测 `2122 tests executed, 0 failed, 0 skipped`）。
- **代价 = 运行期红线要从 persona 散文里搬走**：`lead.patch.yml` 全量 16,066 B → 8,942 B、计入手册后 33,063 B → 25,939 B，结构性红线改由确定性守卫承担；换来的是 `ctx.tools.guard` + `'tools/post-execute'` 随包拦截 Critic 越权、`..` 路径穿越与跨 bundle 夹带 `present`，`guards-effect.spec.mjs` 进程内 4/4 PASS。
- **代价 = 评测分母与校准要自己算**：无偏 `pass@k`/`pass^k`、`Mb = 0`、`first-attempt` 拆报、`n_pos=14`/`n_neg=10` 混淆矩阵与 `ΔJ` 防抵消门禁全要自建；换来的是同模基线与异源 `--baseline` 漂移可比（实测 `ACCEPT (ΔJ=0, ΔTPR=0, ΔTNR=0)`）。
- **残留风险**：`probes/behavior/` 保留 `--runs 1` 开发快探（只有换代/发版门禁要求 `--runs >= 3`）；异源 `--pi-ai-provider openrouter` 两个模型均在首轮被 HTTP 403 `AUTH` ToS 挡住并以诚实 `exit 2` 退出，这条对比路线仍受外部凭据与 ToS 约束。
