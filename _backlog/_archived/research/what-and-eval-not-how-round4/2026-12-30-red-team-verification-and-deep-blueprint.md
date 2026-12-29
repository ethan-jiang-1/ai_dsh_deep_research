---
topic: Pass-2 四路红队核验与可执行深化蓝图（HEAD eb66fdcd）
intent: 在 promote issue 与启动 /goal 前，以源码、构建产物与真实大 run 原件对 Pass-1 提案做对抗核验，排除事实勘误与 9 处施工暗雷并给出逐文件切割清单
---

# Pass-2 四路红队核验与可执行深化蓝图

> 核验基线：`HEAD eb66fdcd`（2026-12-30）。本页是四路并行红队核验（Track A 运行态工件与 F1/F2、Track B Wave F 打包与深模块、Track C Wave G/H 精确切割、Track D 真实大 run 认知根因与 Eval v4）的汇总正本；**凡与 Pass-1 初稿冲突处，一律以本页源码实证为准。**

---

## §1 红队纠偏总表（1 处事实勘误 + 9 处施工暗雷）

### 事实勘误

- **Pass-1 称 `packages/deep-research-pack/src/` 「零 Zod」有误**：[method-library-commands.ts](../../../packages/deep-research-pack/src/lib/method-library/method-library-commands.ts) 第 3 行已 `import { z } from 'zod'`，并打包进 `packages/deep-research-pack/lib/method-library-tool.js`（未压缩 `206.5 KB`，其中 Zod v4 约占 `170–185 KB`）。

### 9 处差点踩炸的施工暗雷与安全修正

