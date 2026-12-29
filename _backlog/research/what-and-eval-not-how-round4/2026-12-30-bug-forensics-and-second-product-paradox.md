---
topic: 1,243 历史缺陷法医解剖、第二软件产品悖论与 Round 3 写时返工失效模式（HEAD eb66fdcd）
intent: 以全量历史缺陷与当前仓盘面量化证据，解释为何大量缺陷持续漏出、为何验证/治理体量居高不下，以及编码代理在写代码阶段究竟错在哪里
---

# 1,243 历史缺陷法医解剖、第二软件产品悖论与写时返工失效模式

> 核验基线：`HEAD eb66fdcd`（2026-12-30）。统计全部直接解析自 `_backlog/_archived/ledger.json`（含 13 个 `epoch` 的 `parentSha` 原始提交）、`_backlog/_archived/fixed_bugs/`、`_backlog/_archived/suspended_bugs/`、`git log` 与当前工作树盘面。

---

## §1 1,243 条历史缺陷全景法医解剖

### 1.1 总账对账（水位线 `1,268`，实有缺陷卡 `1,243`）

| 桶 | 来源 | 数量 | 编号范围 / 备注 |
|---|---|---:|---|
| 压缩归档已修 | `_backlog/_archived/ledger.json`（`epoch-001..013`） | **1,139** | `BUG-001..1177`（不含挂起与空号） |
| 现有目录已修 | `_backlog/_archived/fixed_bugs/`（92 文件含 README） | **91** | `BUG-1178..1268` |
| 挂起未修 | `_backlog/_archived/suspended_bugs/`（14 文件含 README） | **13** | `BUG-320..326, 330..332, 337, 339, 748` |
| 并行预留空号 | 2026-12-16 并行子代理未落盘空洞 | **25** | `815..821, 825..826, 830..831, 834..846, 849` |
| **水位线合计** | `1,139 + 91 + 13 + 25` | **1,268** | **实有缺陷卡 `1,243` 张（零未知严重级/日期）** |

- **严重级分布**：P0 = **`65`（5.2%）**、P1 = **`657`（52.9%）**、P2 = **`521`（41.9%）**。
- **时间分布**：2026-09：`2` · 2026-10：`43` · 2026-11：`446` · 2026-12：`752`（单日峰值：12-22 `134`、12-23 `118`、12-05 `85`、11-18 `80`、12-04 `80`）。
- **13 张挂起缺陷揭示长期盲区**：`11/13` 集中在 `tools/channel/` 的 `boot-run`/`start-lock` 锁脚本竞态；第 13 张 `BUG-748`（12-09 发现的 350px Hero 裁切）在 Round 3 Wave D（`153b46a3`）**再次复发**。

### 1.2 核心发现：40.5% 的缺陷触及自造元工具与治理系统

按缺陷主路径与症状/根因归属（排除回归测试自身噪音）：

| 宏观分类 | 数量 | 占比（N=1,243） | P0 | P1 | P2 |
|---|---:|---:|---:|---:|---:|
| **纯用户产品**（`pack-client` + `pack-host-lib` + `mcp` + `pack-presets`） | **735** | **59.1%** | 45 | 465 | 225 |
| **纯自造元工具/治理**（`checks/` + `tools/` + `probes/` + `docs/` + `tests/`） | **421** | **33.9%** | 17 | 162 | 242 |
| **混合（同时触及产品与元工具/门禁）** | **83** | **6.7%** | 3 | 29 | 51 |
| 未归类（`BUG-047/060/064/070`） | 4 | 0.3% | 0 | 1 | 3 |
| **触及自造元工具/治理合计（纯 + 混合）** | **504** | **40.5%** | **20** | **191** | **293** |

细分主表面：
- **运行包与功能主面**：`pack-client` **`345`（27.8%）** · `pack-host-lib` **`292`（23.5%）** · `mcp` **`83`（6.7%）** · `pack-presets-content` **`15`（1.2%）**。
- **自造元工具/治理面**：`checks/run-gates` **`138`（11.1%）** · `checks/verify+release`（门禁与索引/台账生成器）**`107`（8.6%）** · `checks/smoke+harness` **`74`（6.0%）** · `docs/notes/backlog` 治理 **`59`（4.7%）** · `tools/channel/ops` **`33`（2.7%）** · `probes/eval` **`7`（0.6%）** · `tests/snapshots` **`3`（0.2%）**。

**分时期演变（问题并未随治理成熟而消失，反在 12-25 后抬头）**：

