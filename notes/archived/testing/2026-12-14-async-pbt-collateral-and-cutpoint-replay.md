# Agent Note: 高危异步 Store PBT、种盘探针 collateral、评委退化门与 $0 Cut-Point 重放

Status: implemented
Archived: 2026-12-30

## Problem

Exp 6 盘点确认实验资产面上仍有四个缺口：

1. 含异步/订阅/锁事务的源码中仍有 27/41 没有 `fast-check` 状态机保护；已出过 BUG 的 `watch-method-mutations`、`session-stream-store`、`session-follow`、`method-library-io`、`startup/settings` 五个高危模块缺交错 PBT 与 abort/dispose 静默断言。
2. 会写盘种工作区的行为探针（`rerun-triage`、`defaults`、`method-library`）未接 `collateral-check.ts`，允许清单外的 1 字节改动不会被报出。
3. `judge-calibration.ts` 只有总体混淆矩阵与 ΔJ/ΔTPR/ΔTNR 防抵消，缺逐题 `Pass→Fail` 退化门槛、正反 Rubric 反转一致性与仓外 `--holdout-dir` 协议。
4. 缺基于 DSH 原生 `dsh-llm-replay` 的 `$0` Cut-Point 定点重放；长程 run 后期故障只能整场重跑。

## Decision

- **5 支 PBT**（`fast-check`，keyless）：
  - `tests/cockpit/client/watch-method-mutations-pbt.spec.ts`：随机 call/result 序列只对成功且非重复的方法库写回执触发一次通知；dispose 后忽略 abort 的晚到帧零回调。
  - `tests/cockpit/client/session-stream-store-pbt.spec.ts`：任意事件序列逐帧保序且流结束 `activeCount` 归零；`dispose()` 立即唤醒等待者、晚到帧零传播。
  - `tests/cockpit/client/session-follow-pbt.spec.ts`：snapshot→history / event→event 保序映射、未知帧丢弃；`hasUserMessage` 只看首帧；`watchCoach` 在 abort 后即使上游继续吐帧也零回调（同变更在 `session-follow.ts` 补上消费者侧 abort 检查）。
  - `tests/pack/contract/method-library-io-pbt.spec.ts`：任意文本原子写读回、`mutateMethodLibrary` 成功落盘/verify 失败回滚/重入锁冲突与锁清理。
  - `tests/pack/startup/startup-settings-pbt.spec.ts`：任意 patch 序列保真、坏 JSON 只读无副作用/quarantine 后覆写、启动工作区 env 优先与受保护根拒绝。
- **3 支种盘探针接 `collateral-check.ts`**：`rerun-triage-probe.ts` / `defaults-probe.ts` / `method-library-probe.ts` 增加 `runCollateralEvaluatorSelfCheck()`、`snapshotDirectoryHashes` 前后快照、`evaluateWorkspaceCollateral` 与 `Mb=0` 断言；`allowedPaths` 分别显式为 `[]`、`['seeded/research-defaults.json','seeded/method-library.md']`、`[]`（允许集外新增/修改/删除即 `Mb>0` fail-loud）；`tests/run/probes/probe-collateral-wiring.spec.ts` 钉住 3 支的接线与 `allowedPaths` 存在。纯对话/评测集探针不硬套。
- **`judge-calibration.ts` 三增强**：
  - `evaluatePerCaseRegression(baseline,candidate,{maxRegressions=0})`：按 `case_id` 捕获基线 Pass→候选 Fail、缺失题，默认零容忍；probe 的 `--baseline` 同时读取 `perRun[].details.perCase` 并在回归时 fail。
  - `evaluateRubricInversion(normal,inverted)`：正/反 Rubric 的 `judge_reject` 必须严格互补（同向、缺失或新增即拒止）；当前为纯函数 + 单测，尚未在真模型 probe 中双跑正/反 Rubric。
  - `resolveHoldoutCasesPath(root,dir)` 与 `critic-calibration-probe.ts --holdout-dir <dir>`：realpath 后必须位于仓外且含 `cases.json`（symlink 绕过也拒绝），仓内/缺失 fail-closed；报告与 eval_set_sha 标记仓外盲集。
