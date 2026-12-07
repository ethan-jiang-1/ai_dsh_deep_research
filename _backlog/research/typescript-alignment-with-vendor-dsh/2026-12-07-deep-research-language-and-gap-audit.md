---
topic: typescript-alignment-with-vendor-dsh
intent: 消化 TypeScript 对齐 vendor/dsh 工程宪法的根本目的，并基于 HEAD b6314689 对 ai_dsh_deep_research 三层源码、工具链与历史 ADR 的实盘体检，输出五大真实 Gap 解剖、备选路线决策表与 Tier B 独立评估
---

# 主报告：目的消化、全仓实盘 Gap 解剖与对齐路线决策

> 调研基线：`ai_dsh_deep_research` @ `b6314689`（分支 `feat/upgrade-dsh-0.2.2`）｜ 上游基准：`vendor/dsh` `dsh-v0.2.2-rc.5` @ `9c2670d3bce5275e0d1610272958121af87787bb`。
> 跨仓通用宪法参考：`ai_dsh_bsimulation/_backlog/research/2026-12-07-typescript-alignment-with-vendor-dsh/`。
> 声明：下文全部文件数、行数、Oxlint 诊断、JSCPD 克隆、`NodeNext` 编译与覆盖率读数均来自 `b6314689` 现场工具实测。

---

## 1. 先消化透：做这件事的根本目的是什么？

把参考仓的 4 张卡和 4 份研究看穿，工程对齐 `vendor/dsh` **绝对不是“为了把 `.mjs` 机械改成 `.ts` 追求统一后缀”**，而是以钉住的上游宿主 `vendor/dsh` 作为 **100% 默认工程宪法**，系统性堵住 AI 协同开发 DSH 插件仓时的四类结构性失血：

### 1.1 终结“多语言拼盘 / 假严格”双轨失血（R1–R4）

- `vendor/dsh` 并不是“核心库写 TS、脚本和测试写 JS 凑合”，而是把 **TS + TSX + CSS Modules + Vitest 4 + `tsx` 脚本 + 类型感知 Oxlint** 贯通到仓库的每一层（实盘结构：`packages/` 99.3% TS/TSX、`scripts/` 94.8% TS、测试 100% Vitest 4）。
- 偏离 TS 不能用“写脚本图省事”或“历史包袱重”作永久借口。上游自身保留的非 TS 文件严格收敛成 **仅 3 类物理/生态硬边界**：
  - **Class A（依赖安装前自举）**：在 `pnpm install` 未完成、`tsx` 不可用时运行的自举脚本（如 `postinstall`、无依赖 CI 策略单测）；
  - **Class B（OS / 工具格式硬锁定）**：POSIX `source` 环境注入（`*.sh`）、git hook（无后缀 bash）、同步 `require()` 加载的 CJS 预载器/reporter（`*.cjs`）；
  - **Class C（脱离构建链的零构建沙箱/模板）**：被注入沙箱或复制到用户目录且不带 `node_modules`/编译器的独立纯 JS。
- 凡不属于 Class A/B/C 的存量 `.mjs`，必须**当天立起零新增停血线**，并登记带明确退场条件的过渡名单。

### 1.2 用 Go 类型感知 Lint 拦住 AI 最高频的静默缺陷（R5）

- 仅靠 `tsc --noEmit` 与基础 `oxlint` `correctness` 组，抓不到 **`no-floating-promises`、`no-misused-promises`、`no-deprecated`、`unbound-method`、`no-base-to-string`、`no-unsafe-*`、`no-unnecessary-condition`、`only-throw-error`、`sonarjs` 重复分支/函数** 这一整类语义缺陷。
- `vendor/dsh` 采用 Go 编写的 `oxlint` + `oxlint-tsgolint`（`typeAware: true`），全仓实测耗时仅数秒，且配合无项目 `.oxlintrc.staged.json`（`typeAware: false`）进入 `pre-commit` 秒级放行，几乎零效率代价。

### 1.3 用“四道结构防线”取代死板的单文件行数上限（反膨胀核心哲学）

