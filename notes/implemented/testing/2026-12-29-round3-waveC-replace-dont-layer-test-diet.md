# Agent Note: Round 3 Wave C — 真 Replace-Don't-Layer 测试减负、零流失整合与真边界补位

Status: implemented

## Problem

Wave B（`1968f268`）收口单源深模块后，测试与冒烟面仍残留 4 类失真与维护债：

1. **脆 `readFileSync(pack/src)` 正则断言**：26 份源码正则测试（加 M1/M2 与 6 份全树静态守卫）直接匹配源码文本而非行为或 AST，导致合法重构误红，且难以拦截真实跨分支回归（如 `window.localStorage` / `globalThis.localStorage` 绕过）。
2. **4 大叠层测试簇与遗留强转**：Final Tab / ResearchEvidence 客户端测试散落在 10 份历史文件；Method Library 存在样板重复与 7 处类型强转；`guards-effect`（3,432 L / 64 用例 / 3 处 `as never`）与 `research-sidebar`（2,584 L / 29 用例 / 1 处强转 / 混放跨域与启动测试）巨石难维。
3. **重复纯 DOM 检查膨胀真浏览器冒烟**：`client-load` 入口与审计支援件中部分纯文本/计数断言已由 `tests/cockpit/client/` 秒级覆盖，拖长冒烟噪声面。
4. **真边界 Oracle 核查缺口**：需确认 `SessionProjectionCache` 部分命中、冷对账点击前稳态与 `@media print`、`pnpm dsh` 真 bin 入口以及 `>32MB` 合法 zstd 读取四条边界均已就位，并排查相邻漏口（发现 `team-preflight.e2e.ts` 仍保留 32 MiB zstd `maxBuffer` 硬上限）。

## Decision

按 7 笔实现提交 + 1 笔 Fresh-Context 双轴审查修复（每切片均 `<= 25` 文件，严格先迁后删、零 Oracle 流失）完成收口：

