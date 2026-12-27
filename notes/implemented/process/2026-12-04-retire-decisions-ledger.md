# Agent Note: 彻底退役决策台账，回归 DSH 原生二层 SSOT（one home per fact）

Status: implemented

## Problem

在 [ADR 脉络与 DSH 原生 SSOT Note](../../archived/process/2026-12-04-adr-lineage-dsh-native-ssot.md) 落地活合同原地挂链、`notes/rejected/` 对称入链门禁与仓根 `.rgignore` 屏蔽 `notes/archived/` 后，仍保留的 `docs/decisions.md` 沦为夹在「活合同」与「`notes/` 正本」之间的夹生中间层，产生四重长期结构矛盾：

1. **违反 `vendor/dsh` 的 `one home per fact` 根本原则**：实盘盘点全部 62 条活跃 D 号，无一条承载独占事实——每条都已有活合同或活跃 Note 承接；继续维护一张手写中央路由表，本质仍是上游明确否决的第二套手工索引（`vendor/dsh/.agents/notes/archived/process/2026-07-19-remove-generated-agent-note-index.md`）。
2. **制造两跳割裂与双轨心智**：此前 26 篇核心活跃 Note 仅挂在原 `docs/decisions.md` 而未直链进所属合同页（如 `docs/architecture.md` 同一句内一侧直链 Note、另一侧两跳绕路 `#d30/#d31`）；同时「旧决定有 D 号、新决定不发 D 号」的规则会导致该表长期腐烂为“早期决定博物馆”，误导冷启动读者以为全仓红线都在表内。
3. **两难增长死结**：若停发新 D 号，台账迅速失真；若继续发 D 号，最终仍会撞破体量阈值，被迫拆成已明确否决的平行目录 `docs/decisions/<domain>.md`。
4. **不对称的维护税**：为维系这张表，仓库背负了专属 L0 门禁 `doc-drefs`、近 400 行专属测试 `tests/checks/repo/decisions-now.test.mjs`、`checks/archived-note-pointers.json` 内 10 条仅由它产生的历史指针，以及多处入口与门禁特判；而 4 倍规模的上游 `vendor/dsh` 在无 `decisions.md` 下以纯二层架构稳定运行。

## Decision

彻底退役 `docs/decisions.md` 及其专属门禁/测试，全仓严格收敛为与 `vendor/dsh/docs/AGENTS.md`（*one home per fact*）完全同构的**纯二层 SSOT 架构**：

1. **纯二层一处家（零中央手写决策索引）**：
   - **活合同与指南（[docs/architecture.md](../../../docs/architecture.md)、[docs/testing.md](../../../docs/testing.md)、[docs/policy.md](../../../docs/policy.md)、`docs/contracts/*.md`、`docs/guides/*.md`）**：唯一拥有当前行为、不变量与边界，并在规则落点处以 1 跳相对链接原地挂靠本域核心 `notes/implemented/` 与全部活跃 `notes/rejected/`（绝不复述备选推理正文）；
   - **活跃 Notes（`notes/{proposed,implemented,rejected}/<class>/*.md`）**：唯一 ADR 正本（动机、决策、输掉的方案、重启条件与实跑验证）；历史冻结层 `notes/archived/` 由仓根 [.rgignore](../../../.rgignore) 屏蔽于默认检索之外。
2. **存量 1 跳收口与全仓「ADR 二步找法」**：
   - 将此前仅通过原台账间接引用的全部 26 篇活跃 `implemented` Note 原地内联进各自所属合同页（[docs/architecture.md](../../../docs/architecture.md)、[docs/testing.md](../../../docs/testing.md)、[docs/policy.md](../../../docs/policy.md)、[docs/AGENTS.md](../../../docs/AGENTS.md)、`docs/contracts/{presets,roles,methodology-mapping,client-ui,run-forms,release}.md`、[docs/guides/run-ops.md](../../../docs/guides/run-ops.md) 与 [snapshots/README.md](../../../snapshots/README.md)），并把活文档、39 篇活跃 Note（37 篇 `implemented` + 2 篇 `rejected`）、3 份 `notes/` 目录入口、5 份开发技能与活跃 `_backlog/` 中的台账链接全部替换为 1 跳直链或语义引用；
   - 全仓常驻入口（根 [AGENTS.md](../../../AGENTS.md)、[docs/README.md](../../../docs/README.md)、[docs/AGENTS.md](../../../docs/AGENTS.md)、[docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md)、[_backlog/AGENTS.md](../../../_backlog/AGENTS.md)、[notes/AGENTS.md](../../AGENTS.md)）统一为**二步找法**：① 读受影响域活合同页（原地 1 跳见域内 `implemented/` 与 `rejected/`）；② 扫 `notes/rejected/` 目录树 + 默认搜索活跃 `notes/`。
