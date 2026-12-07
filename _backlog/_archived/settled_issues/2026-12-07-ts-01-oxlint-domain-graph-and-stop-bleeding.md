---
status: 已结
opened: 2026-12-07
---

# 推敲：[1/3 · Phase 0+1] 产品面 100% 对齐 vendor/dsh：Oxlint 类型感知全家桶、Client 三层域拓扑废 500L 悬崖、doctor TS 化与零新增 .mjs 停血线

> 立卡：2026-12-07 ｜ 状态：已结（2026-12-07） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [2026-12-07-ts-01-product-alignment-and-stop-bleeding.md](../../../notes/implemented/process/2026-12-07-ts-01-product-alignment-and-stop-bleeding.md)
> 审查：机械门禁、双速 Oxlint/JSCPD、`test`/`test:vendor`、`pack.e2e`/`doctor.e2e`/`release.entry`/`preset.e2e`/`client-load.entry` 与独立只读对抗审计及二次加固均已完成并全部通过。

## 问题与期望结果

### 总图定位与前置依赖（3 卡有序推进 · 第 1/3 张 · 独立可交付）

本卡源自已定性调研 [typescript-alignment-with-vendor-dsh](../../research/typescript-alignment-with-vendor-dsh/README.md)（[主报告](../../research/typescript-alignment-with-vendor-dsh/2026-12-07-deep-research-language-and-gap-audit.md) · [重构蓝图](../../research/typescript-alignment-with-vendor-dsh/2026-12-07-client-topology-and-refactor-blueprint.md) · [原始取证附卷](../../research/typescript-alignment-with-vendor-dsh/2026-12-07-oxlint-jscpd-and-coupling-inventory.md)），是本仓对照 `vendor/dsh`（`dsh-v0.2.2-rc.5` @ `9c2670d3bce5275e0d1610272958121af87787bb`）工程宪法的**首发地基与产品面全对齐卡**（预计 **2.5–4 人日**），且本身即可独立闭环：

1. **本卡（1/3 · Phase 0+1）**：[2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding](2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding.md) —— 补齐 Oxlint 类型感知/sonarjs/@stylistic 全家桶与 `pre-commit`/CI 双速分层、清零 `pack/src` 1,232 告警与 15 克隆、将 `src/client/` 113 模块重构为三层单向域拓扑并废除 500L 悬崖、收口 `doctor` TS 化与最后 2 组入口债、补齐 `NodeNext` 编译/`export-jsdoc` 门禁、落地常驻语言纪律与全仓「零新增 `.mjs`」停血线。
2. **下游第 2 张（2/3 · Phase 2）**：[2026-12-07-ts-02-tests-vitest-convergence](../../issues/2026-12-07-ts-02-tests-vitest-convergence.md) —— 全仓 `354` 份 `node:test` 测试迁至 Vitest 4 + 严格 `.ts`/`.tsx`、拔除人工 CSS hook 与清零 `2,116` 条历史 `checkJs` 债。
3. **下游第 3 张（3/3 · Phase 3）**：[2026-12-07-ts-03-scripts-tsx-convergence-and-closure](../../issues/2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md) —— `checks/`/`tools/`/`probes/` 共 `245` 份维护脚本迁入严格 `.ts` + `tsx`、废除 550L 悬崖、核销临时例外并闭环 Tier A。

### 核心问题（4 类实盘缺口）

