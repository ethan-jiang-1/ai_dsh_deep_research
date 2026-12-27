# Agent Note: ts-02 测试树收敛至 Vitest 4 与严格 TypeScript

Status: implemented

> Supersedes（局部裁决）: [质量架构 v2 Note](../../archived/testing/2026-12-05-quality-architecture-v2.md) 中关于「保留 `node:test` + `.mjs` 与仅对核心子集跑 `tsc`」的局部阶段安排 · [DSH 0.2.2 五件套 Note](../../archived/testing/2026-12-07-dsh-022-dev-tooling-adoption.md) 与 [DSH 0.2.2 第二轮六件套 Note](../../archived/testing/2026-12-07-dsh-022-dev-tooling-round2.md) 中关于测试继续留在 `node:test` + `checkJs` 基线棘轮的过渡方案（两份 Note 其余工具链采纳决策保持有效）。

## Problem

在 `ts-01`（见 [ts-01 Note](../process/2026-12-07-ts-01-product-alignment-and-stop-bleeding.md)）完成产品包严格 TypeScript 收口后，仓内 350+ 份测试仍停留在 `node:test` + `.mjs` + 宽松 `checkJs` 基线棘轮阶段：
- 客户端 JSX/DOM 组件测试长期依赖自定义 CSS hook 与 `tests-client` 宽基线，无法捕获静态类型、模块边界与 React 单实例漂移；
- 宿主/运行/契约/门禁测试存在逾两千条 `checkJs` 历史债务，与 `vendor/dsh` 原生 Vitest 4 + TypeScript 测试基础设施脱节；
- 若只对 `packages/deep-research-pack/` 启用严格检查而放任 `tests/` 使用 `.mjs` 与弱棘轮，测试重构、重命名与跨边界接口变更仍会靠运行期才会暴露。

## Decision

将 `tests/` 全测试树收敛至 **Vitest 4 + 严格 `.ts`/`.tsx` + 类型感知 Lint**：
1. **统一测试底座**：引入根级 [vitest.config.ts](../../../vitest.config.ts)，配置 `pool: 'forks'`、`execArgv`（`--no-experimental-webstorage` + vendor helper 的条件旗标）与单实例 React `resolve.alias`，拆分为 `spec`、`checks` 与 `vendor` 三个 workspace project，并以 `v8` 作为覆盖率提供方（见 [测试宪法](../../../docs/testing.md)）。
2. **全量迁移 `.ts`/`.tsx` 与双面严格 TypeScript**：
   - 将全仓测试与测试夹具全量迁移为 `.ts`/`.tsx` 并接入 Vitest API，下线 CSS runtime hook 及 `checkJs` 基线棘轮与临时 `.mjs` 例外；
   - 建立解决方案根 `tsconfig.json` 与双面严格测试配置 [tsconfig.tests.json](../../../tsconfig.tests.json)（Host）及 [tsconfig.tests.client.json](../../../tsconfig.tests.client.json)（Client；两面均已关闭 `allowJs`/`checkJs`，由 [tests-tsconfig.test.ts](../../../tests/checks/repo/tests-tsconfig.test.ts) 钉住 include 覆盖面与严格开关），在 [研究图类型定义](../../../packages/deep-research-pack/src/client/research-graph/types.ts) 补齐类型声明后实现全测试树 `tsc` 零报错。
3. **Oxlint 类型感知检查与基线收窄**：在 [.oxlintrc.json](../../../.oxlintrc.json) 对 `tests/**/*.{ts,tsx}` 启用 type-aware 规则（只应用上游 5 条测试放宽，无整树规则关闭），将 [checks/no-unknown-casts-baseline.json](../../../checks/no-unknown-casts-baseline.json) 从 13 条收窄并锁定至 7 条（由 [no-unknown-casts.test.ts](../../../tests/checks/repo/no-unknown-casts.test.ts) 断言），同时修正暴露的静态分析与文档一致性问题。
4. **门禁与合同同步**：收紧测试命名与后缀门禁（[test-placement.ts](../../../checks/lib/repo/test-placement.ts)、[test-placement.test.ts](../../../tests/checks/repo/test-placement.test.ts)、[test-lanes.test.ts](../../../tests/checks/shared/test-lanes.test.ts)、[f-repo.ts](../../../checks/verify/gates/f-repo.ts)、[gates-cases.ts](../../../checks/lib/harness/gates-cases.ts)），仅允许 `.spec.{ts,tsx}`、`.test.ts`、`.vendor.spec.ts` 与 `-helpers.{ts,tsx}`，封堵 `.mjs` 回流并补充负例测试；同步更新 [docs/testing.md](../../../docs/testing.md)、[docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md)、[docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md) 及相关参考账本。

