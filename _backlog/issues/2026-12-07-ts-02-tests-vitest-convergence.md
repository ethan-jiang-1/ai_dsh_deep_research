---
status: 待落地
opened: 2026-12-07
---

# 推敲：[2/3 · Phase 2] 全仓 354 份 node:test 测试收敛至 Vitest 4 + 严格 .ts/.tsx、拔除 CSS Hook 与清零 2,116 条 checkJs 债务

> 立卡：2026-12-07 ｜ 状态：待落地 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：implemented — `notes/implemented/testing/2026-12-07-ts-02-tests-vitest-convergence.md`（交付时写；业务验收 owner = 用户）

## 问题与期望结果

### 总图定位与前置依赖（3 卡有序推进 · 第 2/3 张）

本卡源自已定性调研 [typescript-alignment-with-vendor-dsh](../research/typescript-alignment-with-vendor-dsh/README.md)（[主报告](../research/typescript-alignment-with-vendor-dsh/2026-12-07-deep-research-language-and-gap-audit.md) · [重构蓝图](../research/typescript-alignment-with-vendor-dsh/2026-12-07-client-topology-and-refactor-blueprint.md) · [原始取证附卷](../research/typescript-alignment-with-vendor-dsh/2026-12-07-oxlint-jscpd-and-coupling-inventory.md)），预计 **5–8 人日**：

- **硬前置依赖**：
  1. **卡 1（1/3）** [2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding](../_archived/settled_issues/2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding.md) 已结归档（`cab42db1`：Oxlint 全家桶、`language-discipline` 守卫、`no-unknown-casts` 棘轮均已在位）；
  2. **人类架构确认（ADR 取代前置 · 已于 2026-12-08 获授权）**：已取得用户对「正式升级测试栈至 Vitest 4、并撰写新 Note `Supersedes` 原 3 篇 `notes/implemented/testing/`（[v2 Note](../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md)、[五件套 Note](../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md)、[六件套 Note](../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-round2.md)）局部『维持 `node:test`、零 Vitest』取舍」的显式授权。
- **下游解锁**：本卡收口后核销临时例外 #1（存量 `.mjs` 测试），为 [卡 3（3/3）](2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md) 全量脚本收敛扫清障碍。

### 核心问题（4 类测试树历史债务）

1. **测试树长期停留在 `node:test` + `.mjs` 与 `2,116` 条历史 `checkJs` 债务中**：`tests/` 共 `354 .mjs`（`69,090L` / `353` 套件 / `~2,651` 用例），依靠 `tsconfig.tests.json`（`551` 条诊断）与 `tsconfig.tests-client.json`（`1,565` 条诊断）双棘轮勉强维持；且测试文件当前被 `.oxlintrc.json` 的类型感知规则排除在外。
2. **JSX / CSS Modules 测试靠脆弱的人工钩子维持且污染覆盖率**：[css-module-helpers.mjs](../../tests/cockpit/css-module-helpers.mjs) 用 `node:module register()` 拦截 `.module.css`；`tsx/esm` + `node --experimental-test-coverage` 会向 `.tsx` LCOV 注入 `__name`/`__export` 等合成函数，无法像 `vendor/dsh` 那样用 `@vitest/coverage-v8` 精确度量客户端覆盖率。
3. **测试工具复用与运行环境被双跑器撕裂**：因避让 Vitest，上游 `vendor/dsh/packages/test-support/client-runtime`、`session-snapshot` 等标准入口无法直接导入，只能绕行零 Vitest 子模块。
4. **测试代码本体迁移阻力其实极小，但治理骨架深度绑定 `.spec.mjs`/`.test.mjs`**：全树 `353/353` 套件 100% 使用标准 `node:assert/strict`（`0` `t.test`、`17` `t.after`、`9` `t.mock`、`10` `mock.*`），无需重写断言；真正需要小心手术升级的是 `layering`、`test-lanes`、`test-placement`、`test-owner-mirror`、`asset-ledger`、`guard-ledger`、`pre-commit-scope` 等 **12 处测试治理基建**。

### 期望结果