- `vendor/dsh` 全仓**不设任何单文件 `max-lines` 硬上限**（源码中位数 98L，p95 606L，允许大型渲染器、分析器与双语字典自然生长），但靠四道结构门禁治本：
  1. **Client 域三层单向依赖门禁**（`vendor/dsh/scripts/verify-client-domain-graph.ts`）：`0: contract/` ← `1: <domain>/`（**严禁跨兄弟域互调**） ← `2: apply.ts / index.ts`（唯一装配点）；
  2. **插件入口极简门禁**（`vendor/dsh/scripts/verify-plugin-entry-exports.ts`）：函数式插件入口仅许导出 `name` / `inject` / `Config` / `apply` / Service / Error，禁 `export default`；
  3. **行宽与样式物理分离**：`@stylistic/max-len: 140`（禁单行压缩塞字）+ `*.module.css`（禁 CSS-in-JS 撑胖组件文件）；
  4. **精确克隆阻断与状态机拆分**：`.jscpd.json`（`60 tokens / 6 lines / mild`）+ 按“纠缠状态机”拆模块，而不是为了凑行数把字典硬劈两半或抽出泄露内部 getter 的浅模块。

### 1.4 严格隔离 Source Plane 与 Artifact Plane，并分层定价 Tier A / Tier B（R7–R8）

- **Node 24 硬物理边界**：Node 24 对 `node_modules/**/*.ts` 实行硬件阻断（`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`），且原生 Node 不识别 `.tsx`、`.module.css` 与 `tsconfig` `paths`。因此**已安装的插件与包内 CLI 必须走 `tsc -b` → `tsdown` 产物 `<pack>/lib/*.js`**（不入 Git，由裸 `node` 验收），而开发期源码通过 `tsx/esm` / Vitest 直连单实例源码。
- **两层对齐定价**：**Tier A** = R1–R8 全套语言与结构门禁（先落地）；**Tier B** = `vendor/dsh` 逐文件 100% 覆盖率门槛（先完成 TS 收口消冗、再独立决策）。

---

## 2. 本仓现状实盘盘点（HEAD `b6314689`）

与参考仓 `ai_dsh_bsimulation`（起点 C：产品包 `140 .mjs + 1 .js`、`0` `.ts`/`.tsx`、45 KiB CSS-in-JS、`client.js` 入库）相比，本仓是完全不同的起点——**「起点 B+」**：

| 仓库区域 | 实测文件与行数分布 | 执行与检查现态 |
|---|---|---|
| **`packages/deep-research-pack/src/`** | **`138 .ts`（26,767L）+ `50 .tsx`（11,109L）+ `21 .css`（5,770L）**；`0` `.mjs`/`.js` | 双编译面 `tsconfig.{host,client}.json` + `src/lib/faces.json`；`tsc -b . && tsdown`（含 `lightningcss` CSS Modules + `data-plugin-css` 注入）；`<pack>/lib/` 已在 `.gitignore` |
| **`packages/deep-research-pack/scripts/`** | **`8 .mjs`（920L）**：`doctor.mjs`（193L）+ `scripts/lib/*.mjs`（7 文件 727L） | 随包发布；其中 `scripts/lib/version-range.mjs` 被本仓 `checks/` 直接 import |
| **包内其他文件** | `content/waves/lens-fanout.js`（165L）+ `tsdown.config.ts`（119L） | `lens-fanout.js` 跑在 DSH workflow PTC 沙箱（仅 `args/agent/pipeline/phase/log`，无 fs/Node API） |
| **`tests/`** | **`354 .mjs`（69,090L；353 套件 / ~2,651 用例）+ `6 .ts`（1,171L）**<br>分域：`checks` 77 · `cockpit` 110 · `contracts` 9 · `fixtures` 5 · `pack` 47 · `run` 112 · `vendor` 6 | 全量跑在 `node --import tsx/esm --test` + 人工 `tests/cockpit/css-module-helpers.mjs`；两套 `checkJs` 棘轮冻结 `551 + 1,565 = 2,116` 条历史诊断 |
| **`checks/`** | **`195 .mjs`（37,052L）+ `2 .cjs`（123L）**<br>`lib/` 142 · `smoke/` 29 · `verify/` 12 · `run-gates/` 10 · `release/` 1 · `test/` 1 | 仅 `lib/`/`run-gates/`/`verify/` 被 `tsconfig.scripts.json` 宽松 `checkJs`（`noImplicitAny: false`）覆盖；`smoke/` 等不在内 |
| **`tools/`** | **`28 .mjs`（4,763L）+ `5 .sh`（804L）+ `1 .ts`（28L）+ `1 .js`（223L）+ `1 .cjs`（89L）+ `pre-commit`（55L）** | `record/` 10 · `channel/` 8 · `test/` 4 · `release/` 3 · `build/` 1 · `clean/` 1 · `hooks/` 1；仅 `tools/channel/*.mjs` 进 `tsconfig.scripts.json` |
| **`probes/`** | **`22 .mjs`（4,129L）+ `1 .cjs`（179L）** | `analyze/` 13 · `behavior/` 7 · `browser/` 1 · `_index.mjs` 1；除 `TS2304/2552` 外无严格 TS 检查 |