1. **Oxlint 停留在 `correctness` 基础档，类型感知、`sonarjs` 与 `@stylistic` 全部缺席**：当前 [.oxlintrc.json](../../../.oxlintrc.json) 未启用 `typeAware: true`，用 `vendor/dsh` 完整配置实测干跑 `packages/deep-research-pack/src`（仅耗时 2.85s）即抓出 `1,232` 条诊断，含 `2` 处 `no-deprecated`（`snapshotEvents`）、`8` 处 `no-base-to-string`（对象字符串化风险）、`1` 处 `no-misused-spread`、`15` 处 `unbound-method`、`2` 处 `sonarjs` 真问题、`80` 处 `no-unsafe-*`、`103` 条 `max-len` 与 `748` 条样式差异。
2. **`500L` 行数悬崖病理 + `src/client/` 扁平堆砌导致 `72` 处域分层违例与 `15` 处代码克隆**：原 `tests/checks/repo/client-file-size.test.mjs`（现已被 [client-domain-graph.test.mjs](../../../tests/checks/repo/client-domain-graph.test.mjs) 替代）的 `500L` 红线已逼出 `15` 个 `460–499L` 贴线文件及 `zh-v55.ts`/`en-v55.ts` 字典拆半；同时 `src/client/` 有 `53` 文件平铺顶层，按 `vendor/dsh/scripts/verify-client-domain-graph.ts` 实测共有 `64` 处顶层非装配导入子目录与 `8` 处跨兄弟域直接引用，且 `pack/src` 存在 `15` 处 `jscpd` 克隆（133L, 0.35%）。
3. **包内 `scripts/` 仍留 `8 .mjs`（920L）且最后 2 组入口多余导出未清零**：`doctor.mjs` 与 `scripts/lib/*.mjs` 仍为 `.mjs`，其中 `scripts/lib/version-range.mjs` 被裸 `node` 门禁 `b-pack.mjs` 与 `clean-room-policy.mjs` 直接导入；`src/content/index.ts` 与 `src/startup/index.ts` 仍留在 [semantic-guardrails.test.mjs](../../../tests/checks/repo/semantic-guardrails.test.mjs) 的 `LEGACY_PLUGIN_ENTRY_EXPORTS` 白名单内。
4. **缺全仓常驻语言宪法、`NodeNext` 消费编译与 `export-jsdoc` 门禁，尚无「零新增 `.mjs`」停血机制**：无法阻止新代码继续新增 `.mjs` 脚本/测试，也未把 `tests/**/*.ts` 的 `13` 处 `as unknown` 纳入棘轮。

### 期望结果

在**绝对不改动 `vendor/dsh/`、不更改产品包运行时对外 UI/UX 与 `bin` 路径语义、不重开 Vitest（留给卡 2）**的前提下，一次性让整个产品包与根静态纪律 100% 对齐 `vendor/dsh` 工程宪法：

1. 上线全量 `oxlint` + `oxlint-tsgolint`（`typeAware: true`）+ `eslint-plugin-sonarjs` + `@stylistic/eslint-plugin` + `.oxlintrc.staged.json` + `.jscpd.json`，接通 `pre-commit` 与 CI `keyless`/`typecheck` 双速分层，并将 `pack/src` `1,232` 条告警与 `15` 处克隆全部清零；
2. 将 `src/client/` 113 个模块重构为 `contract/`（+ 纯静态 `locales/`）← 9 `<domain>/` ← `apply.ts/index.ts` 三层单向域拓扑，先上线 `client-domain-graph` 0 债务门禁，**再正式废除 `500L` 行数悬崖**（解放 `15` 个贴线文件）；
3. 清零 `content/index.ts` 与 `startup/index.ts` 仅剩 2 组入口多余导出；将 `version-range.ts` 迁入 `src/lib/shared/`（可擦除供裸 `node` 直引）、`doctor` 迁入 `src/doctor/` 编译进 `lib/doctor.js` 并让 `scripts/doctor.mjs` 收敛为 2–5 行转发薄壳；在 `pack.e2e.mjs` 补齐真实外部 `NodeNext` `tsc` 消费编译校验并上线 `export-jsdoc`；
4. 沉淀 `docs/contracts/code-discipline.md`（新合同路径）常驻文档并接入入口链，上线 `language-discipline`（全仓零新增 `.mjs` 停血守卫）与 `no-unknown-casts` 测试树棘轮。

## 当前情况

- `packages/deep-research-pack/src/`：`138 .ts` + `50 .tsx` + `21 .css`（`0` `.mjs`），已有双编译面 `tsconfig.{host,client}.json`、`tsdown` + `lightningcss`、`lib/` 不入 Git；
- `packages/deep-research-pack/scripts/`：`8 .mjs`（920L）；`content/waves/lens-fanout.js`：`1 .js`（165L）；
- `checks/type-escape-baseline.json` 锁定非缝层 `64` 处类型逃逸 + `dsh-seam.ts` `6/7` 封顶；`tests/**/*.ts` 存量 `13` 处 `as unknown`（`dsh-{host,client}-bench-helpers.ts`）。

## 未决问题

