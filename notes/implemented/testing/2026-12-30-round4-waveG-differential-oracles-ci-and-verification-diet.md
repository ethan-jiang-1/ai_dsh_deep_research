# Agent Note: Round 4 Wave G — 跨面差分 Oracle、CI 单次化与 Pass-2 §4.1 安全切割

Status: implemented

## Problem

在 `HEAD 5e1d360a` 盘点中，`tests/`、`checks/`、`probes/` 与 `tools/` 混有大量"第二软件产品"元测试与自造解析器：

1. **缺乏端到端跨面差分 Oracle 与原子回滚实证**：`Guards`、`delivery-prereq`、`Offline Gate`、`readiness` 与 `MCP BundleInspector` 缺乏共享输入下的差分一致性校验，也不存在针对多文件提交与崩溃中断的确定性故障注入或 4 类属性测试。
2. **CI 重复执行与自造 bash 解析器**：GitHub Actions 工作流重复执行 `docs:check`、`lint` 与冗余构建；535 行手写 bash 解析器成为历史高频造虫点。
3. **冗余元资产拖累演进**：Pass-2 Track C 识别出 33 份冗余 `tests/checks/`、多份零调用 `probes/analyze/` 与 `tools/record/` 脚本以及失效生成夹具，每次改动需承受高昂验证负担。

## Decision

按 `38711e52`、`79b1cdea`、`03476c83` 与 `b21d5555` 落地真 Oracle 并执行安全减法：

- **补齐 3 类真 Oracle 并抓修 4 个真实生产 bug（`79b1cdea`、`03476c83`）**：
  - [bundle-conformance.spec.ts](../../../tests/pack/contract/bundle-conformance.spec.ts)（互补既有 `cross-surface-conformance.spec.ts`）：验证 `Guards → Offline Gate → Review Readiness → MCP BundleInspector` 跨面一致与 synthetic divergence / `reviewSha256` 裂脑 / symlink `review.md` fail-closed 负控；
  - [protocol-pbt.spec.ts](../../../tests/pack/contract/protocol-pbt.spec.ts)：10 项显式 seed `fast-check` 属性测试（Codecs / Path & Ownership / Folds / MCP Bounds，复用 `researchRoles()`）；
  - [multi-write-rollback.spec.ts](../../../tests/pack/contract/multi-write-rollback.spec.ts)：5 项故障注入测试（`openSync`/`writeFileSync`/`fsyncSync`/`renameSync`），含 naive 非原子多写负控；
  - **真红 → 真绿抓修 4 处生产缺陷**：① [delivery-prereq.ts](../../../packages/deep-research-pack/src/host/delivery-prereq.ts) 补传 raw-byte `actualReviewSha256`；② [gate-guards.ts](../../../packages/deep-research-pack/src/guards/internal/gate-guards.ts) 补传 `actualReviewSha256` 且不可读 `review.md` 哈希为 `null`；③ [freeze-transaction.ts](../../../packages/deep-research-pack/src/host/freeze-transaction.ts) 将 `tempRel` 推入 `staged` 前移至 `writeTemp` 之前，防半截临时文件遗留；④ [bundle-inspector.ts](../../../mcp/src/bundle/internal/bundle-inspector.ts) 在 `actualReviewSha256 === null` 时显式透传不省略，并用 `try/catch` 兜住 symlink/hardlink/超限读错误。