---

## 3. 本仓已有高配资产（不可重复造轮子，亦不可破坏）

在规划重构前必须先认清本仓在 DSH 0.2.2 几轮治理后**已经优于或齐平上游**的硬基建，严禁拆毁重造：

1. **产品包双编译面 + TSC-first + CSS Modules 已到位**：`packages/deep-research-pack/tsconfig.json`（solution root）+ `tsconfig.{host,client}.json`（均显式清零 `"paths": {}`）+ `tsdown.config.ts`（`lightningcss` 编译 `*.module.css` 为 `[hash]_[local]` 并注入 `data-plugin-css`）+ `lib/` 不入 Git，已经完整打通。
2. **消费端 `.d.ts` 与 `publint` 边界已验证**：[pack.e2e.mjs](../../../checks/smoke/pack.e2e.mjs) 已接入 `publint` 与 `lib/types/**/*.d.ts` 相对扩展名检查；本次用真实 `tsc` 对外部 `NodeNext` 临时消费项目（导入全部 8 个 `package.json#exports` 类型入口）实测 **exit 0（0 错）**。
3. **公开导出 JSDoc 零缺口**：按 `vendor/dsh/scripts/verify-export-jsdoc.ts` 的 `restrictedPackages` 语义实测（本包 `exports` 未暴露 `./src/*`），8 个入口仅 3 个非协议导出（`shouldInjectManual`、`manualTextForPreset`、`runStartup`），全部已有完整 JSDoc。
4. **TypeChecker 领域语义墙已远超常规 Linter**：[semantic-guardrails.test.mjs](../../../tests/checks/repo/semantic-guardrails.test.mjs) 已拥有 18 条基于真实 `ts.TypeChecker` 的守卫（含规则 7 类型逃逸棘轮 `checks/type-escape-baseline.json` 64 处非缝层 + `dsh-seam.ts` 6/7 封顶、规则 14 入口导出守卫、规则 15 顶层 `await` 禁令）。

---

## 4. 五大真实 Gap 实盘解剖

对比 `vendor/dsh` 与通用宪法 R1–R8，本仓的真实工程缺口高度集中在以下 5 处，呈现典型的**“产品内核已高配 TS、但静态深度 / Client 域拓扑 / 外部测试与脚本层严重掉队”**冰火两重天格局：

### Gap 1：Oxlint 停留在 `correctness` 基础档，且 CI `keyless` 约束要求“双速配置”

- **现状**：根 `.oxlintrc.json` 仅有基础 `correctness` + `no-shadow` + `eqeqeq` + `react-hooks` 且 `options.typeAware: false`，根 `package.json` 缺少 `oxlint-tsgolint`、`eslint-plugin-sonarjs`、`@stylistic/eslint-plugin`、`.oxlintrc.staged.json` 与 `.jscpd.json`。
- **实测干跑铁证**：直接调用 `vendor/dsh` 的 `oxlint`（`typeAware: true` + `sonarjs` + `@stylistic` + `react-hooks`）只读干跑 `packages/deep-research-pack/src` 188 个文件，耗时仅 **2.85 秒**，检出 **1,232 条诊断**：
  - **可一键自动修的 `@stylistic`（748 条）**：`arrow-parens`（425）、`indent`（309）、`member-delimiter-style`（10）、`quotes`（4），全部可通过 `oxlint --fix` 单独落一条 `style:` commit（记入 `.git-blame-ignore-revs`）安全消除；
  - **风格人工折行（103 条）**：`@stylistic/max-len`（140 列上限），当前多集中在长 JSX/字符串拼接与长类型行；
  - **2 条 `sonarjs` 真问题**：`method-of-question.ts:69`（正则字符类重复字符）与 `CitationHoverLayer.tsx:177`（与 167 行完全重复的函数实现）；
  - **379 条类型感知与 TS 规则（高信噪比真隐患）**：好消息是 `no-floating-promises`、`no-misused-promises`、`no-explicit-any`、`switch-exhaustiveness-check`、`react-hooks` 全为 **0**；但类型感知抓出 **`2` 处 `typescript/no-deprecated`**（`src/index.ts:429,474` 调已废弃的 `snapshotEvents`）、**`8` 处 `typescript/no-base-to-string`**（含 `research-defaults.ts` 6 处 + `coach-sessions.ts:161` + `lead-prompt.ts:23` 对象字符串化风险）、**`1` 处 `typescript/no-misused-spread`**（`session-title-fallback.ts:202` 字符串扩展破坏 emoji/多码点字符）、**`15` 处 `typescript/unbound-method`**（含 `DirectoryBrowseDialog.tsx` 5 处、`dsh-seam.ts` 2 处、`orchestrate.ts` 2 处、`method-library-tool.ts` 2 处、`session-start-ownership.ts` 2 处、`defaults/store.ts` 1 处、`content/index.ts` 1 处）、**`80` 处 `typescript/no-unsafe-*`**、`144` 处 `no-unnecessary-condition` 等（完整清单见 [取证附卷](2026-12-07-oxlint-jscpd-and-coupling-inventory.md)）。