无；以下 4 项关键边界均已在调研期拍板并在蓝图登记：
- `src/client/locales/` 对外域 `0 import` 且绑定 `package.json#files` 中 `lib/types/client/locales*.d.ts`，纳入 `CONTRACT_DIRS = new Set(['contract', 'locales'])`（不盲搬文件，同时禁 `locales/` 导入任何业务域）；
- `oxlint` `typeAware: true` 依赖已构建的 `@deepseek-ai/*/lib/types/`，故 `.oxlintrc.staged.json`（`typeAware: false`）走 `pre-commit` 与 CI `keyless` job，完整 `.oxlintrc.json`（`typeAware: true`）走 CI `typecheck` job；
- `.oxlintrc.json` 的 `ignorePatterns` 精确写 `packages/deep-research-pack/lib/**`，严禁写 `**/lib/**`；
- 本卡**刻意不动** `tests/` 的 `node:test` 运行器与 `245` 份仓内维护 `.mjs`（分别归卡 2、卡 3），但通过 `language-discipline` 当天锁死零新增 `.mjs`。

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 受影响合同：[docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md) · [docs/testing.md](../../../docs/testing.md) · [docs/policy.md](../../../docs/policy.md) · [docs/reference/discipline-matrix.md](../../../docs/reference/discipline-matrix.md)。
  - 核对 `notes/rejected/`（`2026-10-23-gate-registry.md`、`2026-09-24-floor-gates.md`）：新门禁落入 `tests/checks/repo/` 车道与 `checks/verify/` 既有域结构，不造全量 gate registry，不设内容数值 floor；`docs/testing.md` §2.6 冻结新增纯文档 L0 门禁，本卡新增的是编译器/源码结构守卫，归位 `tests/checks/repo/` + `pack.e2e.mjs` 完全契合。
  - 核对活跃 `notes/implemented/testing/`（[v2 Note](../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md)、[五件套 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md)、[六件套 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-round2.md)）：本卡保持 `node:test` + `tsx`，与上述 3 篇 Note 零冲突。

## 下一步（详细重构步骤与细则）

严格按以下 **7 个顺序阶段**实施重构，每步自检全绿后再进下一步；严禁把自动化格式修改与逻辑重构混进同一个 Commit：

### 步骤 1 · 补齐根工具链 `devDependencies` 与 npm scripts（零产品运行时依赖）

1. 在根 [package.json](../../../package.json) `devDependencies` 补齐对齐 `vendor/dsh/package.json` 兼容版本的 4 个包：
   - `oxlint-tsgolint`
   - `eslint-plugin-sonarjs`
   - `@stylistic/eslint-plugin`
   - `jscpd`
   （注意：`packages/deep-research-pack/package.json` **严禁**新增任何 `dependencies` 或开发期 `devDependencies` 污染。）
2. 在根 `package.json` `scripts` 增加：`lint:staged`（调用 `.oxlintrc.staged.json`）、`lint:type-aware`（或让 `lint` 明确区分快速档与 `typeAware: true` 全量档，确保 `pre-commit` 与 CI `keyless` 清晰调用无项目快速档，CI `typecheck` 与本地收尾跑完整 `typeAware: true` 档）、`dup`（调用 `jscpd`）。同步更新 [docs/reference/commands.md](../../../docs/reference/commands.md)（`docs-reference-fresh` 门禁强制双向对齐）。
3. **验证**：`pnpm install` 正常收敛，`node checks/verify/verify.mjs --only=vendor-links,docs-reference-fresh` 全绿。

### 步骤 2 · 上线双速 `.oxlintrc*.json`、`.jscpd.json` 与 `pre-commit`/CI 接线

1. 重写根 [.oxlintrc.json](../../../.oxlintrc.json)，**精确镜像 `vendor/dsh/.oxlintrc.json`**：
   - `categories.correctness: "off"`，显式开启 `overrides` 内的全部 `no-*`、`typescript/*`（`options.typeAware: true`、`reportUnusedDisableDirectives: "error"` 沿用本仓严格标准）、8 条 `eslint-plugin-sonarjs`、10 条 `@stylistic/eslint-plugin`（含 **`@stylistic/max-len: 140`** 忽略 URL/字符串/模板字面量，禁用单行压行）、`react-hooks/rules-of-hooks` + `exhaustive-deps`；
   - `ignorePatterns` **必须精确写 `packages/deep-research-pack/lib/**`**（**严禁写 `**/lib/**`**，否则会静默跳过 `src/lib/` 与 `checks/lib/`），同时暂保留 `**/*.mjs`、`checks/**`、`tools/**` 等未迁移 JS/MJS（或保持基础 JS correctness override 覆 `checks/tools/tests` 至卡 2/卡 3 收口）；
   - 保留本仓既有的 `no-restricted-properties` 禁止 `src/client/**/*.{ts,tsx}` 调用 `crypto.randomUUID()`，并针对 `tests/**/*.{ts,tsx}` 套用 `vendor/dsh` 5 条测试放宽（`no-non-null-assertion`、`no-unnecessary-condition`、`only-throw-error`、`require-await`、`restrict-template-expressions`）。