| 时期 | 总数 | 纯产品 | 纯元工具 | 混合 | 触及元工具占比 |
|---|---:|---:|---:|---:|---:|
| 1. 2026-09–10（奠基期） | 45 | 18 (40.0%) | 24 (53.3%) | 3 (6.7%) | **60.0%** |
| 2. 2026-11（门禁与治理爆发期） | 446 | 155 (34.8%) | 235 (52.7%) | 52 (11.7%) | **64.3%** |
| 3. 2026-12-01–13（驾驶舱 V5.5–V7） | 321 | 266 (82.9%) | 47 (14.6%) | 8 (2.5%) | **17.1%** |
| 4. 2026-12-14–25（Classics R2–R8 / MCP V2） | 397 | 276 (69.5%) | 110 (27.7%) | 11 (2.8%) | **30.5%** |
| 5. 2026-12-25 后（`BUG-1235..1268`） | 34 | 20 (58.8%) | 5 (14.7%) | 9 (26.5%) | **41.2%** |

### 1.3 九大结构根因族（多标签覆盖 vs 单主标签）

| 根因族 | 多标签命中（N=1,243） | 单主标签占比 |
|---|---:|---:|
| 1. Guard / Policy / Fail-Open / 绕过失配 | **485 (39.0%)** | 208 (16.7%) |
| 2. 自造元工具 / 门禁 / 生成器自身缺陷 | **421 (33.9%)** | *(横切宏类)* |
| 3. Regex / Markdown / 字符串 / 标题 / YAML 解析 | **390 (31.4%)** | **227 (18.3%)** |
| 4. MCP / 协议 / 流 / RPC / I/O / 大小上限 | **319 (25.7%)** | 140 (11.3%) |
| 5. UI 布局 / CSS / DOM / 打印 / 文案 / Locale | **292 (23.5%)** | 212 (17.1%) |
| 6. 异步 / 竞态 / 状态机 / React / 原子性 | **286 (23.0%)** | 134 (10.8%) |
| 7. 跨面 / Schema / 契约双份漂移 | **229 (18.4%)** | 50 (4.0%) |
| 8. 路径 / Symlink / 转义 / 相对 vs 绝对 / URL | **195 (15.7%)** | 95 (7.6%) |
| 9. 进程 / 锁 / 端口 / 子进程 / 沙箱 / 环境变量 | **146 (11.7%)** | 70 (5.6%) |

---

## §2 「第二软件产品悖论」：拆穿 `2.81×`（163,624 纯代码行）的真相

当前实测（`node --import tsx/esm tools/record/measure-seam-ratio.ts`）：
- **生产代码（`pack/src` + `mcp/src`）**：`276` 文件，`65,763` raw / **`58,217` 纯代码行**。
- **验证与工具面（`tests + mcp/tests + checks + probes + tools`）**：`722` 文件，`179,979` raw / **`163,624` 纯代码行（`2.81×`）**。
- **单独 `(tests + mcp/tests + checks) / prod`**：`665` 文件，`153,165` 纯代码行（**`2.63×`**）。

### 2.1 真相切分：产品测试其实完全健康（`1.18×`）

| 资产分层 | 纯代码行 | 相对产品代码比 | 真实性质 |
|---|---:|---:|---|
| 真正产品测试（`tests/cockpit` + `tests/pack` + `mcp/tests` + `tests/vendor` + `tests/contracts` + `tests/fixtures`） | **`68,849`** | **`1.18×`** | 健康 |
| `checks/`（`checks/lib/` 独占 `31,815` 代码行） | `46,192` | `0.79×` | 第二软件产品本体 |
| `probes/` + `tools/` | `10,459` | `0.18×` | 运维/探针/录制软件 |
| 元测试（`tests/run/` 118 文件 `26,919` + `tests/checks/` 90 文件 `11,279`） | **`38,198`** | **`0.66×`** | 测试第二软件产品 + 隐藏静态门禁 |
| JSON 治理账本（8 份核心配置文件） | `~4,580`（非代码行） | — | 人工/脚本双维护元数据 |

**超过一半（`94,775 / 163,624 = 57.9%`）的验证体量并不在保护产品行为，而是在维护一套自养的第二软件产品。** 其中 `checks/lib/`（`31,815` 代码行）混装着 4 类职责：离线审计与读会话核 `~7.3k`（`23%`）、AI 评测/复盘/通道自动化 `~10.7k`（`34%`）、冒烟/回放夹具 `~6.0k`（`19%`）、以及仓治理/CI 元测试/门禁自测 `~7.8k`（`24%`）。

### 2.2 隐藏门禁、CI 多重空转与 97% 死重账本