- **关键部署陷阱（必须在方案中提前避开）**：
  1. **`.github/workflows/ci.yml` 的双 job 约束**：`keyless` job 在 fresh clone 下执行且**没有跑 `vendor-build.sh`**（不能解析未编译的 `@deepseek-ai/*/lib/types/`），而 `typecheck` job 拥有 `vendor-cache` 与 `bash tools/build/vendor-build.sh`。因此必须严格双速分层：**`.oxlintrc.staged.json`（`typeAware: false`）跑在 `pre-commit` 与 CI `keyless` job；完整 `.oxlintrc.json`（`typeAware: true`）跑在 CI `typecheck` job（`pnpm typecheck` 之后）**，避免破坏 `keyless` job 的无构建特性！
  2. **`ignorePatterns` 的 `**/lib/**` 致命通配陷阱**：本仓同时存在 `packages/deep-research-pack/src/lib/`（核心纯函数库）与 `checks/lib/`（142 个维护库）。`.oxlintrc.json` 当前写的是 `packages/*/lib/**`（安全），后续迁移时**严禁照抄上游写 `**/lib/**`**，必须精确写死 `packages/deep-research-pack/lib/**`，否则会静默跳过整棵 `src/lib/` 与 `checks/lib/`！

### Gap 2：500L/550L「行数悬崖」病理已成气候 + Client 目录扁平导致 72 处域分层违例

本仓正在重演参考仓走偏的同一条历史路径——用人工单文件行数硬红线替代结构分层防线，结果把维护精力逼进了“贴线压行与强拆字典”：

- **500L Client 行数悬崖实证**（[client-file-size.test.mjs](../../../tests/checks/repo/client-file-size.test.mjs)）：全仓已有 **`15` 个 Client 文件挤在 `460–499L`**！其中 `MethodLibraryView.tsx` **499L**、`locales/zh.ts` **499L**、`client/index.ts` **498L**、`locales/en.ts` **497L**、`locales/zh-cockpit.ts` **495L**、`ResearchFinalTab.tsx` **494L**、`ResearchGraphTab.tsx` **494L**、`locales/en-cockpit.ts` **493L**、`ResearchStatusTab.tsx` **491L**、`ResearchSidebarShell.tsx` **490L**、`ResearchSidebarBrowser.tsx` **486L**……不仅逼出 `zh-v55.ts`/`en-v55.ts` 字典硬劈，也迫使主视图组件贴线压行。
- **550L 脚本行数悬崖实证**（[script-file-size.test.mjs](../../../tests/checks/repo/script-file-size.test.mjs)）：`19` 个维护脚本 >=480L，其中 **`3` 个文件精确顶在 `550L`**（`protocol-audit-core.mjs`、`node-gate-session-gates.mjs`、`hitl-answer.mjs`），紧接着 `547L`/`542L`/`541L`/`538L`/`535L`/`533L`/`532L`。
- **`verify-client-domain-graph` 实测 `72` 处违例**（`src/client/` 共 `113` `.ts`/`.tsx`，其中 `53` 个文件平铺在 `src/client/` 顶层）：
  - **`64` 处「顶层非装配文件导入子目录」**（来自 `13` 个顶层文件，主要是 `MethodLibraryView.tsx`、`ResearchFinalTab.tsx`、`ResearchGraphTab.tsx`、`ResearchStatusTab.tsx`、`ResearchHubPanel.tsx` 这些本应住在各自业务域子目录内的主面板组件被留在了顶层，外加 `rightbar-nav.ts`/`session-follow.ts`/`session-stream-store.ts`/`research-commands.ts`/`StartCard.tsx` 引用了子域类型或草稿 helper）；
  - **`8` 处「跨兄弟域互相 import」**：
    1. 4 处子域 `import type { CockpitLocaleKey }` 指向 `../locales/zh-cockpit.ts`（`locales/` 实质是全局共享字典层）；
    2. `research-status/{InheritedBaselineCard,ProtocolCard,types}` 3 处直接 `import` `../defaults/{labels,store}.ts`；
    3. `ResearchEvidenceTab.tsx`、`ResearchGraphTab.tsx`、`ResearchStatusTab.tsx`、`StartCard.tsx` 跨各自边界导入 `research-final/prefill.ts`（本质是通用输入预填能力错放在 `research-final/` 域内）；
    4. 顶层装配粘连：`ResearchStatusTab.tsx` 直接渲染 `ResearchGraphTab.tsx`，`ResearchHubPanel.tsx` 直接导入 `MethodLibraryView.tsx` 与 `defaults/DefaultsPanel.tsx`。