1. 建成统一根 `vitest.config.ts`（`pool: 'forks'` + `--no-webstorage` + `standardDecoratorPlugin()` + `vite-tsconfig-paths` + 单实例 React `resolve.alias` 锚定仓库根 `./node_modules/`），通过 projects/配置划分对齐原 `spec` / `checks` / `vendor` 三车道边界；
2. 升级 12 处测试治理基建与 `package.json` / `.github/workflows/ci.yml`，保证迁移全过程中非重叠车道语义、归档 bug `guard.path` 可解析性（经 `checks/test-path-redirects.json`）与 `pre-commit < 15s` 路由零破坏；
3. 分 4 批将全仓 `354` 份 `.mjs` 测试迁为严格 `.ts`/`.tsx` + Vitest 4（**保留 `node:assert/strict`，不机械重写 ~2,651 条断言**），全面清零 `2,116` 条 `checkJs` 历史诊断并彻底拔除 `css-module-helpers.mjs` 与双套 `checkJs` 棘轮；
4. 让全部测试文件纳入严格 `tsconfig.tests.json` 与 `.oxlintrc.json`（套用 `vendor/dsh` 5 条测试放宽规则），用 `@vitest/coverage-v8` 接管 `src-coverage.mjs`，正式核销 `language-discipline` 中的临时例外 #1。

## 当前情况

### 实施进度（截至 2026-12-08 · 分支 `feat/upgrade-dsh-0.2.2`）

- **Slice 1 · Vitest 4 基建与根 `vitest.config.ts`**：**已提交（`0b88d664`）**——对齐 `vendor/dsh` `pool: 'forks'` / `--no-webstorage` / 单实例 React alias，建立 `spec` / `checks` / `vendor` 三套 Vitest project；
- **Slice 2 · 12 处测试治理骨架升级**：**已提交（`ce19ca57`）**——`layering`、`test-lanes`、`test-placement`、`test-owner-mirror`、`asset-ledger`、`guard-ledger`、`pre-commit-scope` 等已支持 `.mjs`/`.ts`/`.tsx` 过渡双认（提交前 `65/65` gates、`2297+371+16` 用例实测通过）；
- **Slice 3 · Batch 2A（低耦合先行 `62/363` 份：`tests/vendor` 6 + `tests/contracts` 9 + `tests/pack` 46 + `tests/fixtures/events.ts` 1）**：**本批收尾完成（62/363 已迁 `.ts` + Vitest 4）**——
  - 全批 `node:assert/strict` 原样保留、零 `any`/零新 `as unknown`、`checks/language-legacy-tests.json` 已由 `363` 降至 `301`、`checks/test-path-redirects.json` 与活引用已同步；
  - `checks/checkjs-baseline.json` 已实测 `--lower` 从 `545` 降至 `454`（全量已迁移 `.ts` 测试 **0 条诊断**），`asset-ledger`（356 资产）与 `tests/INDEX.generated.md` 已刷新；
  - 通过 Batch 2A 全链验证后即落提交，随即启动 **Batch 2B**；
- **Slice 3 · Batch 2B（`tests/cockpit/` `108` 份 + 拔除 `css-module-helpers.mjs` + 清零 `1,565` 条 client 诊断）**：**下一步立即启动**（已静态扫描确认零 JSX 语法，可全数直迁 `.ts`）；
- **Slice 3 · Batch 2C（`tests/run/` `112` 份迁 `.ts` + `test:spec` 切纯 Vitest）**：**未开始**；
- **Slice 3 · Batch 2D（`tests/checks/` `80` 份迁 `.test.ts` + `test:checks` 切纯 Vitest）**：**未开始**；
- **Slice 4（`probes/` + `checks/smoke/` 升入 `tsconfig.scripts.json`、严格 `tsconfig.tests.json`、删 7 份旧棘轮/CSS Hook 遗产、tests 接入 type-aware Oxlint + `@vitest/coverage-v8`）**：**未开始**；
- **Slice 5（核销临时例外 #1、全量回归与冒烟地板、独立只读自审、交付 Note + 取代 3 篇旧 Note + 归档）**：**未开始**。

### 存量盘点与工作区基线