- **CI 单次化与 `yaml@2` 解析器替换（`79b1cdea`、`03476c83`）**：[.github/workflows/ci.yml](../../../.github/workflows/ci.yml) 去重 `docs:check`/`lint`/冗余 `build`，[.github/workflows/mcp.yml](../../../.github/workflows/mcp.yml) 将 `pnpm test:mcp` 守卫在 `workflow_dispatch`；删除 535 行手写 bash 解析器 `ci-workflow.ts`，在 [ci-workflow.test.ts](../../../tests/checks/test-infra/ci-workflow.test.ts) 改用 `yaml@2.9.1`（`uniqueKeys: true`）并加严吞错检测（捕获 `|| exit 0` 与 `|| :`）。
- **边界校验升格（`79b1cdea`）**：新增 [boundary-surfaces.spec.ts](../../../tests/pack/contract/boundary-surfaces.spec.ts) 覆盖中英 locale 键对等/遮蔽、350px/print 样式补丁与 CSS Modules `:global()` 作用域隔离。
- **Pass-2 §4.1 安全切割（`38711e52`）**：一次清理 116 文件、净删 **10,168 LOC**（退役 32/33 份冗余 `tests/checks/`、13 份冗余 `checks/lib/`、7 份零调用 `probes/analyze/`、3 份 `tests/run/analyze/`、5 份零调用 `tools/record/` 与 `ci-oracle`/`skill-golden`/`tests/INDEX.generated.md`）；内联 10 行 `syntaxFingerprint` 至 [type-escape-ledger.ts](../../../checks/lib/repo/type-escape-ledger.ts)；保留全部非 ES 调用依赖文件与 `smoke-lane.ts`/`registry.json`。

## Alternatives considered

- **全部删除 33/33 份 `tests/checks/`（包括 `gate-core-four-state.test.ts`）**：明确否决——实跑确认 `gate-core-four-state.test.ts` 是策展变异 `M-DM1` 与 `M-PS1` 的唯一单测击杀源，恢复保留以保住 `mutation.e2e` 40/40 KILLED。
- **为 `bundle-conformance.spec.ts` 复用并改写既有 `cross-surface-conformance.spec.ts`**：明确否决——保留既有 1–7 契约不动，新增独立文件补齐 `reviewSha256` 裂脑与 symlink 负控。
- **保留手写 `ci-workflow.ts` 并打正则补丁**：明确否决——历史 14 虫中占 12 虫，改用真实 `yaml@2` 解析器彻底消解。

## Consequences

- **信噪比与速度显著提升**：单批清理 **-10,168 LOC**（38711e52，116 文件），`pnpm test` 收敛为 **382 文件 / 3,541 用例**（188s 全量）；差分 Oracle 与回滚注入首次运行即捕获 4 个真生产 bug。
- **诚实边界与保留项**：① [gate-core-four-state.test.ts](../../../tests/checks/repo/gate-core-four-state.test.ts) 刻意保留（32/33 退役）以守住 `M-DM1`/`M-PS1` 变异击杀；② [boundary-surfaces.spec.ts](../../../tests/pack/contract/boundary-surfaces.spec.ts) 负责 L0 CSS/作用域/locale 契约，真实 Chromium 350px/print 几何仍由 [client-load.entry.ts](../../../checks/smoke/client-load.entry.ts) 承担；③ `protocol-pbt.spec.ts` 显式登记入 `layering.test.ts` 的 `MENTION_EXEMPT`（仅含断言文本）。

## Evidence

| 验证 | 结果 |
|---|---|
| `bundle-conformance` + `protocol-pbt` + `multi-write-rollback` | **TRUE RED → TRUE GREEN（21/21 PASS）**；`03476c83` 新增 symlink 负控后全绿 |
| `ci-workflow.test.ts`（`yaml@2`）与 `boundary-surfaces.spec.ts` | PASS（含负控与吞错检测） |
| `pnpm verify`（全量 L0） | **39/39 PASS** |
| `pnpm test` / `pnpm test:mcp`（`03476c83` 后实跑；`b21d5555` `pre-commit` 复验 2,528/2,528） | **382/382 文件（3,541/3,541 PASS）** / **5/5 文件（121/121 PASS）** |
| `pnpm typecheck` / `pnpm lint:type-aware` / `pnpm lint` / `pnpm dup` / `pnpm release:check` | **全绿**（**0 克隆 / 550 文件**，`OK version=0.4.28`） |
| `pack.e2e.ts` / `run-accept.e2e.ts` / `snapshot-replay.entry.ts` / `client-load.entry.ts --seed` | **ALL PASS**（含 print `overflow=visible height=973px`、暗色 print 19 samples ok） |
| `mutation.e2e.ts` | **PASS — 40/40 KILLED**（含 `M-DM1`/`M-PS1`、`M-GP2`–`M-GP7`） |
