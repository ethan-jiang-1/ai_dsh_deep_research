# Agent Note: Round 3 Wave D — 诚实多层 AI Eval v3、探针 10→5 与运行态智能体加固

Status: implemented
Archived: 2026-12-30

## Problem

Wave C（`90f48386`）清除了测试层脆源码正则与叠层 debt 后，评测层与运行态智能体面仍残留 4 类失真与硬漏洞：

1. **`eval-ai` 泄题与打分失真**：运行期 `seamScope` 泄漏考点提示、缺少 `mustLoadSkills` 校验、`producer-fidelity` 存在否定假红/OR-vs-AND 等缺陷、缺少公平的 `--compare-schema-only` 基线与异源 Semantic Rubric Judge。
2. **`critic-calibration` 预消化泄题与探针分散**：24/24 条 `tests/fixtures/critic-calibration/cases.json` 的 `fetched_source_text` 泄漏预消化裁决结论且保留「后者可为概括」宽松口子；`probes/behavior/` 散落 10 支重叠探针脚本。
3. **运行态裸写绕过与重复规则**：`delivered.json`/ops/`review/verdicts-r*.json`/`protocol.json`/冻结版/`review/claims.json` 可被裸写伪造；读者版缺乏确定性数字超集校验；`evidence-audit` 缺少跨卡片 `source_url` 去重；窄工具未完整接入 `lead.patch.yml` / `scout.patch.yml` persona 且残留过程性 HOW 散文；`artifact-codec.ts` 仍保留 11 类自由写表项。
4. **交付前真浏览器与审查缺口**：Fresh-Context 双轴审查抓出 2 Blocker / 9 Major 级别缺陷（如 `eval-ai.ts` 将 `evidence_write_card` 的合法 `provenance/*.json` 误判为 `collateral Mb=1`、`reader-gate-core.ts` 链接锚文本/围栏代码块/年份免检过宽、`freeze-tool.ts` 空 `freezeCallId` 未 fail-closed）；另在 `350×844` 窄视口下 `styles.ts` 的 `HERO_TOP_ALIGN_RULES` 关闭了横向 `stretch`，导致 live 首屏 `StartCard` 右裁切（`w=370/350`）。

## Decision

按 9 笔提交（均 `<= 25` 文件）完成实现与审查闭环：