## Alternatives considered

- **继续保留 `node:test` + `checkJs` 渐进棘轮**：可免去一次性切换测试 API 与配置工程的成本，但无法利用 Vitest 4 原生 JSX/TSX 与覆盖率整合，且无法消灭 `.mjs` 与类型漂移债务。因此否决，并明确替代前述三份测试基础设施 Note 中的过渡裁决。
- **宽配置渐进迁完再分多轮收紧严格 TS**：曾评估先迁 `.ts` 用宽松 `tsconfig` 跑通后再分批开严，但多轮棘轮会引入双倍改动成本。直接在同阶段开启严格双面 `tsconfig` 与 type-aware lint 一次清零。

## Consequences

- **正向收益**：全仓测试、类型检查（`tsc` Host/Client/Scripts/Pack）、type-aware lint（565 文件零告警）与 63 项 `verify` 门禁实现统一对齐；覆盖率采集（`v8`）验证 201/201 源码文件全覆盖导入且无 `__name`/`__export` 合成噪声。
- **维护约束**：`tests/` 目录不再允许新增或回流 `.mjs` 测试/辅助文件；新增类型违规不再通过扩增 `checkJs` 基线豁免；仅剩余 248 份 `checks/`、`probes/`、`tools/` 脚本留待 ts-03 任务卡（`_backlog/_archived/settled_issues/2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md`） 关联的后续 `ts-03` 收口。

## Verification

在提交 `37bd0abd`（Wave 3A）实跑通过：
- `pnpm build && node tools/release/export-dist.ts`：通过（92 tarball 条目，705 文件）。
- `pnpm typecheck`：通过（0 报错）。
- `pnpm lint` 与 `pnpm lint:type-aware`：均 0 warning / 0 error（565 文件 204 规则）。
- `pnpm test:spec`（270 文件 / 2,297 用例）、`pnpm test:checks`（79 文件 / 364 用例）、`pnpm test:vendor`（6 文件 / 16 用例）：合计 2,677 用例全绿，0 跳过。
- `pnpm verify`：63/63 门禁通过（`md-links` 1164 ok、`notes` 330 ok、`align-ledger` 134 ok）；`pnpm docs:check`、`pnpm dup`（0 clones）、`pnpm release:check`、`pnpm test:coverage:src`（201/201 导入，line=91.55%、branch=82.39%、funcs=91.99%）均通过。
- 冒烟：`node checks/smoke/pack.e2e.ts`、`node checks/smoke/doctor.e2e.ts`、`DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts` 均 ALL PASS；定向门禁负例 `node checks/smoke/gates.e2e.ts --gate=test-placement,guard-red-record` 通过（`gates.e2e: 全绿（--case/--gate 仅跑 9 个注入案例 + 1 个对照；其余未计）`）。

## Related

- 需求卡（已结归档）：`_backlog/_archived/settled_issues/2026-12-07-ts-02-tests-vitest-convergence.md`
- 前序阶段 Note：[ts-01 产品面 100% 对齐与停血线](../process/2026-12-07-ts-01-product-alignment-and-stop-bleeding.md)
- 活合同锚点：[docs/testing.md](../../../docs/testing.md) · [docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md) · [docs/architecture.md](../../../docs/architecture.md)
- 调研基线：typescript-alignment-with-vendor-dsh（`_backlog/_archived/research/typescript-alignment-with-vendor-dsh/README.md`）
- 被局部取代的前序 Note：[质量架构 v2](../../archived/testing/2026-12-05-quality-architecture-v2.md) · [DSH 0.2.2 五件套](../../archived/testing/2026-12-07-dsh-022-dev-tooling-adoption.md) · [DSH 0.2.2 第二轮六件套](../../archived/testing/2026-12-07-dsh-022-dev-tooling-round2.md)