- **临时例外 #1 存量**（`checks/language-legacy-tests.json`）：开卡时 `363` 份，Batch 2A 工作区已消减 `62` 份，剩余 **`301` 份**（`tests/cockpit` `109` 含待删 `css-module-helpers.mjs`、`tests/run` `112`、`tests/checks` `80`）；
- **原基线背景**：`tests/` `354 .mjs`（`69,090L` / `353` 套件 / `~2,651` 用例）、`tsconfig.tests.json`（`551 → 545 → 454` 条，全部已迁移 `.ts` 为 0 诊断）与 `tsconfig.tests-client.json`（`1,565` 条基线，随 Batch 2B 清零）；
- **历史迁移锚点**：仅 `2` 份测试启动 `node:child_process`（在非 `layering` 违禁边界下受 `MENTION_EXEMPT` 管理），`42` 份使用 `jsdom`、`2` 份使用 `@testing-library/react`。

## 未决问题

无工程未决（人类授权已于 2026-12-08 确认，按 Slice 3 → Slice 4 → Slice 5 推进中）。

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 核对 [docs/testing.md](../../docs/testing.md)、[tests/AGENTS.md](../../tests/AGENTS.md)、[docs/policy.md](../../docs/policy.md)：本卡升级后必须同步更新这三处文档的测试运行器口径、车道后缀与覆盖率采集通道；
  - 核对 `notes/implemented/testing/` 前述 3 篇 Note：在交付 Note 中显式标注 `Supersedes` 其中「不引入 Vitest」的局部段落，同时完整保留它们建立的所有真实 DSH 原语装配、V4 线协议、Chromium 神谕与语义守卫资产；
  - 核对 `notes/rejected/`（`2026-10-23-gate-registry.md`、`2026-09-24-floor-gates.md`）：本卡只换测试运行器与 TS 类型面，不设内容 floor、不重构 L0 gate registry；保留 `tests/fixtures/guard-ledger/ledger.json` 与 `checks/test-path-redirects.json` 完整映射归档缺陷 `guard.path`。

## 下一步（详细重构步骤与细则）

### 步骤 1 · 安装 Vitest 4 基建与搭建根 `vitest.config.ts`

1. 在根 [package.json](../../package.json) `devDependencies` 安装兼容 `vendor/dsh` 的 `vitest`、`@vitest/coverage-v8`、`vite-tsconfig-paths`（确认版本锁定且不破坏 `vendor-links`；注意本仓根上已有 `react`、`react-dom`、`@types/react`、`@types/react-dom`、`jsdom`）。
2. 新建根 `vitest.config.ts`，**精确复刻 `vendor/dsh/vitest.config.ts` 与 `vitest.shared.ts` 契约**：
   - `pool: 'forks'` + `execArgv: ['--no-webstorage']`（防 Node 24 CJS 词法解析 worker 崩溃与原生 WebStorage 遮蔽 `jsdom`）；
   - 引入 `standardDecoratorPlugin()`（如本仓涉及或复用）；
   - 引入 `vite-tsconfig-paths` 解析 `tsconfig.tsx.json` / `tsconfig.tests.json` 与 `vendor/dsh` 源码面；
   - **强制单实例 React `resolve.alias`**：将 `react`、`react/jsx-runtime`、`react/jsx-dev-runtime`、`react-dom`（含 `/client`、`/server`）精确锚定到仓库根 `./node_modules/` 并配 `dedupe`，彻底杜绝加载 `vendor/dsh` 组件时因双 React 实例引起的 Hooks 崩溃；
   - 配置三套明确分离的 Vitest project / 过滤面，一一对应既有车道：`spec`（`tests/{run,cockpit,pack,contracts}/**/*.spec.{ts,tsx}`）、`checks`（`tests/checks/*/*.test.ts`）、`vendor`（`tests/vendor/*.vendor.spec.ts`），同时在过渡期容忍尚未迁移的 `.mjs` 不冲突。
3. **验证**：用 1 份探针测试在 Vitest 下实跑真实 `SlotRegistry` / `LocaleRuntime` / `*.module.css`（不依赖 `css-module-helpers.mjs`）绿灯，且 React 单实例 hooks 正常。

### 步骤 2 · 升级 12 处测试治理基建为「`.mjs` / `.ts`/`.tsx` 过渡双认」

在动第一份业务测试文件之前，先一次性升级全部测试治理与路由代码（使每批迁移过程中 `pnpm verify` 与 `pnpm test` 始终处于全绿受控态）：