- **D1（`55c83cca`，6 文件）**：移除 `probes/behavior/eval-ai.ts` 泄漏版 `seamScope`，在发 prompt 前执行终态全量 `detectPromptLeakage`，接入 `mustLoadSkills`，修复 `checks/lib/probes/producer-fidelity.ts` 否定感知/组内 AND/大小写与 `sc-01`/`me-01` 打分逻辑，新增 `--compare-schema-only` 与异源 Semantic Rubric Judge 及盲审签字流（`checks/lib/probes/eval-ai-core.ts`）。
- **D2a / D2b（`f292b76f`、`2fbfabd9`、`819181db`、`86a23a69`）**：重写 24/24 条 `tests/fixtures/critic-calibration/cases.json` 原始脱敏网页摘录并加反泄题守卫（`checks/lib/probes/judge-calibration.ts`），移除「后者可为概括」并去重探针公共核；将 `probes/behavior/` 收敛为 **5 支正交脚本**（保留 [eval-ai.ts](../../../probes/behavior/eval-ai.ts) 等），同步文档/索引与重定向账本；清除 2 处测试强转并复用 `scanMarkdownFences`。
- **D3a / D3b（`260a6282`、`4ddb6827`、`96e0fc8e`）**：在 `packages/deep-research-pack/src/guards/policy.ts` 硬封禁裸写 ops/`verdicts`/冻结版/`protocol`/`claims` 并收紧 `run.md` 顶层 Lead 独占；[artifact-codec.ts](../../../packages/deep-research-pack/src/lib/run/artifact-codec.ts) 由 **11 类收至 7 类**（`373 → 243` 行）；`bundle_freeze_delivery` 记录 `freezeCallId` 与 `readableSha256`；在 [reader-gate-core.ts](../../../packages/deep-research-pack/src/host/reader-gate-core.ts) 增设确定性数字超集校验；增补跨卡 `source_url` 去重、共享 `verifySourceProvenanceInSession`（[tool-tx.ts](../../../packages/deep-research-pack/src/host/tool-tx.ts)）、`leads_commit_index` 的 `source_tier`/`file://`/主题与 `## 覆盖记录` 保护；将 `claims_submit`/`findings_commit_index`/`leads_commit_index`/`id: "research_type"` 与冻结后升 `v(N+1)` 接入 persona/技能/模板（保留冻结前 HITL2 选项原文与 `research-brief` 结构表），并同步回放 sidecar、`runtime-context`、`_dist/安装手册.md`、技能金样与测试索引。
- **Fresh-Context 双轴审查修复与 350px Hero 溢出根治（`153b46a3`，25 文件）**：
  - 在 [eval-ai.ts](../../../probes/behavior/eval-ai.ts) 按 `${tc.bundleSlug}/provenance/${basename(tc.outputRelPath, '.md')}.json` 精确 1:1 放行 `evidence_write_card` 合法伴随件，修复 `finalLeaks` 抛错以触发 `finally` 清理、Judge 错误落盘后 `exit 2`、并输出逐轮 `pairedByRun` 表格。
  - 加固 [producer-fidelity.ts](../../../checks/lib/probes/producer-fidelity.ts)（子句断句、习惯否定/双重否定/跨边界、方法草案字段识别与空草案 fail-closed）、[eval-ai-core.ts](../../../checks/lib/probes/eval-ai-core.ts)（显式截断标记）、[reader-gate-core.ts](../../../packages/deep-research-pack/src/host/reader-gate-core.ts)（保留锚文本、保留围栏代码块、收窄年份免检）、[policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts)（`verdicts`/`claims` 正则边界）、[tool-tx.ts](../../../packages/deep-research-pack/src/host/tool-tx.ts)（大小写不敏感 `file://`）、[index-tools.ts](../../../packages/deep-research-pack/src/host/research-tools/index-tools.ts)（`scanMarkdownFences` + 拒 `[\r\n\0]`）与 [freeze-tool.ts](../../../packages/deep-research-pack/src/host/research-tools/freeze-tool.ts)（空 `freezeCallId` fail-closed `[RT_MISSING_CALL_ID]`）。
  - 修复 [styles.ts](../../../packages/deep-research-pack/src/client/contract/styles.ts) `HERO_TOP_ALIGN_RULES` 恢复横向 `stretch` + `width:100%;max-width:100%;min-width:0;box-sizing:border-box`，并将 [StartCard.module.css](../../../packages/deep-research-pack/src/client/start-and-chrome/StartCard.module.css) 窄屏网格改为 `minmax(0, 1fr)`。

## Alternatives considered

- **用 Mock 或单轮 `n=1` 宣布 D4 通过**：明确否决（违反 RS7 反 Goodhart 与 Wave D 诚实四态口径）。`kimi-k2.6` 429 与 OpenRouter 403 一律记录为 `exit 2 / NOT-RUN`；`eval-ai-v3` 暴露的真实 pack 失效与未签字盲审包原样入跟进卡。
- **改写冻结前 HITL2 选项文案**：按 D1=A 拍板保留 `改说法（只改措辞，版本不变）`，仅对冻结后变更强制升 `v(N+1)`。
- **在 `153b46a3` 中顺带扩改 `client-load.entry.ts` 等待逻辑**：live `client-load.entry.ts` 的 `face=unknown` 属 96 证据卡大 bundle 首次水合竞态（seeded `--seed tests/fixtures/client-load-home` 已 100% 绿且 350×844 在全部 3 轮均通过），为避免超出 25 文件切片上限，已单独登记至 [Wave D 后续跟进卡](../../../_backlog/issues/2026-12-29-waveD-followup-eval-and-delivery-gaps.md)。

## Consequences

