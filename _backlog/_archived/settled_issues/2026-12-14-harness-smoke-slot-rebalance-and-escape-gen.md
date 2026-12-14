---
status: 已结
opened: 2026-12-14
---

# 推敲：冒烟槽位重构与减负、channel-start 升格与 escape-rate-ledger 纯函数生成（Issue 2）

> 立卡：2026-12-14 ｜ 状态：已结（2026-12-14 交付验证全绿；去向 implemented — [Note](../../../notes/implemented/process/2026-12-14-harness-smoke-slot-rebalance-and-escape-gen.md)） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/process/2026-12-14-harness-smoke-slot-rebalance-and-escape-gen.md)（交付与卡关闭同变更；技术验收与四层证明：agent）

**问题与期望结果：** Exp 3 实证 `CAP.nightly = 13/13` 与 `CAP.slow = 11/11` 已满格锁死，重叠 L2 安装（`cold-start.entry.ts`）与独立计价（`model-experience.e2e.ts`）占住夜间名额，导致真正抓到启动锁竞态的 `channel-start.e2e.ts` 与真 CLI git-env 证据 `gates-git-env.e2e.ts` 长期困在 `dev-only`；同时 `nightly.yml` `deploy` 作业重复执行 `ci.yml` 已有的 `typecheck` 与 `test:vendor`，且 `docs/reference/escape-rate-ledger.md` 尚未接入 `pnpm docs:gen` / `docs:check`。期望在不突破 `CAP.nightly <= 13` / `CAP.slow <= 11` 预算且不破坏既有 ADR（明确撤回对 `asset-ledger` 与 `run-inventory`/`stream-diagnostics` 的误删提议）的前提下释放名额、消除重复、升格 `channel-start.e2e.ts` 并打通逃逸台账自动渲染。
**当前情况：** 前置调研 [single-agent-harness-borrowing](../../research/single-agent-harness-borrowing/README.md) 已完成并经 v2 复审纠正 M1/M2/M4/M7/M8 与 B3。
**未决问题：** 无设计阻塞项；合并前须逐条确认 `cold-start` 唯一断言、`model-experience` 计价断言与 `gates-git-env` CLI 断言零丢失。
**下一步：** 按 `## 方案与取舍` 实施合并、退役、升格与 `docs:gen` 接入，跑通全部真实冒烟入口后连同 owning Note 归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - 已核对 [docs/testing.md](../../../docs/testing.md)、[2026-12-05-quality-architecture-v2 Note](../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md) 与 [2026-12-09-gate-entry-exit-scale Note](../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md)。
  - **B3 撤回边界**：保留 `checks/lib/test-infra/asset-ledger.ts` 现有 `oracleType` 分类口径与 `SELF_REFERENTIAL_BUDGET = 47` 双向棘轮，严禁通过改宽分类洗白预算。
  - **M4 撤回边界**：保留 `probes/analyze/run-inventory.ts` 与 `probes/analyze/stream-diagnostics.ts`（[docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md) 与 [docs/guides/run-ops.md](../../../docs/guides/run-ops.md) 明文排障 CLI）。
  - **M1 / M2 / M7 / M8 修正**：`model-experience` 并入同住 `nightly` `deploy` 且同用 `loader-smoke.support.ts` 的 `method-library-tool.e2e.ts`（不拖慢 Push `preset.e2e.ts`）；仅退役 `cold-start.entry.ts`（清 `port-reclaim.spec.ts` / `port.spec.ts` / `checks/test-path-redirects.json` 等 5 处耦合）；`gates-git-env` 并入 `gates.e2e.ts`；保持 `cockpit-locale.entry.ts` 为 `dev-only` 不拖慢 `client-ui.yml`；`escape-rate-ledger.md` 渲染保持纯函数，不注入动态 `_backlog/` 盘面数字。

## 方案与取舍

1. **退役 `cold-start.entry.ts`（保留 `release.entry` 与 `lifecycle.entry` 分工，M2）**：
   - 将 `cold-start.entry.ts` 中任何未被 `release.entry`/`lifecycle.entry` 覆盖的独立断言（如 token 换 cookie 与解析不落仓根检查）合入 `release.entry.ts` / `lifecycle.entry.ts`；
   - `git rm checks/smoke/cold-start.entry.ts`，移除 `registry.json` 与 `.github/workflows/nightly.yml` 对应步骤；更新 `checks/test-path-redirects.json`（含旧 `.mjs` 直指 `release.entry.ts` 保 1 跳）、清理 `port-reclaim.spec.ts` / `port.spec.ts` / `registry.json` `sunset` 与相关文档，释放 **`1 nightly + 1 slow`**。