- **`jscpd` 实测**：产品包 `src/` 共 **`15` 处克隆**（`133L, 0.35%`，38ms；如 `claims-verdicts.ts:69-90` 与 `protocol-fold.ts:54-75` 整段 22 行重复、`LensesView.tsx` 与 `RunsView.tsx` 10 行重复等）；`packages/deep-research-pack/scripts/` 为 `0` 克隆；仓内 `checks/`+`tools/`+`probes/` 含 **`39` 处 JS 克隆**（`361L, 0.78%`）。

### Gap 3：包内 `scripts/` 仍留 8 份 `.mjs`（且被裸 `node` 门禁直连）与最后 2 组入口导出债

- **`packages/deep-research-pack/scripts/`（8 `.mjs`, 920L）与裸 `node` 门禁隐性耦合**：
  - `doctor.mjs`（193L）是 `"bin": { "dsh-deep-research-doctor": "./scripts/doctor.mjs" }`，在用户侧按 `dsh-deep-research-pack` tarball 安装运行（Node 24 无 `tsx` 环境下）。
  - 但实扫全仓发现 `packages/deep-research-pack/scripts/lib/version-range.mjs`（75L）还被本仓 `checks/verify/gates/b-pack.mjs:9` 与 `checks/lib/harness/clean-room-policy.mjs` 直接 `import`，而 `pnpm verify` 是**裸 `node checks/verify/verify.mjs`**（不挂 `--import tsx/esm`）！
  - **优雅解法（实盘已验证）**：[a-docs.mjs](../../../checks/verify/gates/a-docs.mjs) 第 15 行已经证明：Node 24 裸 `node` 可以直接导入**可擦除语法**的 `packages/deep-research-pack/src/lib/shared/markdown-mask.ts`。因此把 `version-range.mjs` 迁为可擦除的 `src/lib/shared/version-range.ts` 供 `b-pack.mjs` / `clean-room-policy.mjs` 与包内共享；把 `doctor.mjs` + 其余 6 个 `scripts/lib/*.mjs` 迁入 `src/doctor/` 编译进 `lib/doctor.js`（由 `tsdown.config.ts` 产出，同时通过 `tsconfig.host.json` 与 `oxlint` 全检查），`packages/deep-research-pack/scripts/doctor.mjs` 仅保留 **2–5 行永久转发薄壳（Class A/R1 入口壳）**！
- **`content/waves/lens-fanout.js`（165L）**：跑在 DSH workflow PTC 沙箱中（仅提供 `args`/`agent`/`pipeline`/`phase`/`log` 五个全局，禁止 `import`/`node:*` 与构建依赖），属 **Class C 永久非 TS 例外**。
- **插件入口最后 2 组多余导出债**：[semantic-guardrails.test.mjs](../../../tests/checks/repo/semantic-guardrails.test.mjs) 第 40–43 行 `LEGACY_PLUGIN_ENTRY_EXPORTS` 仍冻结着 `src/content/index.ts`（`shouldInjectManual`、`manualTextForPreset`）与 `src/startup/index.ts`（`runStartup`）；将辅助函数下沉到同域内部模块、`index.ts` 仅保留 `{ name, inject, Config?, apply }`，即可使入口导出守卫实现 **0 债务通行**。