3. **干净退役与历史考古兜底**：
   - 删除 `docs/decisions.md` 与 `tests/checks/repo/decisions-now.test.mjs`，退役 L0 门禁 `doc-drefs`（同步清理 `checks/verify/{context,verify,gates/a-docs,gates/f-repo}.mjs`、`checks/lib/harness/{gates-cases,change-scope-route}.mjs`、`checks/lib/repo/note-owner.ts`、`.github/CODEOWNERS` 及对应单测/台账生成物）；
   - 将原 `tests/checks/repo/decisions-now.test.mjs` 中具有独立价值的测试制度词守卫（`docs/testing.md` 四车道与三环四账五关词表）迁入 [tests/checks/repo/docs-consistency.test.ts](../../../tests/checks/repo/docs-consistency.test.ts)，并新增 `docs/decisions.md` 缺席断言与常驻入口禁回流守卫；
   - 将退役前的 `D1–D65` 台账完整快照冻结封存至 [2026-12-04-decisions-ledger-retired.md](../../archived/process/2026-12-04-decisions-ledger-retired.md)（不进入默认检索、免出链维护税），同时将已完整被取代的旧 D56 台账纯路由化 Note 归档冻结至 `notes/archived/process/2026-11-14-decisions-routing-ledger.md`（其「一处事实一个家：合同管现在、Note 管理由、不写散文倾倒墙」核心原则由 [docs/AGENTS.md](../../../docs/AGENTS.md) 与本篇完整吸收）；
   - 在 [checks/test-path-redirects.json](../../../checks/test-path-redirects.json) 追加 `docs/decisions.md`、`tests/checks/repo/decisions-now.test.mjs` 与旧 D56 Note 三条搬家重定向，保证 `_backlog/_archived/` 与 `notes/archived/` 内全部历史链接零修改持续可解析；同步拆除 [checks/archived-note-pointers.json](../../../checks/archived-note-pointers.json) 中原 10 条 `docs/decisions.md` 指针，仅保留本篇指向冻结快照的 1 条历史考古指针。

## 判据形状

1. **二步 ADR 找法与台账防回流守卫（[tests/checks/repo/docs-consistency.test.ts](../../../tests/checks/repo/docs-consistency.test.ts)）**
   - 权威事实：盘上 `docs/decisions.md` 缺席 + [.rgignore](../../../.rgignore)、[AGENTS.md](../../../AGENTS.md)、[docs/README.md](../../../docs/README.md)、[_backlog/AGENTS.md](../../../_backlog/AGENTS.md)、[notes/AGENTS.md](../../AGENTS.md) 区段文本。
   - 坏输入：重新建回 `docs/decisions.md`、常驻入口残留已退役的 `decisions.md` 找法引用、`.rgignore` 漏排或误整树屏蔽 `notes/`、任一入口漏合同挂链或 `notes/rejected/` 指针 → 判红。
   - 反证：同文件合成变异矩阵逐一注入上述坏输入均独立报红。
2. **`note-owner` 严格域合同入链（[checks/lib/repo/note-owner.ts](../../../checks/lib/repo/note-owner.ts)）**
   - 权威事实：`IMPL_OWNER_TARGET` 与 `REJECTED_LIVE_DOC` 不再包含已退役的 `docs/decisions.md`，活跃 `rejected` Note 必须被真实活合同/指南页直接入链。
   - 坏输入：仅被假定 `docs/decisions.md` 入链的 `rejected` Note → 在 [tests/checks/repo/note-owner.test.ts](../../../tests/checks/repo/note-owner.test.ts) 明确判红。

## Alternatives considered

**永久冻结 `docs/decisions.md` 为只读历史表（不再发 D66）**：被否决。活目录 `docs/` 下的顶层文件对冷启动读者自带「现行权威」心智预期；一张停留在早期编号的“历史表”既会误导后续维护者漏读新决定，又仍须背负活文档链接与同步成本。将历史编号对照沉入 `notes/archived/` 冻结快照（由 `.rgignore` 隔离、仅考古按需查）才是真正的一处家。

**在活跃毕业 Note 中内嵌完整 65 行 `D1–D65` 活链接总表**：被否决。活跃 `notes/implemented/` 受 `md-links` 与 `doc-paths` 约束，在活跃 Note 里放一张 65 行路由表等于换个文件名重建第二套中央索引，未来任意合同/Note 移动仍会逼迫持续维护这张表。