1. **门禁数量假象**：Wave 1 将 [verify.ts](../../../checks/verify/verify.ts) 从 `68` 压到 **`45` 道**（分类实测：**22 道真不变量/安全/打包边界、19 道文档/散文/元治理、4 道冗余/脆规则**——`docs-reference-fresh` 重复 `pnpm docs:check`、`pack-lint` 重复 `pnpm lint`、`port-exclusive` 与 `dev-parity` 正则脆弱）。但 **`tests/checks/`（90 文件）里仍藏着 `74` 道活仓静态门禁**（`19` 纯静态 + `55` 混合，每次 `pnpm test` 必跑）！仅 CI 工作流 YAML 自测子系统（`ci-workflow.ts` 536L + 5 份测试 + `record-ci-oracle.ts` + fixture）就耗费 **`1,944` 行代码**。
2. **PR CI 明显多重空转**（`.github/workflows/ci.yml`）：
   - `tsconfig.scripts.json` 类型检查跑 **3 遍**（`scripts-typecheck.test.ts` 内 2 次 `ts.createProgram` + `pnpm typecheck`）；
   - `oxlint`（`.oxlintrc.staged.json`）跑 **2 遍**（`verify` 的 `pack-lint` + `pnpm lint`）；
   - `docs:check` 与 `verify` 的 `docs-reference-fresh` 重复跑 **2 遍**；
   - `pnpm build` 在 `keyless` 与 `typecheck` 两个 job 各跑 **2 遍**。
3. **97% 死重重定向账本与反减法暗锁**：
   - `checks/test-path-redirects.json`（`988L` / `198` 条）与 `checks/waiver-metadata.json`（`246L`）逐条配对：`37/198 (18.7%)` 全仓零引用、`155/198 (78.3%)` 仅出现于归档或 `notes/implemented/`，仅 `6/198 (3.0%)` 见于其他文档（且 `md-links` 已跳过 `notes/archived/`/`_backlog/_archived/` 并禁活文档使用重定向）。这对账本的**唯一存在理由**是 [a-docs.ts](../../../checks/verify/gates/a-docs.ts) 扫描历史 `notes/implemented/` 的反引号路径——且该文件第 **344 行**还硬编码了 **`if (stats.noteCount < 50)` 防空语料底线**，构成直接阻拦 Note 减法归档的反减法暗锁！
   - `docs/reference/alignment-ledger.json`（`1,373L` / `145` 条 vendor 源）：L0 门禁早已退役，自标 `ownsTruncated: true`，当前 **0 个门禁/测试消费方**。
   - **2026-12 git 变更榜 Top 10** 实测被官僚生成物与索引霸榜：`_dist/安装手册.md` (161)、`tests/INDEX.generated.md` (140)、`_backlog/bugs/README.md` (99)、`checks/README.md` (97)、`asset-ledger` (95)、`guard-ledger` (87)、`_backlog/issues/README.md` (84)、`_backlog/_archived/settled_issues/README.md` (75)、`_backlog/research/README.md` (73)、`_backlog/_archived/fixed_bugs/README.md` (73)——直到 Wave A–D 才把 `asset-ledger`/`guard-ledger` 退役。

---

## §3 「下笔改代码思路没做对」：`BUG-1235..1268` 与 Round 3 `25.9%` 返工解剖

### 3.1 Round 3 自身 54 笔提交中的 14 笔（25.9%）返工修复

| 波次 | 返工 / 审查修复提交 | 漏出到波次后审查或真测的 Blocker / Major |
|---|---|---|
| **Wave A** | `82862450` (19 文件) | **1B / 10M**：`bundle-bind`/`research-projection`/`research-turn`/`node-gate-session-gates` 盲区（未感知新窄写工具）；`status-scan` 重复工具集合；`claims_submit` 对损坏文件 fail-open、可覆写已冻结且有 verdict 轮次、回滚留空目录；`protocol_commit` 允许静默删 `deviations[]`；`guards/policy.ts` 漏 `finalRef` 对齐；`content-integrity` 被 JSON URL 与 `${...}` 绕过；`pack-manifest.ts` 注释泄 dev 路径。 |
| **Wave B** | `d024af6e` (16 文件) | **0B / 11M** + 真浏览器命中：`run-session-store` 晚到 `runSource` 未重算 trust、`updateRunSource(undefined)` 冲掉活跃源（实测 `face=unknown`）、混淆瞬态失败与 `receiptConfirmedAbsent`；`useStatusFeed.retry()` 漏 `retryJournal`；`evidence-tool` 缺双写回滚且与 `evidence-audit` 分叉 `lensScopeIssueOf`；`session-log/title-fallback` 丢 `surfaceOp`；`useOperationQueue` 重复 ref 漏清 timeout；`type-escape-ledger` 漏 `T[]`/`[T]`/`static`/块遮蔽；`module-entrypoint-graph` 误剥 `lib/`。 |
| **Wave C** | `cc150e7e` (15 文件) | **0B / 3M**：`data-plane-invariants.spec.ts` AST 漏 `window`/`globalThis`/`self.localStorage` 与括号访问；`defaults-panel-confirm.spec.ts` 迁移时丢了 `BUG-454` portal 行为覆盖；`team-preflight.e2e.ts` 仍残留 `BUG-1266` 已修的 32 MiB zstd 上限；`client-load` 误剪实时 `evMatch` 对账。 |
| **Wave D** | `153b46a3` (25f) + `20ca6424` + `9d39cc08` + `d944d8bb` + `d860c368` + `b83a7257` | **2B / 9M + 5 笔后续真测修复**：`eval-ai` 将 `evidence_write_card` 的合法 `provenance/*.json` 误标 `Mb=1`、`harness-dev-context` 致 4/12 越界读判分器；`reader-gate-core` 丢链接锚文本与代码围栏；`freeze-tool` 空 `freezeCallId` 未 fail-closed；`freezeCallId`/`readableSha256` 产出后未接入 `run-receipt`/`run-accept`；`styles.ts` 350px Hero 裁切（`BUG-748` 复发）；`96` 卡大 bundle live 水合竞态。 |

