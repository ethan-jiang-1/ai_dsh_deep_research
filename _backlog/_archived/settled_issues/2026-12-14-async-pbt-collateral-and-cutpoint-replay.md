---
status: 已结
opened: 2026-12-14
---

# 推敲：高危异步 Store PBT 补全 × 种盘探针 collateral-check × 评委退化门与 $0 Cut-Point（Issue 5）

> 立卡：2026-12-14 ｜ 状态：已结（2026-12-14 交付验证全绿；去向 implemented — [Note](../../../notes/implemented/testing/2026-12-14-async-pbt-collateral-and-cutpoint-replay.md)） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/testing/2026-12-14-async-pbt-collateral-and-cutpoint-replay.md)（交付与卡关闭同变更；技术验收与四层证明：agent）

**问题与期望结果：** Exp 6 盘点揭示：① 全包 `41` 个含异步/订阅/锁事务的源码文件中仍有 `27` 个（`65.9%`）无 `fast-check` 状态机保护（包括曾多次出 BUG 的 `watch-method-mutations.ts`、`session-stream-store.ts`、`session-follow.ts`、`method-library-io.ts`、`startup/settings.ts`）；② `7` 支行为探针中除 `wave-execution-probe.ts` 外，其余 3 支会写盘种工作区的探针（`rerun-triage-probe.ts`、`defaults-probe.ts`、`method-library-probe.ts`）尚未接 `collateral-check.ts`（`Mb=0`）；③ `judge-calibration.ts` 缺少 Rubric 反转一致性检验、逐题 `Pass→Fail` 退化门槛与 `--holdout-dir` 仓外校验协议；④ 缺少基于 DSH 原生 `dsh-llm-replay` 的 `$0` Cut-Point 定点故障重放夹具。期望补齐上述 4 项验证纵深资产，并将本轮全部调研目录规范归档。
**当前情况：** 前置调研 [single-agent-harness-borrowing](../research/single-agent-harness-borrowing/README.md) 已完成并经 v2 复审（M9④ 已明确仅对种盘 3 支探针接 `collateral-check.ts`，不对纯对话探针强行接入）。
**未决问题：** 无设计阻塞项；须先读清 5 个目标异步模块的真实接口及 `dsh-llm-replay` API 再编写 PBT 与 Cut-Point 夹具。
**下一步：** 按 `## 方案与取舍` 实施、刷新 `probes/INDEX.generated.md` 与 `asset-ledger`、完成全套证明后连同研究题一并归档收口。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - 已核对 [docs/testing.md](../../../docs/testing.md)、[2026-11-29-agent-eval-and-harness-evolution Note](../../../notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md)、[2026-11-30-snapshots-vendor-alignment Note](../../../notes/implemented/testing/2026-11-30-snapshots-vendor-alignment.md) 与 [2026-12-05-quality-architecture-v2 Note](../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md)。
  - **M9④ 规则**：`critic-calibration-probe.ts`、`discipline-probe.ts`、`entry-chain-probe.ts` 为纯对话/评测集探针，不硬套 `collateral-check.ts`；只接入会种工作区写盘的 `rerun-triage-probe.ts`、`defaults-probe.ts`、`method-library-probe.ts`。
  - **归档规则（_backlog/AGENTS）**：Issue 5 结算关闭时，[single-agent-harness-borrowing](../research/single-agent-harness-borrowing/README.md) 的全部 5 个活跃消费者均已完结，须同变更（或收尾同链）将研究题整目录 `git mv` 进 `_backlog/_archived/research/`，修正其内部全部相对链接深度与 `issues/ -> settled_issues/` 指针，并补齐 `> 归档：2026-12-14`。

## 方案与取舍

1. **5 个高危未测异步模块 `fast-check` 交错状态机 + 静默销毁 PBT**：
   - `tests/cockpit/client/watch-method-mutations-pbt.spec.ts`（`src/client/defaults/watch-method-mutations.ts`）
   - `tests/cockpit/client/session-stream-store-pbt.spec.ts`（`src/client/contract/session-stream-store.ts`）
   - `tests/cockpit/client/session-follow-pbt.spec.ts`（`src/client/contract/session-follow.ts`）
   - `tests/pack/contract/method-library-io-pbt.spec.ts`（`src/method-library-io.ts`）
   - `tests/pack/startup/startup-settings-pbt.spec.ts`（`src/startup/settings.ts`）
   - 全部用 `fast-check` 生成随机事件/读写/定时器交错序列，重点断言 `dispose()`/`abort()` 之后到达的异步结果/事件产生 **0 次回调与 0 次状态污染**（quiescent disposal barrier）。