2. 新建根 `.oxlintrc.staged.json`：`extends: ["./.oxlintrc.json"]`，`options.typeAware: false`，供 `pre-commit` 与 CI `keyless` job 秒级检查（不依赖 `vendor-build`）。
3. 新建根 `.jscpd.json`：`minTokens: 60`、`minLines: 6`、`mode: "mild"`、`format: ["typescript", "tsx"]`、`pattern: "packages/deep-research-pack/src/**/*.{ts,tsx}"`、`ignore: ["**/tests/**", "packages/deep-research-pack/lib/**"]`（精确隔离 YAML/JSON 生成物）。
4. 更新 [tools/hooks/pre-commit](../../../tools/hooks/pre-commit)（接入 `.oxlintrc.staged.json` 对 staged `.ts`/`.tsx` 执行检查，守住 `< 15s` 总预算）与 [.github/workflows/ci.yml](../../../.github/workflows/ci.yml)（`keyless` job 跑 `lint:staged`；`typecheck` job 在 `pnpm typecheck` 之后跑完整 `typeAware: true` lint 与 `pnpm dup`）。

### 步骤 3 · 分双 Commit 清零 `pack/src` `1,232` 告警与 `15` 处克隆

按 [原始取证附卷](../../research/typescript-alignment-with-vendor-dsh/2026-12-07-oxlint-jscpd-and-coupling-inventory.md) §1 与 §2 精确逐条销账：
1. **Commit A（纯样式自动修复 + blame 忽略登记）**：运行 `oxlint --fix` 一次性消除 **`748` 条**可自动修复 `@stylistic` 诊断（`arrow-parens` 425、`indent` 309、`member-delimiter-style` 10、`quotes` 4），单独提交为 `style:` Commit，并将该 Commit SHA 登记进仓库根 `.git-blame-ignore-revs`（如尚未建则创建）。
2. **Commit B（高危类型感知、sonarjs、`max-len` 与克隆清零）**：
   - 清理 **`2` 处 `sonarjs`**（`CitationHoverLayer.tsx:177`、`method-of-question.ts:69`）；
   - 替换 **`2` 处 `no-deprecated`**（`src/index.ts:429,474` `snapshotEvents`）；
   - 显式收敛 **`8` 处 `no-base-to-string`**（`research-defaults.ts` 6 处、`coach-sessions.ts:161`、`lead-prompt.ts:23`）；
   - 修复 **`1` 处 `no-misused-spread`**（`session-title-fallback.ts:202`）、**`15` 处 `unbound-method`**、**`3` 处 `use-unknown-in-catch-callback-variable`**、**`2` 处 `only-throw-error`**、**`3` 处 `require-await`**、**`3` 处 `no-unnecessary-type-parameters`**；
   - 消除 **`80` 处 `no-unsafe-*`** 与 **`144` 处 `no-unnecessary-condition`**（清理死分支前注意对照 `pnpm test` 确保契约不变，真不可空时收窄类型）；
   - 人工折行/提常量清零 **`103` 处 `@stylistic/max-len`**（140 列）；
   - 合并抽象消除 **`15` 处 `jscpd` 克隆**（如 `claims-verdicts.ts:69-90` ↔ `protocol-fold.ts:54-75` 的 22 行重复、`LensesView.tsx` ↔ `RunsView.tsx`、`SidebarRowMenu.tsx`、`final-target.ts`、`activity-fold.ts` ↔ `member-activity.ts` 等）。
3. **自证**：`pnpm lint`（`typeAware: true`）、`pnpm dup`、`pnpm typecheck`、`pnpm test` 全部 0 错 0 警告。

### 步骤 4 · 分双 Commit 重构 `src/client/` 三层域拓扑 + 6 处同步改账