### 3.2 六大写时结构失效模式（与 `BUG-1235..1268` 完全同源）

1. **孤岛改生产者，缺跨面消费者扇出**（`BUG-1235..1268` 中 `11/34 = 32.4%`）：改一个领域概念（`RESEARCH_WRITE_TOOLS`、`freezeCallId`、`lensScopeIssueOf`、`ReadinessBinding`、zstd 32 MiB 上限），只改 1–2 个显眼调用点，漏掉 3–5 个下游消费者（离线审计 / MCP / Client / smoke）。原因 = **没有跨面差分一致性 Oracle 联测同 bundle**，也没有改领域名词前的全仓消费者清点纪律。
2. **补丁堆叠单测，缺属性模糊与故障注入**：全仓 `tests/` **`1,326 / 3,478 (38.1%)`** 的 `test()` 标题以 `BUG-xxx` / `EXP-xxx` 命名（`final-studio-views.spec.ts` 达 `2,929L`，`method-library-queue.spec.ts` 与 `host-session-titles.spec.ts` 为 `100%` BUG 补丁），仅 **4 份**小型 PBT 文件！大量单测是「照着旧 bug 写的静态例子」，而不是对路径/symlink/编码/否定词/并发转移做性质驱动检验。
3. **正常路径隧道视野与非原子多写**（`BUG-1249/1251/1252/1255/1256` 及 Wave A/B/D 返工）：写 2+ 文件 Host 工具或有状态 Store 时，只写顺风路径，反复漏掉损坏输入 fail-closed、写 #1/#2 失败回滚、旧派生文件清理、`undefined` 覆盖防护与 `retry()` 全量重置。
4. **首稿正则 / AST 边角盲区**：手写正则/AST 拦截器只测 2–3 个顺风样本，遇 `window.localStorage`、`T[]`、大小写 `file://`、JSON 内 URL、`${...}`、围栏代码块或裸 `非` 否定立刻穿透或假红。
5. **评测器与夹具自污染（确认偏误）**：新增评测器先靠 Mock/极小夹具自证，未先跑 1 题真实边界金丝雀，导致 `provenance/*.json` 误判、禁词表误伤 `tr-02`、沙箱泄露仓根路径让真模型偷看判分器。
6. **批后集中验真与真环境盲区**：`/goal` 期间连续堆叠 6–15 个切片仅跑窄单测 + L0，将双轴审查、`shipped-surface`、`client-load` 与真模型探针拖到波次末；叠加 **JSDOM 禁用 CSS Modules 哈希**（`vitest.config.ts` `classNameStrategy: 'non-scoped'`，故完全看不见 `BUG-1259` 的 `.tabBody` 死选择器与 350px Hero 裁切）以及 **`10/29` 独立冒烟为 `dev-only`**（含 `cockpit-locale.entry.ts` 与 `cli-exit.e2e.ts` 仅 nightly），直到真实运行或探索才暴雷。

### 3.3 Wave C1 之后仍漏网的脆源码/散文正则测试

- [hitl-answer-custom-order.test.ts](../../../tests/checks/repo/hitl-answer-custom-order.test.ts)（31L）：直接断言 `SOURCE.indexOf(...)` 顺序与中文文案 `/拒绝提交/`；
- [navigability-contract.test.ts](../../../tests/checks/repo/navigability-contract.test.ts)（179L）：锁死 `docs/testing.md` 具体中文小节标题与散文原句 `'穷举矩阵不是目标'`；
- [probe-collateral-wiring.spec.ts](../../../tests/run/probes/probe-collateral-wiring.spec.ts)（27L）：用正则扫 `probes/behavior/*.ts` 源码中的函数调用字符串；
- [port-reclaim.spec.ts](../../../tests/run/harness/port-reclaim.spec.ts)（329L）：含 `15` 处 `readFileSync` 抓取 `checks/lib/` 与 `tools/` 源码文本。