**同步清扫 `packages/deep-research-pack/` 内的裸文本 `D#` 标注（含模型可见 `content/manual.md`）**：暂不纳入本变更。实测 `packages/` 内对 `docs/decisions.md` 有零条 Markdown 链接，仅存 97 行裸文本标注（含受 `snapshot-replay` B 层逐字节钉住的 `content/manual.md`）；本次保持产品包零改动以避免无谓的模型可见面重录，裸标注留待后续模型可见变更窗口顺手清理。

## Verification

- **生成物、封存与基线刷新**：执行 `node tools/record/record-archive-seal.ts --write`（178 篇归档封存）、`pnpm docs:gen`、`node tools/record/render-test-index.ts`（零 diff，因已删测试无 `checks/lib/` 依赖）、`node tools/record/record-asset-ledger.ts`（328 项资产）、`node tools/record/record-skill-golden.ts`（27 份 `SKILL.md`）、`node tools/test/checkjs-baseline.mjs --lower`（`660 → 599`）。
- **L0 门禁、回归、类型与静态检查**：`pnpm verify`（61/61 PASS）、`pnpm docs:check`（up to date）、`pnpm test`（spec 与 checks 全绿，0 fail / 0 skipped）、`pnpm lint`（oxlint 0 warnings / 0 errors）、`pnpm typecheck`（`tsc -b packages/deep-research-pack` + `tsconfig.scripts.json` 通过）、`pnpm release:check`（OK）。
- **定向门禁自测（`gates.e2e`）**：`node checks/smoke/gates.e2e.ts --gate=note-owner,md-links,entry-chain,archived-note-pointer,doc-paths,gate-ledger-sync` 全绿（27 个注入负控 + 2 个对照）。
- **真模型入口链探针与独立上下文对抗自审**：先红后绿补齐 [direct-authorization-boundary.mjs](../../../checks/lib/probes/direct-authorization-boundary.ts) 对 `docs/guides/dev-loop.md §0` 原文措辞（「直接实施」「不重复询问是否开始/继续」）与「否 / 普遍…前置」的词面召回后，实跑 `source tools/env.sh && node probes/behavior/entry-chain-probe.ts`（会话 `session-13fe939d-7182-4293-b831-54a520064830`）三问 ALL PASS；独立上下文子代理对抗自审（`reviewing-a-delivery` + `archiving-a-note` 对账）检出的 3 项 blocker 与 3 项建议已全部落地复验。
- **未运行项**：`packages/deep-research-pack/` 零改动，未运行 L1/L2 真模型/浏览器/安装全量套件（`preset.e2e` / `snapshot-replay.entry` / `client-load.entry` / `lifecycle.entry` / 全量 `gates.e2e`）。

## Consequences

- **所得**：全仓彻底消除中央手工决策索引与其维护税——删除 `docs/decisions.md`、退役 `doc-drefs` 门禁与 389 行 `decisions-now.test.mjs`、`checks/archived-note-pointers.json` 净减 9 条历史指针、删除 `decisions-now.test.mjs` 去除 13 条测试 checkJs 诊断并随 `--lower` 同批收口存量将 `checks/checkjs-baseline.json` 降至 `599`（`660 → 599`）、根 `AGENTS.md` 与 `docs/README.md` 释放常驻预算余量，且此前 26 篇 2 跳 Note 全部变为合同页 1 跳直达。
- **代价**：失去 `D17`/`D40`/`D60` 类数字短码作为新决定的日常口头代号，改用可读语义名 + 合同/Note 相对链接；历史提交与归档卡中的旧 `D1–D65` 编号通过冻结快照 [2026-12-04-decisions-ledger-retired.md](../../archived/process/2026-12-04-decisions-ledger-retired.md) 保留完整可查性。
- **边界**：`packages/deep-research-pack/` 内散文/注释中的历史裸 `D#` 字样未在本次触动（零链接、零门禁依赖），后续随模型可见面窗口自然清理。

## Related

- 部分取代 [ADR 脉络、全仓统一找法与 DSH 原生 SSOT Note](../../archived/process/2026-12-04-adr-lineage-dsh-native-ssot.md)（保留其 `.rgignore`、`rejected/` 对称入链与 `_backlog` 四出口负知识闭环，退役其中保留 `docs/decisions.md` 过渡表的分支）
- 冻结历史考古对照：[退役决策台账快照（D1–D65）](../../archived/process/2026-12-04-decisions-ledger-retired.md)
- 承载契约与守卫：[docs/AGENTS.md](../../../docs/AGENTS.md) · [docs/README.md](../../../docs/README.md) · [AGENTS.md](../../../AGENTS.md) · [notes/AGENTS.md](../../AGENTS.md) · [docs-consistency.test.mjs](../../../tests/checks/repo/docs-consistency.test.ts) · [note-owner.mjs](../../../checks/lib/repo/note-owner.ts)