严格照 [重构蓝图](../../research/typescript-alignment-with-vendor-dsh/2026-12-07-client-topology-and-refactor-blueprint.md) §3 与 §4 执行：
1. **Commit C（纯目录归位与相对 import 修正，保留 git rename 历史）**：
   - 建立 `src/client/contract/`，迁入蓝图 §3.3 所列 23 个共享基础设施文件（`keys.ts`、`dsh-seam.ts`、`cross-panel-state.ts`、`styles.ts`、`BrandMark.tsx`、`rightbar-nav.ts`、`startup.ts` 等）；
   - 建立 `src/client/research-evidence/`、`src/client/sidebar/`、`src/client/start-and-chrome/`，并将原散落顶层的全部业务组件与 wiring 迁入各自所属 `<domain>/`（含 `MethodLibraryView.tsx` → `method-library/`、`ResearchFinalTab.tsx` → `research-final/`、`ResearchGraphTab.tsx` → `research-graph/`、`ResearchStatusTab.tsx` → `research-status/`、`ResearchHubPanel.tsx` → `research-hub/` 等）；
   - 保留 `locales/` 与 `locales.ts` 原位（Layer 0 静态字典）。
2. **Commit D（切断 4 处跨兄弟域耦合 + 拆分 `apply.ts` + 6 项同步改账）**：
   - 将 `prefill.ts` 迁入 `contract/prefill.ts`；从 `defaults/{labels,store}.ts` 抽出 `contract/defaults-contract.ts` 供 `research-status/` 只读消费；将原 `research-status/types.ts` 迁入 `contract/status-types.ts`；
   - 抽出 `src/client/apply.ts` 承接原 `index.ts` 中约 470L 的全部 `scoped.effect` 装配，向 `ResearchStatusTab` 注入 `renderGraphTab` 槽、向 `ResearchHubPanel` 注入 `renderMethodLibrary` 与 `renderDefaultsPanel` 槽；`src/client/index.ts` 瘦身为 `<30L` 极简入口；
   - **逐项完成蓝图 §4 的 6 处硬同步改账**：更新 `semantic-guardrails.test.mjs`（Rule 10/17 路径白名单）、`checks/type-escape-baseline.json`（更新键名且逃逸数只降不升）、`cjk-source.test.mjs`（`ALLOWED`）、`client-surface.test.mjs`（`CLIENT_SMOKE_ONLY`）、`b-pack.mjs:232,301`（`client-keys` 读 `contract/keys.ts`、`client-effect-wrap` 扫 `apply.ts`）、`docs-reference.mjs:80`、`client-effect-return.test.mjs`、`tests/cockpit/**/*.spec.mjs` 相对 import，并执行 `pnpm docs:gen`、`node tools/record/record-asset-ledger.mjs`、`node tools/record/record-type-closure.mjs`，更新 `docs/contracts/client-ui.md` §1/§2 描述。

### 步骤 5 · 先立后废反膨胀门禁：`client-domain-graph` 替代 `500L` 硬红线

1. 在 `tests/checks/repo/` 新建 `client-domain-graph.test.mjs`（同步封装纯函数核至 `checks/lib/repo/client-domain-graph.mjs` 并在 `checks/README.md` 登记）：
   - 对齐 `vendor/dsh/scripts/verify-client-domain-graph.ts` 算法：`CONTRACT_DIRS = new Set(['contract', 'locales'])`，`ASSEMBLY_FILES = new Set(['apply.ts', 'index.ts', 'index.tsx'])`，检查 `packages/deep-research-pack/src/client/` 全部 `.ts`/`.tsx` 的相对 import；
   - 要求 **0 违例**（不仅禁止兄弟域互调，也禁止 `locales/` 或 `contract/` 反向导入业务域、禁止顶层非装配文件导入业务域）；
   - 自带虚拟源负控用例（注入兄弟域互调 → 红；注入 `locales/` 调域 → 红；注入顶层非装配文件调域 → 红；`apply.ts` 调各域 → 绿）。
2. **先立后废**：在确认步骤 3（`max-len: 140` + `jscpd` 0 克隆 + Oxlint 全绿）与步骤 4 + `client-domain-graph.test.mjs` **全部实跑全绿**后，正式删除 `tests/checks/repo/client-file-size.test.mjs`（并在 `checks/test-path-redirects.json` / `asset-ledger` / `docs/testing.md` / `packages/deep-research-pack/src/client/README.md` 如存在处移除 `500L` 硬红线规则）；同时可将 `locales/zh-v55.ts`/`en-v55.ts` 等因 500L 逼出的碎片按需合并或保留清晰结构。