### Gap 4：测试树 `354` 份 `node:test` `.mjs` 与 `2,116` 条 `checkJs` 债（耦合度极高 + 历史 ADR 取代关系）

- **测试代码本体迁移成本极可控**：扫描 `tests/` 366 个文件后发现，`353/353` 套件 100% 使用标准 `node:assert/strict`（`0` `t.test`、`17` `t.after`、`9` `t.mock`、`10` `mock.*`、`42` jsdom、`2` `node:child_process`）。切入 Vitest 4 **无需改写约 2,651 条断言**，只需转换 runner 包装、`t.after`→`onTestFinished`/`afterEach`、`t.mock`→`vi.spyOn`。
- **但本仓围绕 `node:test` 与 `.mjs` 后缀长出了深耦合治理骨架**：
  - `57` 个文件硬编码或检索 `.spec.mjs`，`64` 个文件硬编码 `.test.mjs`，`12` 个文件硬编码 `--test`，`4` 个文件依赖 `css-module-helpers.mjs`，`5` 个文件绑定 `checkjs-baseline`；
  - 涉及核心测试基础设施：[layering.test.mjs](../../../tests/checks/test-infra/layering.test.mjs)、[test-lanes.test.mjs](../../../tests/checks/shared/test-lanes.test.mjs)、[test-placement.test.mjs](../../../tests/checks/repo/test-placement.test.mjs)、[test-owner-mirror.test.mjs](../../../tests/checks/shared/test-owner-mirror.test.mjs)、[asset-ledger.mjs](../../../checks/lib/test-infra/asset-ledger.mjs)、`guard-ledger.test.mjs`、`test-index.mjs`、[change-scope-route.mjs](../../../checks/lib/harness/change-scope-route.mjs)、`pre-commit-scope.mjs`、`run-silent.mjs`、[src-coverage.mjs](../../../tools/test/src-coverage.mjs)、`checks/test-path-redirects.json`。
- **迁 Vitest 4 带来的 4 项实质工程收益**：
  1. 彻底拔除人工 [css-module-helpers.mjs](../../../tests/cockpit/css-module-helpers.mjs) loader hook；
  2. 彻底消灭 `tsx/esm` + `node --experimental-test-coverage` 向 `.tsx` LCOV 注入合成函数（`__name`/`__export`）污染覆盖率；
  3. 用单实例 React `resolve.alias` + `vite-tsconfig-paths` 解除对 `vendor/dsh/packages/test-support/*` 入口包（此前因引入 Vitest 被迫避让）的限制，直接复用 DSH 官方全套 `TestClient` / `session-snapshot`；
  4. 借全量 `.mjs` → `.ts/.tsx` 迁移一次性归零 `551 + 1,565 = 2,116` 条 `checkJs` 历史诊断并退役双套基线脚本。
- **历史 ADR 冲突与取代声明（按全仓 ADR 二步找法核对）**：
  - 核查 [quality-architecture-v2 Note](../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md)、[DSH 0.2.2 五件套 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md) 与 [DSH 0.2.2 六件套 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-round2.md)：三篇 Note 均在**单轮增量补强**语境下以“不破坏既有 `node:test` + `layering` 体系、免装新跑器”为由否决过“当轮顺带迁 Vitest”。本次对齐 `vendor/dsh` 工程宪法属于仓库级架构升级，**在启动卡 2（Vitest 收敛）前必须由用户显式授权取代上述局部取舍**，交付时新建 `implemented` Note 登记 `Supersedes`；同时严格不触碰 `notes/rejected/process/2026-10-23-gate-registry.md`（保持 L0 分域结构，不做全量 gate registry）与 `notes/rejected/process/2026-09-24-floor-gates.md`（不设报告内容数值 floor）。

### Gap 5：`245` 份仓内维护脚本 → `.ts` + `tsx` 的规模、覆盖盲区与硬耦合