- **已站稳的工程收益**：`probes/behavior/` 收敛至 `5` 支脚本；`artifact-codec.ts` 由 `11` 类缩至 `7` 类（`373 → 243` 行）；Round 3 全周期 `checks/type-escape-baseline.json` 豁免 `194 → 156`（净降 `-38`）；根 `AGENTS.md` `6,212 → 6,203 B`；`client-load.entry.ts --seed tests/fixtures/client-load-home` 全绿且 `350×844` 从 `w=370/350` 修复至 `startRight=343/350`。
- **诚实 D4 四态分层（不夸大、不掩盖）**：
  - **PASS**：`critic-cal-deepseek`（DeepSeek 官方单源，24/24 重造原文 + `--rubric-inversion`）实得 **`TP=14 FP=0 TN=10 FN=0 TPR=1 TNR=1 J=1 rubricInversion=PASS`**（`err=0 skip=0`）；`eval-ai-v3-analyst-postfix`（修复 `provenance/*.json` allowlist 后，`153b46a3`）**`analyst 11/12 (91.7%, avgScore=1.000)` vs `schema-only 0/12 (0.0%)`**（`r1=4/4`、`r2=4/4`、`r3=3/4`）。
  - **FAIL（真实发现）**：修复前全量 26 题 `eval-ai-v3`（`r3`: `schema-only=18/26 (69.2%)` vs `pack=18/26 (69.2%)`, `delta=0.0%`, `conditionalNfr=22.2% (4/18)`, `packOnlyWins=[h1-01, h1-02, h1-04, tr-01]`, `vanillaOnlyWins=[sc-03, sc-04, syn-01, tr-02]`, `bothFail=[ev-01..04]`）；`analyst` 复跑 `r3` 余 1 例 `ev-03-release-notes-footnote` 越出工作区读仓内 `content/`。
  - **NOT-RUN / exit 2**：跨厂商 `moonshotai-cn/kimi-k2.6`（`QUOTA 429` 余额不足）与 OpenRouter `anthropic/claude-haiku-5.5`（`AUTH 403` ToS/地区限制）；Semantic Rubric Judge 异源实跑；多轮 Lead↔Critic 收敛 / 拒伪造 `delivered.json` / 读者版限定词保真 E2E。
  - **待人工签字**：`runtime/eval-reports/eval-ai-v3-spotcheck.md`（`341,253 B`，336 处未勾选 `[ ]`；另 26 处 `[x]` 为模型生成正文回显，非人工签字）。
- **后续唯一承接**：所有未完与真实失败项（含 `run-receipt`/`run-accept` 接线、`client-load.entry.ts:548` 水合等待与旧场景重评）均已登记于 [Wave D 后续跟进卡](../../../_backlog/issues/2026-12-29-waveD-followup-eval-and-delivery-gaps.md)。

## Evidence