1. **车道与位置守卫**：[tests/checks/shared/test-lanes.test.mjs](../../tests/checks/shared/test-lanes.test.mjs)、[tests/checks/repo/test-placement.test.mjs](../../tests/checks/repo/test-placement.test.mjs)、[checks/lib/repo/test-placement.mjs](../../checks/lib/repo/test-placement.mjs) 与 [tests/checks/shared/test-owner-mirror.test.mjs](../../tests/checks/shared/test-owner-mirror.test.mjs) 兼容 `.spec.ts`/`.spec.tsx`/`.test.ts`/`.vendor.spec.ts` 与过渡期存量 `.mjs`；严守「非 `checks/` 禁 `*.test.*`、禁 `*.e2e.*`/`*.entry.*`、`0` `.skip`/`.only`/`.todo`」。
2. **Layering 无密钥闭环守卫**：[tests/checks/test-infra/layering.test.mjs](../../tests/checks/test-infra/layering.test.mjs) 与 [checks/lib/test-infra/keyless-imports.mjs](../../checks/lib/test-infra/keyless-imports.mjs) 识别新后缀，第 ④ / ④b 条命令钉平滑升级为同时/过渡校验 `vitest` 运行命令（严禁降级 `layering` ①②③）。
3. **两本测试账本与生成器**：[checks/lib/test-infra/asset-ledger.mjs](../../checks/lib/test-infra/asset-ledger.mjs)、`checks/lib/test-infra/test-index.mjs`、`tools/record/record-asset-ledger.mjs`、`tools/record/render-test-index.mjs` 与 `tests/checks/test-infra/guard-ledger.test.mjs` 升级识别 `.ts`/`.tsx` AST 与 Vitest `it`/`test`/`describe` 用例标题，保持 `oracleType` 推导语义完全等价。
4. **Pre-commit 路由、静默包装与覆盖率**：[checks/lib/harness/change-scope-route.mjs](../../checks/lib/harness/change-scope-route.mjs)、`tools/test/pre-commit-scope.mjs`、`tools/test/run-silent.mjs`、[tools/test/src-coverage.mjs](../../tools/test/src-coverage.mjs) 支持将 `.spec.ts`/`.spec.tsx`/`.test.ts` 路由到 Vitest（`pnpm exec vitest run <paths>`），保留 `< 15s` 本地 `pre-commit` 预算。
5. **路径重定向账本联动规则**：在 `checks/test-path-redirects.json` 确保每批 `.spec.mjs → .spec.ts/.tsx` 改名都有唯一可追踪跳转，保证 `tests/fixtures/guard-ledger/ledger.json` 与已归档 bug 的 `guard.path` 100% 不失链。

### 步骤 3 · 分 4 批迁入 Vitest 4 + 严格 TS/TSX（保留 `node:assert/strict`）

遵守两项硬纪律：**① 保留 `node:assert/strict`，绝不机械重写约 2,651 条断言（规避批量改写断言引入假绿风险）；② 每批拆分为「纯 `git mv` + runner 切换 Commit」与「类型收窄 / 清零 `checkJs` Commit」**：

- **Batch 2A（低耦合先行 · `62` 份）**：`tests/vendor/`（6）+ `tests/contracts/`（9）+ `tests/pack/`（47）+ `tests/fixtures/`（5 `.mjs` 夹具）。率先切换为 `import { afterEach, beforeEach, describe, expect, it, test, vi } from 'vitest'`（主干用 `test`/`describe` + 原 `node:assert/strict`），验证 Vitest `vendor` 车道与包契约全绿，顺手将 `dsh-host-bench-helpers.ts` 里不必要的 `as unknown` 能删尽删。
- **Batch 2B（最大红利批 · `110` 份 `tests/cockpit/`）**：
  - 将 110 份 `tests/cockpit/**/*.mjs` 全部迁为 `.spec.ts` / `.spec.tsx`（含组件 JSX 直接在 `.spec.tsx` 中测试）；
  - **拔除人工钩子**：全面脱离 `tests/cockpit/css-module-helpers.mjs`，由 Vitest 原生 CSS Modules 处理；
  - 一次性修复 **`1,565` 条 `checkjs-client-baseline.json` 诊断**，退役 `tsconfig.tests-client.json` 与 `checks/checkjs-client-baseline.json`；
  - 验证全部 `42` 份 `jsdom` 测试与 `@testing-library/react` 用例在 `pool: 'forks'` + 单实例 React alias 下 100% 绿灯。