- **体量与盲区**：`checks/`（195）+ `tools/`（28）+ `probes/`（22）合计 **`245` 份 `.mjs`**（`45,944L`），体量是参考仓（110 份）的两倍多。目前仅 **`172` 份**在 `tsconfig.scripts.json` 宽松 `checkJs`（`noImplicitAny: false`）保护下，其余 **`73` 份**（包括全部 `29` 份 `checks/smoke/*.mjs` 与 `22` 份 `probes/**/*.mjs`）完全在 `tsconfig.scripts.json` 之外，并累积 **`39` 处 JS 克隆**。
- **6 处写死 `.mjs` 的仓规/驱动陷阱**：
  1. `d-vendor.mjs` 的 `repo-conventions`：扫描 `checks/` 一二级 `.mjs` 检查 `process.env` 透传，并扫描 `tools/**/*.sh` 中的 `checks/**/*.mjs` 字面量存在性；
  2. `f-repo.mjs` 的 `port-exclusive`：只扫描 `checks`/`probes`/`tools` 下的 `.mjs`/`.sh`；
  3. `f-repo.mjs` 的 `dev-parity`：写死 `exec node "$SCRIPT_DIR/start-channel.mjs"`；
  4. `checks/test/run-lane.mjs` & `checks/smoke/registry.json` & `.github/workflows/*.yml`：按 `.e2e.mjs`/`.entry.mjs` 调度；
  5. `navigability-contract.test.mjs`：要求 `checks/README.md`、`tools/README.md`、`probes/INDEX.generated.md` 逐文件点名且严格一致；
  6. `tools/hooks/pre-commit` 要求保持 `< 15s` 本地响应预算——切 `tsx` 调用 `verify` / `pre-commit-scope` 时必须实测进程冷启开销，对 `pre-commit` 内直接执行的轻量 TS 入口优先保持 ESM 可擦除语法（原生 Node 24 直接运行，零 `tsx` 启动税）或走单进程调度。

---

## 5. Tier B（`vendor/dsh` 逐文件 100% 覆盖率）独立评估

实跑本仓覆盖率雷达 `node tools/test/src-coverage.mjs --top=20`：
- **入面覆盖**：`183/187` 个包源文件在 `pnpm test` 中被导入（4 个未导入：`research-graph/types.ts`、`research-status/types.ts` 为纯类型文件；`fetch-fallback/config.ts`、`fetch-fallback/index.ts` 因 `layering` 禁入回归层而归 `fetch-fallback.e2e`）；
- **均值基线**：`mean line = 97.91%`、`mean branch = 88.84%`、`mean funcs = 94.25%`，仅 **2 个文件** 分支覆盖 `< 50%`（`src/lib/shared/uuid.ts` 20.83%、`src/client/research-triggers.tsx` 48.78%）；
- **定价结论**：本仓 Tier B 底子远好于参考仓，但目前尚未接入 `@vitest/coverage-v8` 且仍有历史防御分支；**建议明确分离 Tier A 与 Tier B**——先按 Tier A 完成全套 TS/Oxlint/域分层/Vitest/脚本对齐，在卡 3 收口时用 `@vitest/coverage-v8` 跑出精确的逐文件未覆盖行报告，再由 Owner 决定是否另开 Tier B 卡补齐 100% + `/* v8 ignore -- <reason> */`。

---

## 6. 备选路线对比、Decision Table 与「什么会改变结论」

### 6.1 三种拆卡方案对比（备选与否决理由）

| 方案 | 覆盖范围 | 估计工时 | 优点 | 缺陷与取舍结论 |
|---|---|---|---|---|
| **方案 1（单卡止步产品面）** | 只做 Oxlint 全家桶 + `src/client/` 域分层废 500L + `doctor` TS + 零新增 `.mjs` 停血线；永久保留 `node:test` 与 `.mjs` 脚本 | ~2.5–4 人日 | 上手极快、不推翻旧测试 Note | **否决作终局，但吸收为卡 1**：长期把 354 测试与 245 脚本留在 `checkJs` + 人工 CSS hook + 双标准里，无法消除测试/脚本层技术债，也不满足全仓对齐 `vendor/dsh` |
| **方案 2（4 卡照搬参考仓）** | 原样设 4 张卡（基座 → Client → Host/Lib → 脚本/Vitest） | ~12–16 人日 | 形式对称 | **否决**：参考仓的卡 2（Client 39 `.mjs` 迁 TSX/CSS Modules）和卡 3（Host/Lib 100 `.mjs` 迁 TS 与 `lib/` 撤出 Git）在本仓**已 100% 完成**，照搬 4 卡属于无中生有切碎内聚范围 |
| **方案 3（推荐 · 3 张有序卡 Tier A 收口）** | **卡 1（Phase 0+1）**：产品面 100% 对齐 + Oxlint 全家桶 + 域分层废 500L + `doctor` + 零新增 `.mjs`（**独立可交付**）<br>**卡 2（Phase 2）**：`354` 测试迁 Vitest 4 + 拔 CSS hook + 清 `2,116` `checkJs`<br>**卡 3（Phase 3）**：`245` 脚本迁 `.ts` + 废 550L + 核销全部过渡例外 | **总计 12.5–19 人日**（卡 1: 2.5–4d / 卡 2: 5–8d / 卡 3: 5–7d） | ① 卡 1 单独完成即可交付核心产品红利并当天止血；② 卡 2 与卡 3 边界各自正交，卡 2 上线前再显式拍板取代「零 Vitest」Note，绝不一次改爆全仓 800 个文件 | **采纳** |