### 步骤 6 · 包内 `doctor`/入口导出收尾与 `NodeNext` / `export-jsdoc` 门禁补全

1. **入口导出 0 债务归零**：将 `src/content/index.ts` 的 `shouldInjectManual`/`manualTextForPreset` 下沉至 `src/content/manual-filter.ts`，将 `src/startup/index.ts` 的 `runStartup` 下沉至 `src/startup/boot.ts`（同步更新相关测试 import），清空 `semantic-guardrails.test.mjs` 中 `LEGACY_PLUGIN_ENTRY_EXPORTS` 白名单，实现全包 8 入口 **0 多余值导出**。
2. **包内 `scripts/`（8 份 `.mjs`）收口**：
   - 将 `packages/deep-research-pack/scripts/lib/version-range.mjs` 迁为可擦除语法的 `packages/deep-research-pack/src/lib/shared/version-range.ts`（遵守 `src/lib/faces.json`）；同步更新 `checks/verify/gates/b-pack.mjs:9`、`checks/lib/harness/clean-room-policy.mjs`、`tests/pack/scripts/version-range.spec.mjs`；验证裸 `node checks/verify/verify.mjs` 直接导入 `.ts` 绿灯通行；
   - 将 `doctor.mjs` 与其余 6 份 `scripts/lib/*.mjs`（`credentials-status`、`doctor-core`、`dsh-home`、`install-anchor`、`profile-read`、`team-layer`）迁入 `packages/deep-research-pack/src/doctor/`，纳入 `tsconfig.host.json`（零报错编译），并在 `tsdown.config.ts` 新增 `{ doctor: 'lib/types/doctor/cli.js' }` 输出 `<pack>/lib/doctor.js`；
   - 将 `packages/deep-research-pack/scripts/doctor.mjs` 缩为 **2–5 行 ESM 转发薄壳**（`#!/usr/bin/env node` + `import '../lib/doctor.js'`），同步更新 `tests/pack/scripts/*.spec.mjs` 指向 `src/doctor/*`，并保证纯裸 `node` 执行 `pack.e2e.mjs`、`doctor.e2e.mjs`、`release.entry.mjs`（禁用 `tsx`）全绿。
3. **补齐消费端 `.d.ts` 编译实检与 `export-jsdoc` 门禁**：
   - 在 `checks/smoke/pack.e2e.mjs` 末尾新增「外部 `NodeNext` 临时项目调用 `tsc --noEmit --skipLibCheck false` 消费全部 `exports.*.types`」真实断言（镜像 `vendor/dsh/scripts/verify-node-next-types.ts`）；
   - 新建 `tests/checks/repo/export-jsdoc.test.mjs`（纯核在 `checks/lib/repo/export-jsdoc.mjs`），按 `vendor/dsh/scripts/verify-export-jsdoc.ts` `restrictedPackages` 语义校验所有 `package.json#exports` 可达非协议公开导出必须具备完整 JSDoc（含虚拟程序负控红证）。

### 步骤 7 · 常驻语言纪律建制与当天「零新增 `.mjs`」停血守卫

1. **沉淀常驻纪律合同**：新建 `docs/contracts/code-discipline.md`（写清 R1–R8 全仓语言宪法、Class A/B/C 例外判准、本仓 4 永久 + 2 过渡闭集例外台账、无 `max-lines` 的五件套反膨胀机制、Tier A vs Tier B 分层），同步在 [docs/README.md](../../../docs/README.md)、[AGENTS.md](../../../AGENTS.md)（严守 `checks/doc-budgets.json` 字节上限）、[docs/reference/discipline-matrix.md](../../../docs/reference/discipline-matrix.md) 与 [docs/reference/alignment-ledger.json](../../../docs/reference/alignment-ledger.json) 接通指针。
2. **上线停血守卫（`tests/checks/repo/language-discipline.test.mjs` + `checks/lib/repo/language-discipline.mjs`）**：
   - 锁定永久闭集例外（`scripts/doctor.mjs` <= 10 行、`content/waves/lens-fanout.js`、`tools/channel/dev-tab-diag/client.js`、`*.sh`、`pre-commit`、4 份 `.cjs`）以及两份过渡只减不增清单（`checks/language-legacy-tests.json` 锁定存量 `.mjs` 测试、`checks/language-legacy-scripts.json` 锁定存量 `.mjs` 维护脚本）；
   - **任何位置新增不在白名单内的 `.mjs` / `.js` / `.cjs` / `.sh` 立即判红**；
   - **防清单说谎**：已迁出为 `.ts` 却仍留在过渡清单里的文件同样判红（强制同 diff 销账）。
