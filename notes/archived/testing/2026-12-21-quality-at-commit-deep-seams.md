# Agent Note: 提交期质量防线——三条深缝层、进程内蜕变神谕与全仓零盲区

Status: implemented
Archived: 2026-12-30

## Problem

三轮 classics 探索（`BUG-856–944`，共 89 张）在既有全绿测试与 `verify` 上持续命中同一批结构族：Markdown 围栏与注释泄漏、客户端 `follow` 流 clean-end 与有界快照覆盖、盘侧会话日志 `agentPreset` 与 `isSeeded` 多读者分叉、薄壳门禁缺失输入时静默跳过，以及刚合入的根包 `mcp/` 脱离 `oxlint`、语义护栏与 `pre-commit` 路由。

调研报告（归档于 [`quality-at-commit`](../../../_backlog/_archived/research/quality-at-commit/README.md)）诊断出了「修实例不收口类」与「oracle 不一致」，但其部分处方（import 图消费者闭包白名单、提交期跑子进程变异测试、手写 `class` 分类台账与口号式 DoD）既拦不住未 import 缝层的新违规者，又会打爆本地 `pre-commit < 15s` 与 CI 预算，并与既有否决决定冲突。

## Decision

围绕「让错误在写代码/提交时刻就写不出来或毫秒级必红」收口四项决定：

1. **加深三条高频复发缝层并封杀绕过原语**：
   - `follow` 流消费（`packages/deep-research-pack/src/client/contract/session-follow.ts`）：收敛出 `followMonotonicEvents`，将 clean-end 退避重订与 `hasMore` 有界快照单调合并收进同一缝层；`followWithCleanEndRetry` 增补 `onExhausted`（`'throw' | 'stop'`）与 `wakeRetry`，使 `packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts` 复用同一重试内核并兼顾显式 re-sync 唤醒、自动退避与耗尽锁存；累积型 UI 消费者统一迁移至 `followMonotonicEvents`。
   - 盘侧会话事实（`packages/deep-research-pack/src/lib/events/journal-wire.ts`）：新增 `durableAgentPresetOf` 与 `ownSessionEventsOf` 唯一正本（使用 `asRecord` 零新增类型逃逸），统一收口 `checks/lib/shared/agent-preset.ts` 与相关分析/门禁消费者，并顺手修正 `session-replay.ts` 与 `session-title-fallback.ts` 只读 header 的缺陷。
   - Markdown 遮罩与围栏抽取（`packages/deep-research-pack/src/lib/shared/markdown-mask.ts`）：以零强转运行时 symbol brand 定义 `MaskedMarkdownLines`（编译期拒绝裸 `string[]`），新增 `extractFencedBlocks` 作为唯一 CommonMark 围栏块提取正本，迁走 `checks/lib/repo/backlog-liveness.ts` 与 `checks/lib/repo/fix-evidence.ts` 中的手写围栏状态机，并修复所有漏遮罩读者。
   - AST 静态封杀（`tests/checks/repo/semantic-guardrails.test.ts`）：新增 `rawFollowBypass`、`rawSessionPresetFold` 与 `handRolledMarkdownFence` 规则及 `MaskedMarkdownLines` 编译期负控；不再维护消费者 import 闭包白名单。

2. **进程内毫秒级强神谕 + 薄壳纯核门禁 + Nightly 定向变异**：
   - 新增 `tests/contracts/markdown-metamorphic-oracle.spec.ts`，对全仓纯 Markdown 结构读者断言五种 CommonMark 非正文包装下的蜕变恒等性（附裸毒丸正控防空转）。
   - 将 `checks/verify/gates/b-pack-surface.ts` 拆成薄 I/O 壳与全输入纯核 `checks/lib/repo/pack-surface.ts`（缺失文件以 `null` 传核并 fail-loud），新增 `tests/checks/repo/gate-core-four-state.test.ts` 覆盖缺输入 / 空语料 / 锚点丢失 / 自述篡改四态负控矩阵。
   - 保持 `checks/smoke/mutation.e2e.ts` 留在 Nightly（不进 `pre-commit` 或 Push CI），新增 `--file` / `--id` 定向参数，并将 `checks/lib/test-infra/mutation-core.ts` 策展变异体从 32 扩至 40（覆盖掩码、单调流、durable preset、正文新鲜度与 `pack-surface` 失败类）。

3. **全仓零盲区纳管（含根包 `mcp/`）**：
   - 将 `mcp/src/**` 与 `mcp/tests/**` 纳入 `.oxlintrc.json`、`.oxlintrc.staged.json`、`checks/verify/gates/b-pack-lint.ts`、`checks/lib/repo/lint-rule-fingerprint.ts`、`tsconfig.tests.json` 与 `tests/checks/repo/semantic-guardrails.test.ts`（修复 BOM-safe JSON 与类型感知 lint 问题）。
   - 更新 `checks/lib/harness/change-scope-route.ts` 与 `tools/test/pre-commit-scope.ts` 精准路由 `mcp/**`、`_dist/**`、`snapshots/**` 等目录，并在 `tests/checks/harness/change-scope-route.test.ts` 固化全仓零未知兜底桶完整性断言。
   - 在 `tests/checks/test-infra/test-surface.test.ts` 增加 `packages/deep-research-pack/src/**` 与 `mcp/src/**` 的传递静态测试可达性检查（仅五处纯 CLI/进程壳进封顶 `REACHABILITY_SMOKE_ONLY`）。