- **Batch 2C（域核心批 · `112` 份 `tests/run/`）**：迁为 `.spec.ts`（注意转换 `t.after` / `t.mock` / `mock.*` 为 Vitest `onTestFinished` / `vi.spyOn` / `vi.useFakeTimers`，严格核查 `afterEach` 清理顺序防止用例间污染，同步覆盖 `fast-check` 状态机套件与 `crash-recovery-replay`）。
- **Batch 2D（门禁与自测批 · `77` 份 `tests/checks/`）**：迁为 `.test.ts`（同步清零 `551` 条 `checkjs-baseline.json` 诊断），确认 `tests/checks/repo/semantic-guardrails.test.ts`、`backlog-liveness.test.ts`、`docs-consistency.test.ts` 全部在 Vitest 4 下全绿且速度不退化。

### 步骤 4 · 退役旧跑器遗产与双套 `checkJs` 棘轮 + 接入 Oxlint 全集

1. 正式删除已无消费者的历史遗产文件：
   - `tests/cockpit/css-module-helpers.mjs`
   - `tsconfig.tests-client.json`
   - `checks/checkjs-baseline.json`
   - `checks/checkjs-client-baseline.json`
   - `tools/test/checkjs-baseline.mjs`
   - `checks/lib/test-infra/checkjs-ratchet.mjs`
   - `tests/checks/test-infra/tests-typecheck.test.ts`（并入全仓统一 `tsc -p tsconfig.tests.json --noEmit`，实现**全测试树 0 诊断**！）
2. 升级根 `tsconfig.tests.json`：移除 `allowJs`/`checkJs`/`noImplicitAny: false` 等过渡妥协，继承 `vendor/dsh/tsconfig.base.client.json`（或拆分 Host/Client 测试面）纳管全部 `tests/**/*.{ts,tsx}` 严格类型检查。
3. 升级根 `.oxlintrc.json`：让 `tests/**/*.{ts,tsx}` 全面受 `typeAware: true` + `sonarjs` + `@stylistic` 检查，同步套用 `vendor/dsh/.oxlintrc.json` 的 5 条测试放宽（`no-non-null-assertion`、`no-unnecessary-condition`、`only-throw-error`、`require-await`、`restrict-template-expressions`），并将 `tests/` 中高危 Oxlint 告警清零；用 `--prune` 核销可清除的测试侧 `as unknown`。
4. 升级 `tools/test/src-coverage.mjs` 与 `package.json` `test:coverage` 改为调用 `vitest run --coverage`（`@vitest/coverage-v8`），核实 `.tsx` 覆盖率表不再含 `__name`/`__export` 等合成函数噪声。

### 步骤 5 · 核销临时例外 #1、更新基线生成物与发布决策 Note

1. 从 `language-discipline` 门禁与 `docs/contracts/code-discipline.md` 中**正式核销「临时 1 · 存量 `.mjs` 测试集」**（即 `tests/` 目录从当天起全面禁止任何 `.mjs` 测试，配负控红证验证）；
2. 重生成并校验全部账本与生成物：`node tools/record/record-asset-ledger.mjs`、`node tools/record/render-test-index.mjs`、`pnpm docs:gen`，核查 `checks/test-path-redirects.json` 与 `guard-ledger`；
3. 更新 `package.json`（`test` / `test:spec` / `test:checks` / `test:vendor` / `test:coverage` 全切 Vitest 4，移除 `typecheck:tests`）、`.github/workflows/ci.yml`、`docs/testing.md`、`tests/AGENTS.md`、`docs/reference/commands.md`；
4. 编写 `notes/implemented/testing/2026-12-07-ts-02-tests-vitest-convergence.md`（显式声明取代旧 Note 中局部「不引入 Vitest」取舍），完成全量验证。

## 方案与取舍

- **为何不重写 2,651 条 `node:assert/strict` 断言为 `expect(...)`**：两者在 Vitest 4 下完全原生兼容且抛错等价；不改写断言本体可彻底避免大规模 regex/AST 转换带来的静默断言失效。
- **为何必须先改 12 处基建再分 4 批迁测试**：若只迁一部分测试而不先升级 `layering`/`test-lanes`/`asset-ledger`/`pre-commit-scope`，每动一批都会卡死在门禁和钩子防线上，无法分段提交和评审。
- **为何一并清零 2,116 条 `checkJs` 债而不是带病进 `.ts`**：`.ts` 文件绝不允许靠 `// @ts-nocheck` 或 `noImplicitAny: false` 蒙混，趁迁后缀逐批补齐强类型与 DSH `TestClient` 夹具是消灭“假类型测试”的最佳窗口。