2. **合并 `model-experience.e2e.ts` 进 `method-library-tool.e2e.ts`（M1）**：
   - 扩展 `tests/fixtures/method-library-tool/driver.ts` 与 `checks/smoke/method-library-tool.e2e.ts`，在单次 `bootProductionProfile` 内追加全部 preset 首请求 `token-meter` 计价、手册注入与预算上限断言；
   - 实跑 `node checks/smoke/method-library-tool.e2e.ts` 全绿后，`git rm checks/smoke/model-experience.e2e.ts` 及独用夹具目录 `tests/fixtures/model-experience/`，登记 `checks/test-path-redirects.json`、清理 `registry.json`/`nightly.yml`/`smoke-child-paths.test.ts` 与文档，再释放 **`1 nightly`**。
3. **折叠 `gates-git-env.e2e.ts` 进 `gates.e2e.ts` 并升格 `channel-start.e2e.ts`（M7 + T3）**：
   - 在 `checks/smoke/gates.e2e.ts` 增加 `runGitEnvChecks()`，在全量或过滤 `staged-change-pairing` / `pin-agreement` 时实跑两条真实 git 子进程用例；验证通过后 `git rm checks/smoke/gates-git-env.e2e.ts`，更新 `checks/test-path-redirects.json` 与 `tests/fixtures/guard-ledger/ledger.json`（L5121/5129）及 `test-surface.test.ts`；
   - 删除 `.github/workflows/nightly.yml` `deploy` 中重复的 `pnpm typecheck` 与 `pnpm test:vendor`；
   - 将 `checks/smoke/channel-start.e2e.ts` 升格为 `tier: "nightly"` 接入 `nightly.yml` `keyless` job（Nightly 变为 `12/13`，为 Issue 3 预留 `1` 槽；`slow` 变为 `10/11`）。
4. **`escape-rate-ledger.md` 纯函数接入 `pnpm docs:gen` / `docs:check`（U6 + M8）**：
   - 在 `checks/lib/repo/docs-reference.ts`、`tools/record/render-docs-reference.ts` 与 `checks/verify/gates/a-docs.ts` 纳入 `renderEscapeLedgerMarkdown` 与 `escapeRateLedgerProblems(root)`（纯函数只消费 `tests/fixtures/escape-ledger/ledger.json`）；在 `tests/checks/repo/docs-reference.test.ts` 补红→绿反证。

## 判据形状

- 权威事实：`checks/smoke/registry.json`、`.github/workflows/nightly.yml`、`checks/smoke/{gates,method-library-tool}.e2e.ts`、`docs/reference/escape-rate-ledger.md` 与 `checks/lib/repo/docs-reference.ts`。
- 读取方：`smoke-cost-budget.test.ts`、`smoke-registry.test.ts`、`ci-jobs.test.ts`、`ci-routing.test.ts`、`docs-reference.test.ts`、`a-docs.ts` (`docs-reference-fresh`)、`verify-gates.test.ts`。
- 坏输入：破坏副本中 `escape-ledger/ledger.json` 却不重生成 `escape-rate-ledger.md` → `docs:check` / `docs-reference-fresh` 必红；破坏 `registry.json` 与 `nightly.yml` 对账 → `smoke-registry.test.ts` 红；夜间超过 `CAP.nightly` → `smoke-cost-budget.test.ts` 红。
- 旧形态：`cold-start.entry.ts`、`model-experience.e2e.ts`、`gates-git-env.e2e.ts` 全部通过 `checks/test-path-redirects.json` 保持历史指针 1 跳可溯。
- 反证：先跑现行目标冒烟及模拟 `escape-ledger` 漂移红灯，完成合并/升格/接入后全部真实入口脚本与 Vitest checks 全绿。

## 验收标准

| 编号 | 做成什么样 |
|---|---|
| A1 | `cold-start.entry.ts`、`model-experience.e2e.ts`、`gates-git-env.e2e.ts` 安全合并/退役且重定向账本、guard-ledger、单测引用同步零孤儿；`nightly.yml` 移除重复 `typecheck` / `test:vendor` |
| A2 | `node checks/smoke/method-library-tool.e2e.ts`（含全部 preset 计价）、`node checks/smoke/gates.e2e.ts --gate=staged-change-pairing,pin-agreement`（含两态 git env）与 `node checks/smoke/channel-start.e2e.ts` 实跑全绿 |
| A3 | `channel-start.e2e.ts` 晋升 `nightly`，`smoke-cost-budget.test.ts` 通过且 `nightly <= 12/13`、`slow <= 10/11`（不破预算并留 1 槽给 Issue 3），`SELF_REFERENTIAL_BUDGET = 47` 保持不变 |
| A4 | `docs/reference/escape-rate-ledger.md` 纳入 `pnpm docs:gen` / `docs:check` 且 `docs-reference.test.ts` 带漂移必红反证；全套 L0 (`verify` + `test` + `typecheck` + `lint:type-aware`) 绿 |
| A5 | `notes/implemented/process/2026-12-14-harness-smoke-slot-rebalance-and-escape-gen.md` 成立并挂入 `docs/testing.md`，本卡翻 `已结` 同变更归档 |

## 关闭条件

A1–A5 全绿 + Owning Note 成立且挂链 `docs/testing.md` + 本卡翻 `已结` 同变更归档进 `_backlog/_archived/settled_issues/`。

> 归档：2026-12-14