4. **不引入手写 `class` 台账字段与口号式 DoD**：
   - 维持 `tests/checks/test-infra/asset-ledger.test.ts` 的 `self-referential` 预算（46）、`checks/type-escape-baseline.json` 与 `checks/no-unknown-casts-baseline.json` 不上调。

## Alternatives considered

- **消费者 import 图闭包白名单**：被否决。漏调 `maskMarkdownLines` 或裸读日志的新缺陷恰恰不 import 目标 helper，扫描 import 图看不见真正的违规者，反而把维护成本转嫁成手改白名单。
- **把子进程 `mutation.e2e.ts` 塞进 `pre-commit` 或 Push CI**：被否决。单变异体冷起 Vitest 约数秒，会打爆本地 `< 15s` 提交预算与 CI `smoke-cost-budget`；改为提交期跑毫秒级蜕变与纯核四态矩阵，变异测试留在 Nightly 并提供 `--file` / `--id` 按需定向验。
- **在 `guard-ledger` / bug 卡增加手写 `class` 字段与文字 DoD 清单**：被否决。与 [守卫账本主键否决 Note](../../rejected/process/2026-12-09-guard-ledger-mechanism-key.md) 及 [质量架构 v2 Note](../../archived/testing/2026-12-05-quality-architecture-v2.md) 的元数据门禁冻结令冲突，且无法在写代码或提交时刻自动拦截缺陷。

## Consequences

- `follow`、盘侧会话日志与 Markdown 结构解析三条缝层的绕过路径在编译期与 L0 静态扫描阶段直接变红，减少多读者漂移与同族复发。
- 新增 `mcp/` 源文件或根级配置一旦漏出 lint、护栏或 `pre-commit` 路由，或在 `pack/src/` 与 `mcp/src/` 中出现零测试可达模块，会在默认 `pnpm test` 毫秒级报红。
- `pack-surface` 等纯判据门禁不再依赖整仓拷贝子进程即可完整验证四态负控。
- `extractFencedBlocks` 统一了 `backlog-liveness`、`fix-evidence` 与契约测试的围栏语义；`tests/contracts/skill-parser-contract.spec.ts` 在测试层解开 4 反引号示例外层后继续以严格遮罩状态调用 `foldLibrary`。

## Verification

- `pnpm build && node tools/release/export-dist.ts` — exit 0（`export-dist: 全绿`，`dsh-deep-research-pack` 与 `dsh-deep-research-mcp` 双包构建成功）
- `node tools/record/record-asset-ledger.ts && node tools/record/render-test-index.ts && pnpm docs:gen` — exit 0（`406 assets {"canonical":214,"structured":104,"external":42,"self-referential":46}`，`self-referential` 预算 46 未上调）
- `source tools/env.sh && pnpm verify` — exit 0（`verify: 全绿`，68/68 PASS）
- `source tools/env.sh && pnpm test && pnpm test:mcp` — exit 0（`pnpm test` 406/406 files、3,221/3,221 tests passed，70.94s；`pnpm test:mcp` 3/3 files、17/17 tests passed，1.29s）
- `pnpm typecheck && pnpm lint && pnpm dup && pnpm release:check` — exit 0（全 5 个 tsconfig 0 报错、`oxlint` 快速档全绿、`jscpd` 0 clones / 0.00% across 483 files、`release-check: OK version=0.4.21`）
- `oxlint -c .oxlintrc.json --report-unused-disable-directives-severity=error`（type-aware，定向扫 `mcp/src`、`mcp/tests` 与本批新建/收口核心 15 个文件）— exit 0（0 errors、0 warnings）；全仓 `pnpm lint:type-aware` 尚存 `HEAD`（`f163485e`）既有 38 条历史报错（分布于 14 个既往文件，本变更未跨面混修）
- `node checks/smoke/mutation.e2e.ts --id M-MM1 --id M-MM2 --id M-SF1 --id M-SF2 --id M-AP1 --id M-AP2 --id M-DM1 --id M-PS1` — exit 0（`8/8 mutants killed, 0 survived, 0 unapplied (13.5s)`）
- `source tools/env.sh && node checks/smoke/gates.e2e.ts --gate=surface-disabled-sync --gate=pack-lint --gate=lint-rule-fingerprint` — exit 0（`全绿（--case/--gate 仅跑 7 个注入案例 + 0 个对照）`）
- `node tools/test/pre-commit-scope.ts --files mcp/src/service.ts` — exit 0（`MODE=scoped`，路由 `mcp/tests/unit/{deals-guard-compat,hitl-resolver,service-idempotency}.spec.ts`、`tests/checks/repo/semantic-guardrails.test.ts`、`tests/checks/test-infra/test-surface.test.ts` 与 `pack-lint`）

## Related

- [验证宪法](../../../docs/testing.md)（§2.11）
- [quality-at-commit 调研归档](../../../_backlog/_archived/research/quality-at-commit/README.md)
- [classics 批预防资产 Note](./2026-12-20-classics-prevention-assets.md)
- [质量架构 v2 Note](../../archived/testing/2026-12-05-quality-architecture-v2.md)
- [守卫账本主键否决 Note](../../rejected/process/2026-12-09-guard-ledger-mechanism-key.md)