2. **3 支种盘行为探针补接 `collateral-check.ts`**：
   - 对照 `probes/behavior/wave-execution-probe.ts` 接法，为 `rerun-triage-probe.ts`、`defaults-probe.ts`、`method-library-probe.ts` 增加前后快照与 `evaluateCollateralDamage` 校验（允许路径外 `Mb > 0` 即 fail-loud），按需刷新 `node probes/_index.ts --write`。
3. **`judge-calibration.ts` 升级与 `--holdout-dir` 协议**：
   - 新增纯函数 `evaluatePerCaseRegression`（按 `case_id` 捕获 `Pass→Fail` 退化，防止宏指标抵消）与 `evaluateRubricInversion`（核查正反 Rubric 一致性），并在 `critic-calibration-probe.ts` 支持 `--holdout-dir <dir>` 仓外盲集对比协议，配 `tests/run/probes/judge-calibration.spec.ts` 先红后绿测试。
4. **2 组 `$0` Cut-Point 重放夹具（`dsh-llm-replay`）**：
   - 在 `tests/fixtures/cutpoint-replay/` 建设 2 组最小确定性 Cut-Point 重放场景（如 Critic 错拒/越权截断与 `present` 前置守卫切点重放），登记 `tests/fixtures/README.md`，并在 `tests/vendor/cutpoint-replay.vendor.spec.ts` 用真实 DSH `llm-replay` + `AgentLoop` + `guards` 无密钥闭环跑通。

## 判据形状

- 权威事实：5 支新 PBT spec、3 支探针的 `collateral-check` 断言、`checks/lib/probes/judge-calibration.ts` 新导出函数、`tests/fixtures/cutpoint-replay/` 与 `tests/vendor/cutpoint-replay.vendor.spec.ts`。
- 读取方：`pnpm test`（`spec` + `vendor`）、`node probes/_index.ts`、`probe-registry` 门禁、`asset-ledger.test.ts`。
- 坏输入：`dispose()` 后晚到流事件触发回调 → PBT barrier 必红；探针在允许集外多改 1 字节 → `Mb > 0` 必红；`evaluatePerCaseRegression` 遇超阈 `Pass→Fail` → 拒止必红；Cut-Point 夹具中注入未守卫坏调用 → `guards` 拦截必现。
- 旧形态：`tests/fixtures/README.md` 登记新夹具；研究题目录归档迁移。
- 反证：全部 5 支 PBT、2 项 `judge-calibration` 判定核与 2 组 Cut-Point 夹具分别验证故障注入必红后转绿。

## 验收标准

| 编号 | 做成什么样 |
|---|---|
| A1 | 5 个高危异步/事务模块新增 `fast-check` PBT 与 `dispose()` 静默断言全部通过，且在 `asset-ledger` 正确归类不突破 `SELF_REFERENTIAL_BUDGET = 47` |
| A2 | `rerun-triage-probe.ts`、`defaults-probe.ts`、`method-library-probe.ts` 全部接入 `collateral-check.ts`（含 `allowedPaths` 负控说明），`probe-registry` 门禁全绿 |
| A3 | `judge-calibration.ts` 新增 `evaluatePerCaseRegression` / `evaluateRubricInversion` 与 `--holdout-dir` 协议，单测先红后绿全通 |
| A4 | 2 组 `$0` Cut-Point `dsh-llm-replay` 夹具落地并通过 `tests/vendor/cutpoint-replay.vendor.spec.ts`；全仓 `verify`、`pnpm test`、`typecheck`、`lint:type-aware`、`mutation.e2e.ts` 全绿 |
| A5 | `notes/implemented/testing/2026-12-14-async-pbt-collateral-and-cutpoint-replay.md` 成立并挂入 `docs/testing.md`，本卡翻 `已结` 同变更归档，且将 `single-agent-harness-borrowing` 整目录合规归档至 `_backlog/_archived/research/` |

## 关闭条件

A1–A5 全绿 + Owning Note 成立并挂链 `docs/testing.md` + 本卡与研究题目录同变更完成归档。

> 归档：2026-12-14
