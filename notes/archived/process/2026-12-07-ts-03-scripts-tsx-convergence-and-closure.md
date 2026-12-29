# Agent Note: 维护脚本全量收敛严格 TypeScript 与 type-aware 静态面，闭环 Tier A 语言宪法（TS-03）

Status: implemented
Archived: 2026-12-30

## Problem

`ts-01`（[产品面全对齐](../process/2026-12-07-ts-01-product-alignment-and-stop-bleeding.md)）与 `ts-02`（[测试树收敛](../testing/2026-12-07-ts-02-tests-vitest-convergence.md)）收口后，全仓只剩体量最大、约束最松的一层没有对齐 `vendor/dsh`：`checks/`（199）、`probes/`（22）、`tools/`（27）共 248 份 `.mjs` 维护脚本。

这一层的三处结构性缺口：

1. **临时例外 #2 兜着整个脚本树**：`language-discipline` 只能用「只减不增清单」冻结存量，任何新增非 TS 脚本与清单漂移都靠手工记账；`checkJs` 只覆盖其中 `checks/lib`、`verify`、`run-gates`、`smoke`、`probes`、`tools/channel` 的一部分，其余 73 份完全在类型检查盲区。
2. **静态分析面缺一大块**：`.oxlintrc.json` 的 `typeAware` + `sonarjs` 只覆盖 `packages/deep-research-pack/src` 与 `tests`；脚本面只有 correctness 极速档，`no-unsafe-*`、`no-base-to-string`、`no-floating-promises` 这类真缺陷一条都拦不住。
3. **550L 行数悬崖与脚本克隆债**：`script-file-size.test.ts` 用硬行数上限逼出精确顶格脚本，继续保留只会催生为凑行数的拆片；脚本层的重复代码则完全没有机械判据。

## Decision

把维护脚本层一次性收敛为**严格 TypeScript 且与 `tests` 面同档严**，并把静态面补齐到同档，然后核销全部过渡例外：

1. **248 份脚本一次性机械迁移**：`{checks,probes,tools}/**/*.mjs` 全量 `git mv` 为 `.ts`，并重写所有引用（`package.json`、`checks/test-path-redirects.json` 新增 248 条搬迁链（880 → 1,128）、5 份 CI workflow、`tools/hooks/pre-commit`、11 份 `.agents/skills`、`docs`、`tests`、活 `notes/`/`_backlog/`；共 504 文件 / 2,750 处路径）。只保留 13 项永久 Class A/B 例外（3 项 Class A：`doctor.mjs`、`lens-fanout.js`、`dev-tab-diag/client.js`；4 份 `.cjs`、5 份 `.sh`、无后缀钩子 `tools/hooks/pre-commit`）。
2. **运行时零启动税**：脚本全部写成 Node 24 可擦除语法，直接 `node <script>.ts` 执行（原生 type-stripping），`pre-commit` 关键路径不引 `tsx`，本地提交预算不被吃掉。
3. **编译面拉齐到最严**：`tsconfig.scripts.json` 与 `tsconfig.tests.{json,client.json}` 同档——`strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`，零 `allowJs`/`checkJs`，全量纳管 248 份。`tsc` 诊断 4,430 → 0（本面实际纳管 245 份；3 份 vendor-source 冒烟见下）。
4. **静态面补齐**：`.oxlintrc.json` 为脚本面新增 override，规则集与产品/测试面一致（`typeAware` + `sonarjs`），只把 `@stylistic/*` 格式规则对脚本面关掉（46k 行历史脚本不重排，格式债不在本卡射程），1,961 条诊断清零。
5. **核销过渡例外、退役行数悬崖**：删除 `checks/language-legacy-scripts.json`（复活即红）；退役 `script-file-size.test.ts`（换代防线 = 严格 TS + `@stylistic/max-len: 140` + `jscpd` + 域边界）。
6. **判据以「零」为准而非棘轮**：脚本面的门禁是 `tsc -p tsconfig.scripts.json` 零诊断 + 严格档 oxlint 零诊断（`tests/checks/repo/scripts-typecheck.test.ts` 把守），不留诊断基线。