## 判据形状

- **权威事实**：`vitest.config.ts`、`tsconfig.tests.json`、`.oxlintrc.json`、`tests/fixtures/asset-ledger/ledger.json`、`tests/fixtures/guard-ledger/ledger.json`、`checks/test-path-redirects.json`。
- **读取方**：`pnpm test` / `pnpm test:vendor` / `pnpm test:coverage`、`tests/checks/test-infra/{layering,test-owner-mirror,asset-ledger,guard-ledger}.test.ts`、`tests/checks/shared/test-lanes.test.ts`、`tests/checks/repo/language-discipline.test.mjs`。
- **坏输入**：
  - `tests/` 残留或新增任何 `.mjs` 测试文件 → `language-discipline` / `test-lanes` 红；
  - `tests/` 内引入 `child_process` / `playwright` / `credentials` / 未豁免禁物 → `layering` 红；
  - 归档缺陷 `guard.path` 解析失败或测试总量少于原基线 → `backlog-liveness` / `guard-ledger` / `test-lanes` 防空语料红；
  - 跨 React 实例挂载 `vendor/dsh` 组件触发 Invalid hook call → `browser-plugin.spec.tsx` / `assembled-client-boot.spec.tsx` 立即红。
- **旧形态与退场**：`css-module-helpers.mjs`、`tsconfig.tests-client.json`、`checkjs-baseline*`、`node --test` 运行器与临时例外 #1 全部删除退出。
- **反证**：为 `language-discipline`（`tests/` 放回 `.mjs` 红）、`layering`（TS 测试传递引入 `spawn` 红）、`test-lanes`（加 `.skip` 红）跑先红后绿验证。

## 验收标准

- [ ] **AC1（Vitest 4 底座与单实例 React）**：根 `vitest.config.ts` 按 `vendor/dsh` 配置 `pool: 'forks'`、`--no-webstorage` 与单实例 React `resolve.alias`，`pnpm test` 与 `pnpm test:vendor` 统一经 Vitest 4 运行且用例数只增不减（>= 原 2,651 用例，0 skip）。
- [ ] **AC2（全测试树 `.ts`/`.tsx` + 核销临时例外 #1）**：`tests/` 内 354 份原 `.mjs` 全部迁为 `.ts`/`.tsx`（保留 `node:assert/strict`），`language-discipline` 正式核销「存量 `.mjs` 测试」临时例外并在 `tests/` 放入任何 `.mjs` 必红。
- [ ] **AC3（拔除 CSS hook 与清零 2,116 `checkJs` 债务）**：`css-module-helpers.mjs`、`tsconfig.tests-client.json` 与两份 `checkjs-*baseline.json` 彻底退役；`tsc -p tsconfig.tests.json --noEmit` 0 诊断；`tests/` 全量通过 `oxlint`（`typeAware: true` + 5 条测试放宽）与 `no-unknown-casts`（只减不增）。
- [ ] **AC4（治理骨架与覆盖率无损衔接）**：`layering`、`test-lanes`、`test-placement`、`test-owner-mirror`、`asset-ledger`、`guard-ledger`、`pre-commit-scope`、`tests/INDEX.generated.md` 全绿且 `checks/test-path-redirects.json` 保全部归档缺陷 `guard.path` 100% 存活；`src-coverage.mjs` 切换至 `@vitest/coverage-v8`，LCOV 不含 `__name`/`__export` 合成噪声。
- [ ] **AC5（全链回归地板 & `vendor/dsh` 零改动）**：`pnpm build && pnpm typecheck && pnpm lint && pnpm lint:type-aware && pnpm dup && pnpm verify && pnpm test && pnpm test:vendor && pnpm docs:check && node checks/smoke/pack.e2e.mjs` 全绿，`git -C vendor/dsh status --short` 为空。

## 关闭条件

全部 AC1–AC5 实跑绿灯、完成独立上下文语义自审与用户业务验收，并同变更提交 `notes/implemented/testing/2026-12-07-ts-02-tests-vitest-convergence.md`（显式登记 `Supersedes` 原局部「零 Vitest」取舍），卡片翻 `已结` 迁入 `_backlog/_archived/settled_issues/`。