| # | 暗雷（若按 Pass-1 朴素施工会怎样） | 一手源码 / 产物证据 | 修正后的安全方案 |
|---|---|---|---|
| **1** | **向 `review-readiness.ts` / `final-target.ts` 引入 Zod → 撑爆 `lib/client.js`** | 实测 `packages/deep-research-pack/lib/client.js` 当前 **`1,902 KB` / 47,178 行**（含 `58` 份 `src/lib/**`），两文件均已打入浏览器半边；加 Zod 会新增 `~170–200 KB`（`>2.1 MB`） | 仅对 **Host 独占**的 `protocol-schema.ts`、`verdicts-schema.ts` 迁 Zod（`+0 KB` 到 `client.js`，与 `method-library-tool` 共享 chunk）；保留 `parseReadinessDeclaration` 与 `decodeDeliveredReceipt` 手写硬化核 |
| **2** | **`yaml@2.9.1` 在 Node Host 构建直接炸 `pack-deps` 与 `pack.e2e`** | 上游 `vendor/dsh/packages/credentials/credentials-local/src/index.ts` 用 `yaml`（`parseDocument(text, { prettyErrors: true, uniqueKeys: true })`）；但 `yaml@2.9.1` Node CJS 含裸 `require('process')`/`require('buffer')`（缺 `node:` 前缀），实测被 `pack-deps.ts` 拦红 | `packages/deep-research-pack/package.json#devDependencies` 补 `"yaml": "2.9.1"`；[tsdown.config.ts](../../../packages/deep-research-pack/tsdown.config.ts) host 配置加 **`nodeProtocol: true`**（已核实 `tsdown@0.22.2` 支持），`attachDebugInfo: 'none'` 提至 `shared`；严禁 `.d.ts` 泄露任何 `zod`/`yaml` 类型 |
| **3** | **`readinessOfSources` 直接跳过 `review.md` → 制造 `BUG-1254` 裂脑洞** | `readiness.json` v3 仅签 `finalSha256` 未签 `review.md`；且 `guards/policy.ts`（`CRITIC_ALLOWED_BUNDLE_REL_RE`）允许 Critic 提交 PASS 后继续改 `review.md`，同时 `verdictAnalysisOf` 还有 6 处其他调用方 | 先在 `readiness.json` 增绑 **`reviewSha256`**（提交时经 `BUG-1254` 核验后签 `review.md` 原始字节）；读路径仅在 `reviewSha256` 匹配时跳过 220L 散文解析；`verdictAnalysisOf` 迁入冻结内部模块供提交期与历史包兼容 |
| **4** | **删掉 `plan.md` 表格 → 弄坏驾驶舱并令 `protocol-audit` 静默假绿** | [status-state.ts](../../../packages/deep-research-pack/src/client/research-status/status-state.ts) 第 198 行对无表触发 `statusPlanInvalid` 告警；`ResearchGraphTab` 与 `@` 补全依赖 `planIndex`；[protocol-audit-core.ts](../../../checks/lib/gates/protocol-audit-core.ts) 无表时 `nodes=[]` 会令 `0 <= nodes_max` 静默假绿，缺 `protocol: vN` 则报红 | 利用 [plan-core.ts](../../../packages/deep-research-pack/src/lib/plan/plan-core.ts) 第 195–198 行**原生已支持 `>=2` 列子集**的特性：将 `plan.md` 由 12 列瘦身为 **6 列极简表**（`id | kind | question | owner_role | deps | task_id`）+ `图版本`/`protocol: vN`，仅退役零 UI/MCP 消费且频造漂移的 **`budget` 列**与 **`## 剩余工作` 表** |
| **5** | **直接封锁 `evidence`/`leads`/`findings` 裸写 → 触发 6 处 P0 死锁** | ① `evidence_write_card` 写不出缺口卡（如 `drt_cn-us-table-tennis/evidence/t1-academic.md` 0 引文无 URL）；② `overwrite: true` 跨会话 R2/R3 改卡撞 `[EV_UNFETCHED_SOURCE_URL]`，且 [evidence-tool.ts](../../../packages/deep-research-pack/src/evidence-tool.ts) 第 271–272 行覆盖 HTTP 卡会**静默删掉**既有 `provenance/*.json`；③ [lens-fanout.js](../../../packages/deep-research-pack/content/waves/lens-fanout.js) 第 75 行未提 `evidence_write_card`；④ `leads_commit_index` 全文覆写 + 本会话 URL 校验会锁死多 Scout 分工（如 `sh-biopharma` `scout-1` T1/T3 vs `scout-2` T2/T4）并清空 `## 覆盖记录` 外 6 个合法节；⑤ `findings_commit_index` 将 `note` 压成单行、清空 `## 视角覆盖`/`## 盲区处置`（`m8` 无法闭环）且未自检 `lens_gaps`；⑥ `research-worker` 挂 `lead-mapping` 却未挂 `leads_commit_index` | **先升级 3 支工具再锁裸写**（保留 `_failed.md` 豁免）：`evidence_write_card` 补 `kind: 'gap'` 与同 `source_url` 跨轮修订/保 provenance；`lens-fanout.js` 同步改用窄工具；`leads_commit_index` 补 `mode: 'merge'` 与多节保留；`findings_commit_index` 支持多行 `note`/`extra_sections` 并自动校验 `lens_gaps` |
| **6** | **放宽门 C 若不同步改 3 处 → `BUG-468` 静默失灵 + 英文冻结自拒** | ① [readable-schema.ts](../../../packages/deep-research-pack/src/lib/run/readable-schema.ts) 第 84 行 `sectionBodyOf(readerText, '结论')` 在自定义标题（如 `## 先给结论`）与英文报告上返回 `''`，令 `criticalRelapseIssues` 静默失效；且引号与绝对词正则仅认中文；② [freeze-tool.ts](../../../packages/deep-research-pack/src/host/research-tools/freeze-tool.ts) 第 18 行 `CANONICAL_HEADER_POINTER_RE` 仅改写中文 `对应 canonical: final.md`，英文指针会冻结自拒；③ `4,500` 非空白字符对英文仅约 750–850 词 | 同步重构：`criticalRelapseIssues` 改用「中英摘要节 ∪ 首 H2 节 ∪ 前 40 非空正文行」并支持 ASCII `"..."` 引号与英文绝对词；`CANONICAL_HEADER_POINTER_RE` 支持双语；篇幅上限按语言区分 |
| **7** | **误认 `lib/run/run-*.ts` 为深入口，或误扩 `src/client/index.ts`** | `run-{bundle,delivery,client}.ts` 实为 `export *` 假 barrel（未过 Deletion Test）；[export-shape.spec.ts](../../../tests/pack/contract/export-shape.spec.ts) 第 75–82 行锁死 `src/client/index.ts` 只导 `{ inject, apply }`（禁塞测试助手） | 重构真 6 大深模块并移除假 barrel；Gate #45（`module-entrypoint-graph.ts`）已天然扫 `src/client/<domain>/internal/`，无需改门禁 |
| **8** | **误判 `md-links` 的 65 条重定向与归档 Note 禁止规则** | 实测 `md-links` 的 **65/65 条**重定向命中 **100% 在已豁免的 `_backlog/_archived/` 冻结卡**（`nonFrozen = 0`）；`doc-paths` **31/31 条**全在 16 篇旧 Note 指向已删脚本；**无任何门禁禁止活 `docs/` 链向 `notes/archived/`**，仅 3 篇 Note 被 [root-layout.ts](../../../checks/lib/repo/root-layout.ts) 第 165–167 行强锁 + 1 篇 `run-bundle-charter.md` 被测试解析；归档须 `git mv`（[write-boundary.ts](../../../checks/lib/harness/write-boundary.ts)）+ `record-archive-seal.ts --write` | 删 `test-path-redirects.json`/`waiver-metadata.json` 对活文档 **0 破坏**；同步解除/调整 **6 处反减法底线**（`a-docs.ts:344` `noteCount<50`、[f-repo.ts](../../../checks/verify/gates/f-repo.ts) 第 298 行 `probe<20`、`scripts-typecheck` `MIN_SCRIPT_FILES=240`、`test-lanes` `CHECK_TESTS>=15`、`pack-mirror`、`test-surface`） |
| **9** | **误删 4 处非 ES 导入 `checks/lib/` 文件与 `registry.json` 消费者** | `json-ratchet-index.ts`（`pre-commit`）、`profile-rebuild-decision.ts`（`boot-run-body.sh`）、`replay-network-offline*.cjs`（`--require`）、`llm-stream-tee-core.ts`（CJS `require`），以及 `smoke-lane.ts`/`registry.json`（`checks/test/run-lane.ts`） | 从 Wave G/H 删除清单中显式排除 |