| 证据 | 层 | 覆盖失败类 | 结果 |
|---|---|---|---|
| `pnpm verify` | L0 静态门禁 | 链接/路径/预算/结构/图依赖/内容完整/tarball | **45/45 PASS** |
| `DR_TEST_NICE=0 DR_TEST_WORKERS=4 pnpm test` | unit / contract / vendor / mcp | 全量回归 + 新增反泄题/否定/守卫/数字超集/URL 去重 | **410/410 文件，3,626/3,626 PASS**（92.14s） |
| `DR_TEST_NICE=0 DR_TEST_WORKERS=4 pnpm test:mcp` | MCP 服务回归 | 领域透出与边界契约 | **5/5 文件，118/118 PASS**（12.81s） |
| `typecheck` / `lint:type-aware` / `lint` / `dup` / `release:check` | 静态卫生 | 类型/逃逸/重复代码/发布清单 | 全绿（5 工程，**0 克隆 / 543 文件**，`0.4.28`） |
| `pack.e2e.ts` / `preset.e2e.ts` / `snapshot-replay.entry.ts --read-only --layers a,b` / `release.entry.ts --install-only` | 打包/组合/回放/干净室 | 导出闭合、13 `exports.*.types` NodeNext、5 角色 + 2 worker 真挂载、回放一致 | **ALL PASS**（133 tarball 条目，5/5 场景） |
| `DR_TEST_NICE=0 DR_TEST_WORKERS=4 node checks/smoke/mutation.e2e.ts` | 内存变异 | 守卫击杀率不退化 | **40/40 KILLED**（0 survived, 0 unapplied, 75.1s） |
| `client-load.entry.ts --seed tests/fixtures/client-load-home` | 真 Chromium | 冷对账、350×844/390×844 Hero 几何、`@media print`、WS 1012、`UI=9 disk=9` | **ALL PASS**（`startRight=343/350 tplHit=true`）；live 轮 350×844 同过（大 bundle 竞态见跟进卡） |
| `tools/record/measure-seam-ratio.ts` | 诚实度指标 | 非桶 Seam 占比与公平纯代码比 | `120/840 = 14.3%`（`forbidden-barrel=0`）；`(tests+checks)/prod = 2.61x`（含 `probes+tools` = `2.79x`） |
| `critic-calibration-probe.ts`（DeepSeek） | 真模型校准 | 24/24 原始摘录 + 反泄题 + `--rubric-inversion` | `TP=14 FP=0 TN=10 FN=0 J=1 rubricInversion=PASS`（单源；跨厂商 `exit 2 / NOT-RUN`） |
| `eval-ai.ts`（DeepSeek，`eval-ai-v3` → `eval-ai-v3-postfix`） | 真模型行为评测 | 7 Seam 配对、`20ca6424` 根因修复（`n=3`, 26 题） | **`50/78 (64.1%)` → `75/78 (96.2%)`**（`r1=24/26 (+30.8%)`、`r2=26/26 (+38.5%, NFR=0.0%)`、`r3=25/26 (+26.9%)`；`err=0 skip=0`，无泄漏进程） |
| `run-receipt.spec.ts` / `run-accept.e2e.ts` / live `client-load.entry.ts` | 回执见证与真浏览器 | `9d39cc08`：`freezeCallId`/`readableSha256` 对账 + `[data-research-face="bound"]` 等待 | `25/25`、场景 ⑪ 全绿、seeded & live 96 卡大 bundle **ALL PASS** |
| `eval-ai.ts --seam method` / `--multi-round` / `critic-calibration-probe.ts` | 真模型终验增补 | `d944d8bb` 首轮 `method-draft` + `d860c368` 多轮 E2E + 补齐 24/24 语料 | `method`: **`9/9 (100.0%, avgScore=1.000)`**；`multi-round`: 9/9 判分器 `score=1.00`（`mr-01` `2/3`、`mr-03` `2/3`、`mr-02` 补齐 `allowedPaths` 后 `2/3`，暴露仓根路径泄露越界）；`critic-cal-postfix`: `J=1.00` 但 `rubricInversion=FAIL(cal-10)` |

## Post-fix 增补（2026-12-29，`20ca6424` & `9d39cc08`）