- **C1a / C1b · 清零脆源码正则（`b9dc7657`、`2da43e65`）**：将 26 份脆 `readFileSync(pack/src)` 正则测试（+ M1/M2 与 6 份全树静态守卫）迁回公开 Seam / 真实行为测试 / 真实 TS AST（`approval-ux`、`data-plane-invariants`、`export-shape`、`final-version`、`credentials-status`）或删除已行为覆盖项；全仓 `tests/` 剩余脆源码正则测试 **0**（仅保留合法 AST/图/词典/CSS 扫描器）。
- **C2 · Final Tab 与 ResearchEvidence 簇整合（`9da90c10`，23 文件）**：将 10 份旧文件零流失整合为 [final-lifecycle.spec.ts](../../../tests/cockpit/client/research-final/final-lifecycle.spec.ts)、[final-studio-views.spec.ts](../../../tests/cockpit/client/research-final/final-studio-views.spec.ts)、[research-evidence.spec.ts](../../../tests/cockpit/client/research-evidence/research-evidence.spec.ts) 与 [research-tool-card.spec.ts](../../../tests/cockpit/client/research-status/research-tool-card.spec.ts)（并将 `V6.0 S4` 归位 `status-feed-behavior.spec.ts`、`BUG-672` 归位 `v55-studio-contracts.spec.ts`）；用例数 `88 → 89`（`BUG-606` 拆双面），`负例留证` `66 → 66`；消除 `v61-final-html` 遗留强转并销账 1 条豁免（`168 → 167`）。
- **C3a · Method Library 整合与纯 Reducer PBT（`00ace3dd`，13 文件）**：抽出 [method-library-test-helpers.ts](../../../tests/cockpit/client/method-library/method-library-test-helpers.ts)（含真实 `LocaleRuntime` `makeDshTranslator` 与运行期校验 `parseOperationIdFromSentText`），清退 `method-library-queue.spec.ts` 全部 **7 处强转**（`167 → 160`）；在 [method-library-state-machine.spec.ts](../../../tests/cockpit/client/method-library/method-library-state-machine.spec.ts) 新增直测纯 `method-library-reducer.ts` 的 fast-check 随机转移属性测试；将原 `library-heading-codec` / `library-heading-consistency`（+9 用例）并入 [library-fold.spec.ts](../../../tests/cockpit/lib/method-library/library-fold.spec.ts)（45 → 54），将原 `method-library-events`（+4 用例）并入 [method-library-operation-state.spec.ts](../../../tests/cockpit/lib/method-library/method-library-operation-state.spec.ts)（10 → 14）。
- **C3b · 拆分 guards 巨石（`7be7f6e8`，20 文件）**：抽出 [guards-harness-helpers.ts](../../../tests/pack/guards/guards-harness-helpers.ts)，将原 guards-effect 巨石 **64/64 用例与 50/50 负例留证**零流失拆分为 [guards-access-and-paths.spec.ts](../../../tests/pack/guards/guards-access-and-paths.spec.ts)（27）、[guards-delivery-and-hitl.spec.ts](../../../tests/pack/guards/guards-delivery-and-hitl.spec.ts)（21）、[guards-post-execute.spec.ts](../../../tests/pack/guards/guards-post-execute.spec.ts)（7）与 [guards-concurrency-and-lifecycle.spec.ts](../../../tests/pack/guards/guards-concurrency-and-lifecycle.spec.ts)（9）；消除 3 处 `as never`（`BUG-1009` 改真实 `PostToolDecision`，`BUG-1142` 改真实 `ToolRuntime` harness + `composedPresetOverride: ''`，`160 → 157`）；同步 [mutation-core.ts](../../../checks/lib/test-infra/mutation-core.ts) 8 个变异体、活文档/技能链接与 `layering.test.ts` 的 `fetch-fallback-credentials.spec` `MENTION_EXEMPT` 登记。
- **C3c · 拆分侧栏巨石与跨域归位（`a7cdef6b`，13 文件）**：抽出 [sidebar-test-helpers.ts](../../../tests/cockpit/client/sidebar/sidebar-test-helpers.ts)，将原 research-sidebar 巨石 **29/29 用例**零流失拆至 [sidebar-shell-and-wiring.spec.ts](../../../tests/cockpit/client/sidebar/sidebar-shell-and-wiring.spec.ts)（13，顶层 `afterEach(cleanup)` + `BUG-824` `Reflect.get` 去强转、`157 → 156`）、[sidebar-browser.spec.ts](../../../tests/cockpit/client/sidebar/sidebar-browser.spec.ts)（13）、[sidebar-cross-panel.spec.ts](../../../tests/cockpit/shared/sidebar-cross-panel.spec.ts)（`BUG-614` + `BUG-772`）与 [product-startup.spec.ts](../../../tests/cockpit/client/product-startup.spec.ts)（`BUG-646 / BUG-664`）；同步 [alignment-ledger.json](../../../docs/reference/alignment-ledger.json)、重定向/豁免元数据与活跃文档链接。
- **C4 · 确认 4 条真边界 Oracle 并瘦身 `client-load*`（`d4973992`，2 文件，`-75 L`）**：核实 4 条边界均已存在且绿灯（`cold-projection-cache.vendor.spec.ts` + `client-load-seed.support.ts` v7 `ver:1` 种子、点击前 `[data-research-row-phase="delivered"]` + `otherExpanded` + `@media print`、`cli-exit.e2e.ts` `BUG-1262`、`session-log.spec.ts` `BUG-1266`），从 [client-load.entry.ts](../../../checks/smoke/client-load.entry.ts) 与 [client-load-audit.support.ts](../../../checks/smoke/client-load-audit.support.ts) 剪除 75 行重复纯 DOM 断言，完整保留全部 Blink 几何/`elementFromPoint`/`@media print`/`color-mix`/拖拽区 5 点/WS 1012/冷对账/Host RPC 断言。
- **Fresh-Context 双轴审查修复（`cc150e7e`，15 文件）**：修复 `Standards` Major #1（[data-plane-invariants.spec.ts](../../../tests/pack/contract/data-plane-invariants.spec.ts) AST 补扫 `window/globalThis/self.localStorage`、括号访问与非标识符键）、`Spec` Major #1（[defaults-panel-confirm.spec.ts](../../../tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts) 补 `BUG-454` `SelectMenu` portal 挂 `document.body` 行为测试并更正 `v55-studio-contracts.spec.ts` 注释）、`Spec` Major #2（[team-preflight.e2e.ts](../../../checks/smoke/team-preflight.e2e.ts) 复用原生 `readSessionText` 去除 32 MiB zstd `maxBuffer` 硬上限），以及 6 项 Minor（恢复 `BUG-472`/`BUG-799` `负例留证`、更正 `prefill.spec.ts`/`cjk-source.test.ts`/`research-hub-panel.spec.ts` 注释、恢复 `client-load` `evMatch` 实时对账、补 `start-card.spec.ts` 4 张起题卡断言、释放 `method-library-hooks` 模块级 `LocaleRuntime`、`method-library-state-machine` 将固定 3 事件校验移出 `fc.property`、`research-evidence` 还原 `navigator.clipboard` 描述符）。