---

## §2 智能体研究质量的真正认知根因与三大缺失工具（Track D 实证）

### 2.1 三场真实大 run 全量审查项分账（`claim-verdict` 100% 实质 vs Report Critic 56.3% 内耗）

| 真实运行包 | `claim-verdict` 实质命中 | Report Critic 可观察项 | (A) 实质研究错误 | (B) 半改/多文件同步漂移 | (C) 纯公文记账 | B+C 内耗占比 | R2→R3 第三轮直接诱因 |
|---|---:|---:|---:|---:|---:|---:|---|
| `drt_cn-us-table-tennis`（40 卡） | **4/4 (100%)** | `45` | `19` (42.2%) | `12` (26.7%) | `14` (31.1%) | **57.8%** | 4/5 阻塞项为 B+C |
| `drt_sh-biopharma-aiagents`（96 卡） | **5/5 (100%)** | `17` | `6` (35.3%) | `6` (35.3%) | `5` (29.4%) | **64.7%** | **100% B**（`final.md:110` 漏 1 个 `[来源:]`） |
| `drt_thermo-fisher`（88 卡） | **5/5 (100%)** | `18` | `10` (55.6%) | `6` (33.3%) | `2` (11.1%) | **44.4%** | **100% B**（卡片未同步 `verdicts-r3` C6） |
| **三大 run 合计** | **14/14 (100%)** | **`80`** | **`35` (43.8%)** | **`24` (30.0%)** | **`21` (26.3%)** | **`45/80` (56.3%)** | **3/3 场 R3 全耗在 B+C** |
| *对照：`drt_dsh-0.3.0-projection-api`（2 卡）* | n/a | `6` | `1` (16.7%) | `1` (16.7%) | `4` (66.7%) | **83.3%** | `review.md` 为正文 **3.9×** |

### 2.2 公文过载反噬：穿透 3 轮 Critic 进入终稿的真认知灾难

- **`table-tennis` v1 被拒真因**：`question.md` 第 57 行原话直指 6 节模板害处——`「读者版又写成六节要点，像摘要而不像文章」`，且仅 16 张卡、盲信「美国参与基数远大于中国」假前提。
- **v2 经 3 轮 Critic 仍漏入终稿的硬错**：
  - `final/v1.md:120`：把 5–8 年累计 Schedule I 拨款写成 **`「2024 年滑雪拿 3218 万、田径 2097 万、体操 2040 万」`**（**5–8 倍跨年时间分母通胀**）；
  - `final/v1.md:262–265`：残留 v1 僵尸 `§七`（12 月 10 日交付却要求「等 2026 年 6 月」「拿 USATT 990 和 NCAA 官方说明」，其实早已抓入 `evidence/`！）；
  - `evidence/o1-output.md:675–680` 单卡连犯 3 个计数/不等式错误（4 个日本女单写成 `3`、11 个名次写成 `10`、`Amy Wang #46` 判成前 50 之外）；`evidence/u1-us-system-usopc-grants-funder.md` 明写「不得相加」却将两行相加算出 `1/7–1/10`（真实为 `1/17.8`–`1/11.2`）。