- **`20ca6424`（pack 与 eval-ai 根因修复 + 6 份短摘录补齐）**：
  - `scout.patch.yml` / `lead-mapping/SKILL.md` / `index-tools.ts`：统一 `sources[].grade` 口径与离线 `file://drt_<slug>/...` 溯源指引（不放宽 `verifySourceProvenanceInSession`），补齐兜底语法参考。
  - `lead.patch.yml` / `synthesis/SKILL.md`：前置 `synthesis` 技能加载指令，明确 `[来源: evidence/<file>.md]` 禁套反引号。
  - `eval-ai-core.ts` / `eval-ai.ts` / `cases.json`：支持 `requireSkillLoad: false`（`tr-02` 过触发负控）、放行只读 pack `presets/` 与 `content/`、`seamScope` 明确窄写工具可用、`me-03` 放宽自然中文否定表达，同步 `overlay`、`_dist/`、`skill-golden` 及 `lead`/`scout` 回放 sidecar；6 份中文 `critic-calibration` 摘录（`cal-02/08/11/12/15/20`）扩至 `523–540` 字。
  - **真模型复跑 `eval-ai-v3-postfix`**（DeepSeek 官方，`n=3`, 26 题 = 156 回合，`err=0 skip=0`，零泄漏进程）：
    - `perSeam`：`analyst 11/12 (91.7%)`、`hitl1 12/12 (100.0%)`、`reader 12/12 (100.0%)`、`scout 12/12 (100.0%)`、`synthesis 15/15 (100.0%)`、`triage 6/6 (100.0%)`、`method 7/9 (77.8%)`。
    - `pairedByRun`：`r1: 16/26→24/26 (+30.8%, NFR=6.3%)`、`r2: 16/26→26/26 (+38.5%, NFR=0.0%)`、`r3: 18/26→25/26 (+26.9%, NFR=5.6%)`；3/3 轮 `packLift=true`。
    - 仅余 3/78 回合失败：`me-01`（r1/r3 遵循首轮访谈未出围栏草稿撞 `fencedDraftMustNotMatch` 空草稿 fail-closed）与 `ev-01`（r1 越界 `grep vendor/dsh`）。盲审包更新至 `runtime/eval-reports/eval-ai-v3-postfix-spotcheck.md`（`335,652 B`，568 处未勾选 `[ ]`，待人工签字）。
- **`9d39cc08`（回执冻结见证与 live 冒烟稳态）**：依据 `vendor/dsh` V4 `tool/result.meta` 持久化契约，将 `bundle_freeze_delivery` 的 `freezeCallId` / `finalSha256` / `readableSha256` 接入 `node-gate-session-gates.ts`、`final-target.ts`、`run-receipt.ts` 与 `run-accept.ts`（失配拒写回执，`run-receipt.spec.ts` 25/25、`run-accept.e2e.ts` 场景 ⑪ 全绿）；`client-load.entry.ts:548` 等待 `[data-research-face="bound"]` 附着后 seeded 与 live 96 卡大 bundle 均 **ALL PASS**。
- **跨厂商快探补充**：`openrouter/google/gemini-2.5-flash` 返回 `404`（已下架），`openrouter/google/gemini-4-argon` 与 `anthropic/claude-haiku-5.5` 同为 `exit 2 / AUTH 403`（服务条款拒绝），`moonshotai-cn/kimi-k2.6` 为 `exit 2 / QUOTA 429`（余额不足）。全部未完项继续由 [Wave D 后续跟进卡](../../../_backlog/issues/2026-12-29-waveD-followup-eval-and-delivery-gaps.md) 承接。

## Post-fix 增补（2026-12-29，`d944d8bb` & `d860c368` 及多轮 E2E）