3. **测试树 `as unknown` 词法指纹棘轮**：上线 `tests/checks/repo/no-unknown-casts.test.mjs`（镜像 `vendor/dsh/scripts/verify-no-unknown-casts.ts`），冻结 `tests/**/*.ts` 现存 `13` 处 `as unknown`，禁止任何新增（`src/` 侧已有 `semantic-guardrails` Rule 7 把守 0 新增）。
4. **全量红→绿反证与收尾验证**：为 3 项新增测试守卫（`client-domain-graph`、`export-jsdoc`、`language-discipline` + `no-unknown-casts`）跑通先红后绿负控；运行全量地板命令并核验 `git -C vendor/dsh status --short` 为空。

## 方案与取舍

- 全部新增静态依赖仅进根 `package.json#devDependencies`，严守产品包零第三方运行时依赖；
- `oxlint` 按 CI 双 job 现实做快速无类型 staged 档与完整 `typeAware: true` 档分离，既不拖慢 `pre-commit`（`< 15s`）也不破坏 `keyless` CI job；
- 先立 `client-domain-graph` + `max-len: 140` + `jscpd` 后废 `500L` 红线，绝不制造守卫空窗期；
- 全程保留既有 `node:test` + `tsx` 与 `245` 脚本清单由卡 2 / 卡 3 分期收敛，避免单卡改爆 800+ 文件失去审查可控性。

## 判据形状

- **权威事实**：`.oxlintrc.json` / `.oxlintrc.staged.json` / `.jscpd.json` / `checks/language-legacy-{tests,scripts}.json` / `checks/no-unknown-casts-baseline.json`（均 git-tracked）。
- **读取方**：`pnpm lint` / `pnpm lint:staged` / `pnpm dup`、`tests/checks/repo/{client-domain-graph,language-discipline,export-jsdoc,no-unknown-casts}.test.mjs`、`checks/smoke/pack.e2e.mjs`。
- **坏输入**：
  - `pack/src` 出现任何 140+ 行宽、重复克隆、`no-deprecated`/`no-base-to-string`/`unbound-method`/`sonarjs` → Oxlint/JSCPD 报红退出非 0；
  - `src/client/` 出现兄弟域互调、顶层非装配导入子域或 `locales/` 反导业务域 → `client-domain-graph` 报红；
  - 仓内出现任何未登记的新 `.mjs`/`.js` 或清单中残留已删 `.mjs` → `language-discipline` 报红；
  - `tests/**/*.ts` 新增 `as unknown` 或公开导出缺失 JSDoc 或外部 `NodeNext` `tsc` 解析失败 → 对应守卫/冒烟报红。
- **旧形态与退场**：`tests/checks/repo/client-file-size.test.mjs` 在步骤 5 正式删除并记入 `checks/test-path-redirects.json`；`LEGACY_PLUGIN_ENTRY_EXPORTS` 在步骤 6 清空。
- **反证**：在 4 项新守卫测试内置入虚拟 AST/临时目录负控样本（先红后绿自证）。

## 验收标准