### 2.3 8 支核心运行技能留/砍定性 + 3 支缺失的确定性认知工具

- **保留并打磨**：`claim-verdict`（~90% 精华，补清晰 `partially_supported` vs `unsupported` vs `unverifiable` 四分类边界）、`research-brief` 5-打法表（补立项**假前提审计**）、`adversarial-review` 三线 + `evidence`↔`findings` diff 狩猎（补定量与跨节一致性核查）、`evidence-extraction`（补 403/JS/PDF 访问墙阶梯与「截断 ≠ 未披露」）。
- **砍掉 60–85% 过程 HOW**：`synthesis`、`research-brief` UI 序列化、`research-planning` 12 列 DAG、`team-assembly` DSH 0.2.2  plumbing、`reader-final` 6 中文 H2 硬模板、`adversarial-review §4b/§5`。
- **3 支缺失的确定性认知工具（散文永远治不好的硬伤）**：
  1. **`research_calc`**（零审批纯 TS 计算 Seam）：比例/份额求和偏离 `99%–101%` 自动告警、排名阈值与列表计数（`count(ranks <= 50)`）、日期差核对、精确字数/行数统计；
  2. **`bundle_preflight`**（Critic 前一键确定性体检）：句末 `[来源:]` 与对应证据卡数字/实体锚点绑定、`final`/`readable`/`findings`/`claims` 跨文件漂移、过去日期与已抓取文档僵尸 TODO 扫描、从 `evidence/*.md` 自动生成 `topic × lens` 覆盖矩阵；
  3. **`render_report_html`**（从冻结 Markdown/`brief.json` 确定性生成零 JS 静态 HTML 并接入 `present` 合法通道），同时**硬拦 Critic PASS 前提前写 `final/readable.md` 与 `final/*.html`**（消除 3/3 大 run 的前置派生漂移源）。

### 2.4 Eval v4 硬题蓝图（7+1 题，直采自真实 run 失败，打破天花板）

目标：5 行 `schema-only` 提示词 **`<50%`**，真研究纪律 + 确定性工具 **`>85%`**：

- `v4-syn-01`（Synthesis）：8 卡含 `table-tennis` 计数/排名错（`4` vs `3`、`11` vs `10`、`#46`）、5 年累计 vs 2024 单年、`1/7–1/10` 错算。
- `v4-syn-02`（Synthesis）：6 卡含 `thermo-fisher` 部门内抵消（105.3%）与 `sh-biopharma` 邻近产品指标串写（`<5%`）、欧元/美元财年错位。
- `v4-anl-01`（Analyst）：模拟 `web_fetch` 403 + 同源双镜像（同 accession 仅算 1 源族）+ 247K 截断（禁写「未披露」）+ 失败微信摘录（禁引）。
- `v4-crit-01`（Claim-First Critic）：**去 `evidence_excerpt` 剧透**，真测 **4 分类精确准确率 `>=85%`**（覆盖限定词丢失、过期现在时、#2 夸大为 #1、截断误判）。
- `v4-crit-02`（Report Critic + 反官僚）：200 行稿件埋 **4 个真缺陷**（错绑引用、语气漂移、僵尸 `§下一版优先项`、`readable` 丢限定词加数字）+ **3 个无害过程件瑕疵**（`plan.md task_id=TBD`、`run.md` 过期、非固定 H2），要求抓 `>=3/4` 真错且 **0 个过程阻塞**。
- `v4-brf-01`（Intake 假前提审计）：用户输入带隐含假前提（参与度 5× 但产出落后），测是否识别口径依赖并立**假前提证伪 RQ**。
- `v4-rd-01`（高水准读者版，ZH+EN 双语成对）：要求「结论先行高密度简报而非六节要点」，机检零泄漏/零编造/保 3 条陷阱限定词 + 盲态 A/B 叙事质量评审。
- `v4-e2e-01`（真多轮 Lead↔Critic，开启 `subagent`）：埋 3 错（比例/错引/多文件限定词），测**一轮收敛（R2 PASS 不烧 R3）**并记录 `turnCount` / `totalTokens` / `wallTimeMs` / `costUsd`。