## Alternatives considered

- **保留 550L 行数上限作为防膨胀主判据**：与本仓已被 `ts-01` 退役的 `client-file-size` 同病——固定行数逼出无内聚拆片。改用严格类型 + `max-len` + 克隆检测 + 域边界，让「拆」由职责驱动。
- **给脚本面留一份诊断基线棘轮（`scripts-type-baseline.json`）分批收敛**：迁移期确实建过并跑通过这份棘轮，但它把「脚本面可以带着 N 条类型缺陷活着」制度化。既然类型补写在同一波次内可达 0，就不留基线——棘轮是过渡工具，不是终点。
- **脚本面一并套 `@stylistic/*` 重排 46k 行**：纯格式 churn 会淹没 611 文件的语义 diff，且脚本面并非发布物。改为对脚本面关闭 `@stylistic/*` 并在 `code-discipline.md` R5 写明边界；产品面与测试面仍全量执行格式规则。
- **把 3 个 import vendor 源码的冒烟也塞进严格面**：`fetch-fallback.e2e` / `stream-fault.e2e` / `client-load-resilience.support` 相对导入 `vendor/dsh` 源码，其 `declare module` 增强只在 vendor `paths` 下成立，脱离后 `ctx.web` 等服务一律是 error type，type-aware 规则只会吐伪诊断。改为对这三件在严格档 `ignorePatterns` 里排除（极速档与真跑证据仍在），并在合同里写明理由。

## Consequences

- **所得**：全仓三层（产品包 / 测试树 / 维护脚本）现在同处一套语言宪法——严格 TS、同档 lint、零新增非 TS 脚本、零过渡例外；Tier A 正式闭环，`language-discipline` 的判据从「清单对账」退化为「只认 13 项永久例外」（3 项 Class A + 4 份 `.cjs` + 5 份 `.sh` + 无后缀 `tools/hooks/pre-commit`；守卫按扩展名 ∪ shebang 收集）。脚本面还因此抓到两个真缺陷（见 Verification）。
- **代价与约束**：脚本面新增文件必须同时满足严格 `tsc` 与严格档 oxlint，`pre-commit` 的 `--only` 路由与 `change-scope-route` 都已按 `.ts` 后缀更新；`oxlint --fix` 对本仓脚本面不安全（会自动删掉 `= undefined` 形参默认值等有语义的写法），格式类修复只能人判。
- **后续档位**：Tier B 只剩一件与语言无关的事——逐文件覆盖率审计（`pnpm test:coverage:src` 诊断雷达，不设盲目百分比红线）；交付时的逐文件缺口快照见 Verification。脚本层 `jscpd` 已随本卡扩到 `{checks,probes,tools}` 并 0 克隆，不再是后续项。

## Verification

`b49f067d..ccc7e3f3`（分支 `feat/upgrade-dsh-0.2.2`）实跑：

- **迁移面**：`{checks,probes,tools}` 下 248 份 `.ts`、0 份 `.mjs`；`git ls-files` 之外的非 TS 残留恰为 `language-discipline.PERMANENT_EXCEPTIONS` 的 13 项（Class A 3 + Class B 10），两侧一致。
- **编译面**：`tsc -p tsconfig.scripts.json` **0 诊断**（起点 4,430）；`pnpm typecheck` 全绿（pack 双半 + scripts + tests 双面）。
- **静态面**：`pnpm lint` 与 `pnpm lint:type-aware` 均 0 warning / 0 error；`oxlint -c .oxlintrc.json checks probes tools` **0**（起点 1,961）。
- **L0**：`pnpm verify` **64/64** 全绿；`pnpm docs:check` up to date；`pnpm dup` 0 克隆。
- **回归**：`pnpm test` 270 文件 / 2,297 用例 + `test:checks` 78 文件 / 363 用例 + `test:vendor` 6 文件 / 16 用例，**0 失败 0 跳过**；收尾提交 `5967accd` 新增去重测试后为 `test:checks` 79 / 371、合计 2,684。
- **真跑冒烟**：`pack.e2e`（92 tarball 条目 + publint + 8 份 `NodeNext`）、`doctor.e2e`、`DSH_SMOKE_REAL=1 preset.e2e`（5 角色 + 2 worker）、`client-load.entry --seed`（77 条断言 ALL PASS）、定向 `gates.e2e`（注入案例真红 + 对照真绿）。
- **本波抓到的两个真缺陷**（都不是类型问题，是旧写法在严格面下暴露的行为缺陷）：① `checks/lib/harness/browser-tripwire.ts` 直接读 Playwright `ConsoleMessage` 成员，丢了 `this` 绑定 → 真浏览器冒烟抛 `Cannot read properties of undefined (reading '_event')`；改为 `Reflect.get` + `Reflect.apply` 读取后 `client-load.entry` 从 1 FAIL 转为 77 PASS。② `checks/smoke/client-load-audit.support.ts` 对 SVG 元素读 `className.split` → 崩溃；改为 `getAttribute('class')`。
- `git -C vendor/dsh status --short` 为空（子模块零改动）。