- [x] **AC1（Oxlint 全家桶 & JSCPD 全绿）**：根 `package.json` 补齐 4 个 `devDeps`（`packages/deep-research-pack/package.json` 零改动），`.oxlintrc.json`（`typeAware: true` + `sonarjs` + `@stylistic/max-len: 140` + 精确 `packages/deep-research-pack/lib/**` 忽略）、`.oxlintrc.staged.json` 与 `.jscpd.json` 接入 `pre-commit` 与 CI 双 job；`pack/src` 1,232 条诊断与 15 处克隆全部清零，`style:` 自动格式化单独落 commit（`97fef749`）并入 `.git-blame-ignore-revs`。
- [x] **AC2（`src/client/` 三层域拓扑 & 废 `500L` 悬崖）**：`src/client/` 113 文件完成 `contract/`（+ `locales/`）← 9 `<domain>/` ← `apply.ts/index.ts` 重构，4 处跨兄弟域耦合全部切断，`client-domain-graph` 0 债务全绿（带负控红证与抗绕回/symlink 加固），`client-file-size.test.mjs` 500L 红线正式退役，6 处同步改账全部绿灯（`d66dea93`、`1b977efd`、`53c25bf9`）。
- [x] **AC3（包内入口导出与 `doctor` TS 化）**：`content/index.ts` 与 `startup/index.ts` 多余导出归零；`version-range.ts` 迁 `src/lib/shared/` 且裸 `node` 门禁通行；`doctor` 迁 `src/doctor/` 编译进 `lib/doctor.js`、`scripts/doctor.mjs` 缩为 4 行转发壳，`pack.e2e` / `doctor.e2e` / `release.entry` 纯裸 `node` 全绿（`9c196e70`）。
- [x] **AC4（外部 `NodeNext` 消费与 `export-jsdoc`）**：`pack.e2e.mjs` 通过真实外部严格 `NodeNext` `tsc --skipLibCheck false` 消费全部 8 个 `exports.*.types`（exit 0）；`export-jsdoc.test.mjs` 按 `restrictedPackages` 语义通过且有 `export * as` / `export { default }` 负控红证（`9c196e70`、`53c25bf9`）。
- [x] **AC5（语言宪法与「零新增 `.mjs`」停血守卫）**：`docs/contracts/code-discipline.md` 接入入口链（含 `entry-chain` 门禁）且 `doc-budgets` 合标；`language-discipline.test.mjs` 锁死永久闭集与 2 份过渡白名单（新增 `.mjs` 或过期条目均必红）；`no-unknown-casts.test.mjs` 冻结 `tests/**/*.ts` 13 处 `as unknown`（`c9cdf389`、`53c25bf9`）。
- [x] **AC6（全量回归地板与 `vendor/dsh` 零改动）**：执行全套校验与实机冒烟均全部通过，`git -C vendor/dsh status --short` 为空。

## 交付实录与提交链

- **提交链（分支 `feat/upgrade-dsh-0.2.2`，基于 `b6314689` / `84681c7b`）**：
  - `5f3363a9`：`build(tooling): add vendor-aligned oxlint-tsgolint, stylistic, sonarjs, and jscpd`
  - `97fef749`：`style(pack): apply vendor/dsh stylistic formatting via oxlint --fix`（已记 `.git-blame-ignore-revs`）
  - `6d9205aa`：`chore(ts-01): wire dual-speed oxlint + jscpd and clear all type-aware diagnostics`
  - `d66dea93`：`refactor(client): organize src/client into contract and 9 domain directories`
  - `1b977efd`：`refactor(client): decouple domains via contract slots, add client-domain-graph, retire 500L cliff`
  - `9c196e70`：`refactor(pack): zero legacy entry exports, migrate doctor/version-range to TS, add NodeNext & export-jsdoc gates`
  - `c9cdf389`：`chore(discipline): add code-discipline contract, language-discipline & no-unknown-casts guards`
  - `53c25bf9`：`fix(guards): harden ts-01 audit findings across oxlint, domain graph, export-jsdoc, pack.e2e, and stop-bleeding gates`
- **最终代码态（`53c25bf9` 之后）实测**：`pnpm typecheck && pnpm typecheck:tests` PASS、`pnpm lint`（`202` `pack/src` 0/0 + `602` `checks/tools/tests` `--report-unused-disable-directives-severity=error` 0/0）、`pnpm lint:type-aware`（`202` 文件 `203` 规则 0/0）、`pnpm dup`（`195` 文件 0 克隆）、`pnpm docs:check && pnpm verify` PASS、`pnpm test`（`test:spec` `2297/2297` + `test:checks` `369/369`）、`pnpm test:vendor`（`16/16`）、`pack.e2e.mjs`（92 条目 + 严格 `NodeNext` `skipLibCheck: false`）、`gates.e2e.mjs --gate=pack-lint --gate=entry-chain`、`doctor.e2e.mjs`、`release.entry.mjs --install-only`、`DSH_SMOKE_REAL=1 preset.e2e.mjs` 与 Chromium `client-load.entry.mjs --seed tests/fixtures/client-load-home` 全部通过，`git -C vendor/dsh status --short` 为空。

## 关闭条件

全部 AC1–AC6 实跑绿灯并完成独立对抗审计与加固，于同一变更提交 `notes/implemented/process/2026-12-07-ts-01-product-alignment-and-stop-bleeding.md` 与本归档卡（`_backlog/research/typescript-alignment-with-vendor-dsh/` 与 `ts-02` / `ts-03` 保持活跃等待后续推进）。