## Alternatives considered

- **为凑行数比例删注释/压缩断言**：明确否决（RS7 反 Goodhart）；Wave C 如实保持零 Oracle 流失的测试重排（原卡预估 Final Tab `-55%` 与侧栏 `-31%` 属乐观估算，实测以零流失为先——Final Tab/Evidence 簇保持约 4.7k 行、侧栏簇约 2.5k 行，Wave C 净行数为重排+增补 PBT 后的诚实值）。
- **重复新建 4 条已存在的真边界测试**：核查源码后确认 4 机制均已存在，改以复跑验证并顺带修复相邻的 `team-preflight.e2e.ts` 32 MiB zstd 漏口。

## Consequences

- **前后对照（诚实口径）**：
  - 脆 `readFileSync(pack/src)` 正则测试：`26 → 0`
  - `checks/type-escape-baseline.json` 豁免：`168 → 156`（Wave C 销账 **-12**，新增 **0**；相对 Round 3 基线 `194 → 156` 累计 **-38**）
  - 消失的 `BUG-*` 标识符：`0`
  - `measure-seam-ratio.ts`：`tests/ seam imports (non-barrel): 120/838 = 14.3%`（`exports=7.2%`、`run-facades=7.2%`、`forbidden-barrel=0`、`internal=85.7%`）；公平纯代码比 `(tests+checks)/prod = 2.61x`（含 `probes+tools` = `2.80x`）
  - `checks/test-path-redirects.json` 新增 15 条 Wave C 重定向，全部配套 `checks/waiver-metadata.json` `waveC-2026-12` 元数据。
- **未覆盖 / 留待后续**：`final-studio-views.spec.ts` 达 2,926 行（RS5 建议后续按需拆分为 Brief / Citation / Studio）；`wrapTranslator` / `makeDshTranslator` 跨文件仍有轻度复用空间；Wave D 将接手 `eval-ai`、`critic-calibration`、探针 `10 → 5` 与运行态硬守卫。

## Evidence

| 证据 | 层 | 覆盖失败类 | 负控（见过红） | 命令 / 结果 |
|---|---|---|---|---|
| `tests/` 全量回归 | unit / contract / vendor / mcp | 脆正则退役、4 簇零流失、AST 绕过、`BUG-454` portal、`BUG-1009/1142/824` | 是（含 AST 负控与各 `BUG-*` 回归） | `pnpm test`：**410/410 文件，3,620/3,620 PASS**（100.89s） |
| `checks/verify/verify.ts` | L0 静态门禁 | 链接/路径/预算/结构/图依赖/内容完整 | 是（本轮 `md-links` 实拦 `.agents/skills` 旧链） | `pnpm verify`：**45/45 PASS** |
| `typecheck` / `lint:type-aware` / `lint` / `dup` / `release:check` | 静态卫生 | 类型/逃逸/重复代码/发布面 | 是（TS2883、未用导入、layering 均实拦） | 全绿（**0 克隆 / 548 文件**，`0.4.28`） |
| `checks/smoke/mutation.e2e.ts` | 内存变异 | 拆分后守卫击杀率不退化 | 是（注入 40 严格非等价变异体） | **40/40 KILLED**（0 survived，133.3s） |
| `checks/smoke/cli-exit.e2e.ts` | 真子进程 | `BUG-1262` `pnpm dsh` 动态入口与退出码三态 | 是 | PASS |
| `checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home` | 真 Chromium | 冷对账、Blink 几何、`@media print`、`color-mix`、拖拽 5 点、WS 1012、`evMatch`（`UI=9 disk=9`） | 是 | **ALL PASS** |
| Fresh-Context 双轴审查 | 语义自审 | Spec + Standards + RS7 Anti-Goodhart | 是（抓出 3 处 Major，已于 `cc150e7e` 全部修复并复验） | 修复后 36/36 + 233/233 pre-commit + `client-load` 全绿 |