- **2 组 `$0` Cut-Point 夹具**：`tests/fixtures/cutpoint-replay/{critic-write-guard,present-prereq}.v4.jsonl`（V4 录制线形，含 tool/call + tool/result 以满足关系校验，第一调为坏工具调用、第二调为收尾文本）；`tests/vendor/cutpoint-replay.vendor.spec.ts` 用真实 `installLlmReplay` + 真 `AgentLoop` + 真 `guards` 重放 Critic 越权 `write` 与 `present` 前置守卫，断言守卫文案、tool body 零执行与 `assertConsumed()` 双条目全消费。
- **研究题目录归档**：`_backlog/research/single-agent-harness-borrowing/` → `_backlog/_archived/research/`（同一收尾变更）；内部 `../../../` 链接升一级、`_archived/settled_issues` 指针修正、README 加 `> 归档：2026-12-14`，活跃/归档索引与 Issue 1–4 Note 的活跃路径同步更新。

## Alternatives considered

- **只加覆盖率红线而不加 PBT**：否决——覆盖率高不代表交错/销毁边界；五个模块都曾因晚到异步或锁时序出 BUG（BUG-795/797/798/780/802 族）。
- **所有探针统一接 `collateral-check`**：否决——M9④ 明确只对会种盘的 3 支；纯对话探针接 `Mb=0` 会制造与工作区无关的假约束。
- **把逐题退化做成宏指标阈值**：否决——单题 `Pass→Fail` 会被总体改善掩盖；按 `case_id` 集合直接拒绝并点名。
- **只给 `--holdout-dir` 一个路径字符串**：否决——仓内路径会把公开题库冒充盲集，必须在协议层拒绝。
- **Cut-Point 用自写 mock 脚本**：否决——夹具必须是 V4 录制线形 + 真 `llm-replay`/`AgentLoop`/`guards`，否则只证 mock 不证真实切点闭环。

## Consequences

- 新增 7 支测试资产（5 PBT + 1 probe 接线 + 1 vendor cutpoint）；`asset-ledger` 389 assets（canonical 201 / structured 101 / external 40 / self-referential 47，`SELF_REFERENTIAL_BUDGET = 47` 保持）；`tests/INDEX.generated.md`、`probes/INDEX.generated.md` 同步刷新。
- 种盘探针的真实模型档仍需凭据才运行；本次只证明接线、`allowedPaths` 与评测器自检。`--holdout-dir` 真实仓外样本集同理：本次证明协议/拒绝态与纯函数，不伪造外部盲集结果。
- `watchCoach` 增加消费者侧 `signal.aborted` 守卫，是 PBT 暴露的真实边界修补；成功/正常路径不变。
- 研究题归档后，所有 5 张 Issue 均已结案；Issue 5 卡与本研究题在同一提交归档。

## Verification

- **PBT**：`vitest run --project spec` 新 5 支 → 12 tests passed（含 dispose/abort 静默屏障）；删掉 `watchCoach` 的 `signal.aborted` 守卫时该用例实跑转红、恢复后绿（真实反证）；`tests/run/probes/probe-collateral-wiring.spec.ts` → 1 passed。
- **评委**：`tests/run/probes/judge-calibration.spec.ts` → 6 tests passed（新增 `evaluatePerCaseRegression` 红/绿、`evaluateRubricInversion` 同向偏置红例、`--holdout-dir` 仓内/缺失/symlink 仓内拒绝与仓外接受、probe 源码接线）。
- **Cut-Point**：`vitest run --project vendor tests/vendor/cutpoint-replay.vendor.spec.ts` → 2 passed（真实 `llm-replay`/`AgentLoop`/`guards`，双条目 `assertConsumed`，tool body 零执行）。
- **真实模型边界（未跑，不等于通过）**：3 支种盘探针与 `critic-calibration-probe --holdout-dir` 需真模型凭据/仓外语料，本次未运行；Run-anchor 的 `required` 重发由 `RuntimeContextProjection` 完成，`evaluateRubricInversion` 仅纯函数；只证明 keyless 接线、协议与自检。
- **L0**：`pnpm test` 389 files / 2965 tests passed；`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm docs:check` 绿；`node checks/smoke/mutation.e2e.ts` PASS — 32/32 mutants killed、0 survived、0 unapplied（本机负载下 96.9s）；`node checks/verify/verify.ts` 全绿。

## Related

- Issue 5 结算卡（`_backlog/_archived/settled_issues/2026-12-14-async-pbt-collateral-and-cutpoint-replay.md`）
- [单代理 Harness 双系统借调研（已归档）](../../../_backlog/_archived/research/single-agent-harness-borrowing/README.md)
- [验证宪法](../../../docs/testing.md)
- [Cut-Point 夹具](../../../tests/fixtures/cutpoint-replay/)
- [评委校准纯核](../../../checks/lib/probes/judge-calibration.ts)