### 6.2 关键决策表（Decision Table）

| 决策项 | 本仓选型 | 被否决备选 | 核心依据 |
|---|---|---|---|
| Oxlint CI 分层 | `.oxlintrc.staged.json`（`typeAware: false`）进 `pre-commit` + CI `keyless`；完整 `.oxlintrc.json`（`typeAware: true`）进 CI `typecheck` | 在 `keyless` job 硬开 `typeAware: true` | `keyless` job 不跑 `vendor-build.sh`，缺少外部 `@deepseek-ai/*/lib/types/` 会导致类型感知失准或破坏 keyless 承诺 |
| `src/client/locales/` 拓扑归属 | 保留 `src/client/locales/`（验证零向外域 import），在 `client-domain-graph` 中 `CONTRACT_DIRS = ['contract', 'locales']` | 强行搬入 `src/client/contract/locales/` | 避免无谓修改 `package.json#files`、`type-closure.json`、`asset-ledger.mjs:34` 及 40+ 测试 import 路径，同时锁死 `locales/` 不能反导业务域 |
| `packages/deep-research-pack/scripts/` 处理 | `version-range.ts` 入 `src/lib/shared/`（可擦除供裸 `node` 门禁直引）；`doctor` 入 `src/doctor/` 编译进 `lib/doctor.js` + `scripts/doctor.mjs` 留 2–5 行壳 | 在 `package.json#bin` 里切 `tsx` 或把 `doctor.mjs` 永久保留 920L `.mjs` | Node 24 安装态禁止 `node_modules/**/*.ts` 且用户侧无 `tsx`；2 行转发壳是唯一兼顾 `bin` 稳定、类型检查与 Node 24 安装态的正解 |
| Client 渲染交叉拆解 | `ResearchStatusTab` 移入 `research-status/`、`ResearchHubPanel` 移入 `research-hub/`，分别通过 `apply.ts` 注入 `renderGraphTab` / `renderMethodLibrary` / `renderDefaultsPanel` 槽 | 允许兄弟域之间按“主从面板”互相 import | 守死 `verify-client-domain-graph` 零兄弟域互调铁律，从根本上阻止新功能把两个主视图再度粘连 |
| Vitest 迁移与 Note 取代 | 卡 1 不动测试运行器；卡 2 专门收敛 `354` 测试至 Vitest 4 并保留 `node:assert/strict` | 一边保留 `node:test` 一边为新测试引入 Vitest 长期双跑，或重写 2,651 条断言 | 长期双跑器比迁完更痛；保留 `node:assert/strict` 可把迁移风险降到近乎纯运行器替换 |

### 6.3 什么会改变本调研结论？

以下任一条件出现时，需重开对应卡的边界或顺序：

1. **用户明确只要「产品面 + 停血线」而拒绝迁入 Vitest 或全量脚本 TS 化**：直接只批准执行 **卡 1（`ts-01`）**，并在卡 2 / 卡 3 上决定冻结或关闭（去向转 `rejected` / `deferred` 并保留永久过渡名单）。
2. **`vendor/dsh` 后续发布版本改变 `verify-client-domain-graph` 规则或下放 `PLATFORM_MODULES` / `tsx` 运行约束**：在升 pin 重审时同步重校本蓝图的例外闭集与编译器配置。
3. **卡 2 迁移 Vitest 实测导致 `tools/hooks/pre-commit` 超过 15s SLA 或 `47` 条以上子进程测试在 `pool: 'forks'` 下出现显著抖动**：需在卡 2 内对 `pre-commit` 分片路由与单进程测试夹具做针对性调优后再继续 Batch 2C/2D。