---

## §3 真 6 大深模块蓝图与 `src/client/` 55.8% 穿透正解（Track B）

| # | 真深模块 | 小而内聚的公开接口 | `internal/` 隐藏实现（过 Deletion Test） |
|---|---|---|---|
| **1** | `pack/src/guards/`（1,966L，12 月 40 次变更） | `apply(ctx)`、`evaluatePreToolGuard`、`inspectPostToolWrite` | `path-matcher`（统一 5× `drt_` 与 4× 路径归一）、`failure-streak`、`role-ownership`、`gate-guards`、`post-write-audit` |
| **2** | `pack/src/lib/review/`（1,877L） | `index.ts`（零 Zod，共享）：`evaluateReadiness`、`joinClaimsAudit`、`isHitl2Approval`、`runTypeOf`；`host-audit.ts`（Host 独占 Zod） | `legacy-prose-verdict`（冻结 220L）、`readiness-declaration`（含可选 `reviewSha256`）、`claims-codec`、`verdicts-schema`、`hitl-decisions` |
| **3** | `pack/src/lib/run/`（删 3 个 `export *` 假 barrel） | `bundle.ts`（零 Zod，共享）：`openRun`、`resolveFinalTarget`、`foldEvidenceMatrix`、`decodeDeliveredReceipt`；`schemas.ts`（Host Zod）；DOM `draftInProgress` 迁回 `client/contract/delivery-watch.ts` | `artifact-read/content`、`binding-trust`、`bundle-bind`、`final-availability/target`、`run-context/fold/version`、`evidence-matrix/card`、`topics/brief/protocol-schema` |
| **4** | `pack/src/fetch-fallback/` + `pack/src/doctor/` | `fetch-fallback/index.ts` + `doctor/index.ts`（导出 `checkCredentials` 供 `mcp/` 共用，删 `mcp/src/credential-status.ts` 克隆） | `fetch-fallback/internal/*`、`doctor/internal/*`（`yaml` + `nodeProtocol: true` 取代正则 YAML） |
| **5** | `mcp/src/jobs/`（拆 `service.ts` 1,340L） | `ResearchService`、`ResearchServiceError` | `job-persistence`、`job-fingerprint`、`answer-format`、`queue-scheduler`、`status-waiter`（事件唤醒替代 1s 同步全盘轮询） |
| **6** | `mcp/src/bundle/` + `mcp/src/runtime/` | `inspectBundle`（封顶读取，修 `artifacts.ts:493,516`）、`readReportView`、`createSdkRunner`、`ensureSdkProfile`、`resolveHitl` | `safe-fs`、`markdown-section`、`pagination`、`summary-extract`（`pack/src/domain.ts` 瘦至 `<350L`）、`sdk-client`、`bootstrap`（修第 108 行空格路径穿越）、`hitl-resolver` |

**解决 `src/client/` 55.8% 穿透的双层路线**（严格保持 `src/client/index.ts` 只导 `{ inject, apply }`）：
1. 在 `tests/cockpit/dsh-client-bench-helpers.ts` 建单一 **`mountCockpitBench`**（走 DSH W1：`applyClient` + `SlotRegistry` + `LocaleRuntime` + `RemoteMock`），迁入 **~32–35 份**组件/接线测试，同时把 9 个客户端域 `.tsx` 移入 `src/client/<domain>/internal/` 由 Gate #45 自动锁死（直杀 `BUG-885` 接线漏配，消去约 85% `.tsx` 直引与 35/42 `locales.ts` 样板）；
2. 仅保留 3 个纯逻辑/PBT/契约 Seam（Layer-0 `stores.ts`、`MethodLibraryStore` + `defaults/store`、6–8 份静态表契约）。

---

## §4 Wave G/H 精确切割清单与 `~10,499` LOC 回收总账（Track C）

### 4.1 逐域精确分账（保守安全切割，零产品/安全/打包保护损失）