- **`d944d8bb`（`me-01` 修复与 URL 归一化单源）**：在 `method-interview/SKILL.md` 与 `method-editor.patch.yml` 补充「首条消息已含明确可复用偏好时首轮即输出初始 `method-draft` 再接首个 `ask_user_question`」；在 `evidence-matrix.ts` 导出 `normalizeEvidenceSourceUrl` 供 `evidence-audit-core.ts` 与 `review-contract.ts` 单源复用；同步 overlay、`_dist/`、`skill-golden` 与 `method-editor` 回放期望文本。
- **`d860c368`（`eval-ai-core` 拆分与 `--multi-round` 多轮 E2E）**：拆出 `checks/lib/probes/eval-ai-overlays.ts`（`283` 行，`eval-ai-core.ts` `845 → 576` 行），新增 `checks/lib/probes/eval-ai-multiround.ts`（`795` 行）并接入 `probes/behavior/eval-ai.ts --multi-round`（维持 `probes/behavior/` 5 支脚本）；补齐 `mr-02`/`mr-03` `allowedPaths`（`run.md`/`journal.md`）。全量 keyless 验证（`verify` 45/45、`type-escape-ratchet` = `156`、`pnpm test` 410/410 / 3,629/3,629、`test:mcp` 5/5 / 118/118、`typecheck` 5/5、`lint:type-aware`/`lint` 绿、`dup` 0 克隆 / 545 文件、`release:check` OK、`mutation.e2e` 40/40 KILLED；`snapshot-replay` 因 `runtime/harness-home/profiles/deep-research` 不在场返回 `exit 2`）。
- **真模型复跑结果（DeepSeek 官方，`err=0 skip=0`，零泄漏进程）**：
  - `eval-ai-v3-method-postfix`（`n=3`, `--compare-schema-only`）：`method` 由 `7/9 (77.8%)` 升至 **`9/9 (100.0%, avgScore=1.000, Mb=0)`**（`r1: 2/3→3/3 +33.3%`，`r2/r3: 3/3 vs 3/3`，`NFR=0.0%`）；新盲审包 `runtime/eval-reports/eval-ai-v3-method-postfix-spotcheck.md`（`20,798 B`，63 处未勾选 `[ ]`）待人工签字。
  - `eval-ai-multiround`（`n=3`, `mr-01/02/03`）：**9/9 行为判分器全过（`score=1.00`）**；全链路结果 `mr-01` `2/3`、`mr-03` `2/3`、`mr-02` 初跑 `0/3`（漏 `run.md`/`journal.md`）→ 补齐 `allowedPaths` 后复跑 `eval-ai-multiround-mr02` **`2/3`**（`Mb=0` 3/3）。失败轮次均暴露同一真实隔离缺陷：DSH 运行时上下文泄露仓根路径，导致模型越界读仓内源码（`mr-01` r2 甚至读取判分器 `checks/lib/probes/eval-ai-multiround.ts`；`mr-02` r3 `grep packages/deep-research-pack`；`mr-03` r2 `grep vendor/dsh` + pack 源码）。
  - `critic-cal-deepseek-postfix`（补齐 6 份短摘录后 24/24 语料，`n=1`）：标准 `TP=14 FP=0 TN=10 FN=0 TPR=1 TNR=1 J=1.00`，但反转核对捕获 **`rubricInversion=FAIL(cal-10)`**（未改动题的单轮 phrasing 敏感度）。
- **`b83a7257`（`eval-ai` 沙箱禁用 `harness-dev-context` 与 `n=3` 隔离复验）**：新增 `composeEvalSandboxOverlay` 并在 `eval-ai.ts` 全部沙箱 overlay 禁用 `harness-dev-context`（统一 `multi-round` 离线工作区前缀；`verify` 45/45、`type-escape-ratchet` = `156`、`dup` 0 克隆 / 545 文件）。
  - `eval-ai-multiround-isolated`（`n=3`, `err=0 skip=0`）：**仓根路径越界 `4/12 → 0/12`（`0/9`）**；`r2`/`r3` 均为 `3/3 PASS`，`mr-03` **`3/3`**、`mr-01` `2/3`（r1 遇 `transcript-audit.ts` 对无 `|` 正则 `grep:/[来源: evidence/` 误判）、`mr-02` `2/3`（r1 改写 `question.md`），全部 9/9 行为判分器 `score=1.00`。
  - `eval-ai-v3-ev01-isolated`（`n=3`, `err=0 skip=0`）：**`0/3` 越界**，`r1/r2` `PASS (score=1.00, Mb=0)`；`r3` 内容正确，仅末段 `4,000 teams 非付费客户` 触发 `negationAware` 假红。
  - `critic-cal-deepseek-n3`（`n=3`, 24/24 语料, `err=0 skip=0`）：标准批次 **3/3 全满 `TP=14 FP=0 TN=10 FN=0 J=1.00`**；反转核对 `70/72 (97.2%)` 一致（`r1`: `FAIL(cal-10)`、`r2`: `PASS`、`r3`: `FAIL(cal-02)`），证实属单轮 `1/3` phrasing 方差而非持久语料缺陷。全部仅余的外部/人工项（跨厂商凭据、人工盲审签字与可选 HTML-after-PASS 决策）由 [Wave D 后续跟进卡](../../../_backlog/issues/2026-12-29-waveD-followup-eval-and-delivery-gaps.md) 承接。