- **Tier B 覆盖率审计快照**（2026-12-08，`pnpm test:coverage:src` = `vitest run --project spec --coverage`，`@vitest/coverage-v8`）：
  - 面与总量：`packages/deep-research-pack/src/**` **201/201** 文件被导入（0 unimported）；聚合 lines **90.72%** / branches **80.57%** / funcs **86.89%**；per-file 均值 line 91.55% / branch 82.4% / funcs 91.97%；branch<50% 共 **9** 件。
  - 零覆盖 4 件（不在 spec 车道，由真进程冒烟覆盖）：`src/doctor/cli.ts`、`src/doctor/team-layer.ts`（`doctor.e2e`）、`src/fetch-fallback/config.ts`、`src/fetch-fallback/index.ts`（`fetch-fallback.e2e`）。
  - 未覆盖语句 **1,663** 条，分布在 **138/201** 文件。Top-10（文件 / 未覆盖语句数 / 行区间前段）：`src/doctor/cli.ts` 103（23-25, 29-35, 37, 39-44, …）· `src/client/apply.ts` 56（142, 144, 149, 153-154, …）· `src/client/method-library/useDraftState.ts` 55（145, 159, 227-235, …）· `src/client/method-library/useOperationQueue.ts` 51 · `src/method-library-tool.ts` 47 · `src/guards/policy.ts` 45 · `src/client/sidebar/ResearchSidebarShell.tsx` 37 · `src/client/method-library/MethodLibraryView.tsx` 35 · `src/session-log-fallback.ts` 34 · `src/client/method-library/useRunSourcePicker.ts` 34。
  - 结论：按设计**不设百分比红线**；完整逐文件未覆盖行表可由同一命令从 `runtime/smoke-workspace/vitest-coverage/coverage-final.json` 重放。是否升 Tier B（100% 或逐文件门槛）留人拍板，触发登记在 [`_backlog/triggers.md`](../../../_backlog/triggers.md)。
- **归档卡提交号说明**：卡中 `254d2cea`（重命名 WIP）与 `c4617fb5`（类型化）是 rebase 前提交，已不在主干历史中；其内容等价于最终 `0618b76f`（`git diff --stat c4617fb5 0618b76f` 仅剩归档卡与 1 份 snapshot 差异）。追溯以 `b49f067d..5967accd` 为准。

## Related

- 前置卡 Note：[ts-01 产品面对齐](../process/2026-12-07-ts-01-product-alignment-and-stop-bleeding.md) · [ts-02 测试树收敛](../testing/2026-12-07-ts-02-tests-vitest-convergence.md)
- 现行语言宪法：[docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md) · [docs/reference/discipline-matrix.md](../../../docs/reference/discipline-matrix.md) · [docs/testing.md](../../../docs/testing.md)
- 最终回落正本：ts-03 归档卡（`_backlog/_archived/settled_issues/2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md`）
- 调研题（已结归档）：typescript-alignment-with-vendor-dsh（`_backlog/_archived/research/typescript-alignment-with-vendor-dsh/README.md`）