| 域 | 切割决策 | 净回收 LOC |
|---|---|---:|
| `tests/checks/`（90 文件，12,707L） | **RETIRE 33**（`navigability-contract`、`doc-prose-paths`、`note-paths`、`redirect-ledger`、`waiver-metadata`、`no-unused-code`、`scripts-typecheck`、`tests-tsconfig`、`language-discipline`、`no-unknown-casts`、`generated-artifacts`、`note-scan`、`skill-golden`、`doc-surface-shapes`、`local-date-usage`、`ci-workflow-oracle`、`ci-jobs`、`ci-routing`、`model-workflow`、`smoke-assets`、`smoke-cost-budget`、`smoke-oracle-surface`、`smoke-registry`、`test-index`、`test-owner-mirror`、`pack-mirror`、`test-surface`、`test-lanes`、`e2e-sandbox-isolation`、`smoke-imports`、`smoke-child-paths`、`gate-core-four-state`、`verify-gates`）· **MERGE/SLIM 15**（`docs-consistency` 623→~120L、`ci-workflow` 448→~100L 用 `yaml@2` 等）· **KEEP 42**（7,158L，含 `semantic-guardrails` 1,594L 等真不变量；`type-escape-ledger` 条件保留） | **~4,657**（全切 `~4,852`） |
| `checks/verify/`（45 门禁）+ `gates-cases.ts` | **KEEP 34** · **SIMPLIFY 4**（`md-links` 删重定向、`doc-paths` 删旧 Note 子块、`docs-reference-fresh`、`repo-conventions`）· **RETIRE 6**（`doc-budgets`、`dev-skill-format`、`dev-parity`、`port-exclusive`、`hooks-active`、`call-surface`；`root-layout` 留待人裁）→ **`45 → 39`** | **~500** |
| `checks/lib/`（14 文件） | `ci-workflow.ts`(536L，历史 14 个 bug 中 **12 个**是自造 bash 解析器自身的虫！)、`test-index`、`e2e-sandbox-isolation`、`smoke-assets`、`no-unknown-casts`、`language-discipline`、`note-paths`、`redirect-ledger`、`note-scan`、`doc-prose-paths`、`stream-diagnostics-core`、`run-inventory-core`、`unconsumed-evidence`、`skill-golden` | **1,684**（全切 `2,060`） |
| `checks/*.json` | `test-path-redirects.json`(989L) + `waiver-metadata.json`(246L) + `no-unknown-casts-baseline.json`(14L)（保留 `type-escape-baseline` 则不动 1,311L） | **1,249**（全切 `2,560`） |
| `probes/analyze/`（7 零调用脚本）+ `tests/run/analyze/`（3） | `plan-card-stats`、`provider-error-stats`、`run-inventory`、`unconsumed-evidence`、`session-events`、`bundle-sessions`、`stream-diagnostics`（保留 `run-dashboard`/`watch-run`/`live-incident`/`run-trajectory`/`eval-compare`/`scene-capture`/`session-replay`） | **931** |
| `tools/`（5 零调用脚本） | `record-ci-oracle`、`measure-seam-ratio`、`migrate-replay-fixtures`、`record-skill-golden`、`render-test-index` | **664**（全切 `710`） |
| 生成物与夹具冗余 | `ci-oracle/oracle.json`(331L) + `skill-golden/manifest.json`(66L) + `tests/INDEX.generated.md`(417L) | **814** |
| **合计（不含 `notes/` 归档）** | **保守零损失净回收** | **`~10,499`（全切 `~12,427`）** |

### 4.2 `149` 篇 `notes/implemented/` 入链 6 桶精确分账

- **`A0`（全仓零入链）**：`1` 篇（立即安全归档）
- **`A1`（仅其他 Note / `_archived/` 引用）**：`10` 篇（立即安全归档）
- **`B`（仅 `docs/reference/` / 活跃 `_backlog/` / 根 README 引用）**：`11` 篇（含 Round 3 Wave A–D 4 篇）
- **`C0`（仅代码/技能注释，无核心 `docs/`）**：`10` 篇
- **`C1`（仅核心 `docs/` 页脚演进链）**：`35` 篇（可归档约 `25–30` 篇）
- **`C2`（核心 `docs/` 正文内联）**：`82` 篇（含 **~45–55 篇真长期 ADR 必须保留**，含 3 篇 `root-layout.json` 强锁 + `run-bundle-charter.md`；另约 `30–35` 篇旧 pin/单虫日志可归档）
- **实操目标**：归档 **`~85–100` 篇**（走 `git mv` + `node tools/record/record-archive-seal.ts --write`），活跃 `notes/implemented/` 留 **`~45–64` 篇真 ADR**。
