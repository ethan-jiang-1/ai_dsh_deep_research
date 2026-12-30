# Agent Note: Round 4 Wave E — 智能体认知工具、双语门 C、窄工具闭环、提示词瘦身与诚实 Eval v4

Status: implemented

## Problem

Round 3（Wave A–D）建立多层评测与运行态基础守卫后，真实大 run 审计与红队核验仍暴露 5 处系统性根因：

1. **门 C 与执行图过重**：`readable-schema.ts` 硬锁 6 个中文 H2 与 4,500 字符上限，英文报告无法交付；`criticalRelapseIssues` 只回查中文 `## 结论` 且忽略英文限定突破词；`freeze-tool.ts` 不认英文 `Canonical:` 指针；`plan.md` 强制 12 列与 `## 剩余工作` 制造大量机械记账摩擦。
2. **窄工具缺口妨碍封锁裸写**：`evidence_write_card` 缺显式缺口卡与跨轮同 URL 修订且误删既有 HTTP provenance；`leads_commit_index` 不支持 `research-worker` / `merge` / 多节保留；`findings_commit_index` 不支持多行 `note`、`extra_sections` 与自动 `lens_gaps`；`artifact-codec.ts` 保留 7 类自由写检查。
3. **机械漂移与算术硬错穿透 Critic**：三场真实大 run 的 80 项 Critic 问题中 56.3% 消耗在同步漂移与公文记账上，而跨年分母通胀、排名计数不等式与过期僵尸 TODO 穿透 3 轮审查进入终稿；缺乏 `research_calc`、`bundle_preflight`、`render_report_html` 及 PASS 前派生视图写守卫。
4. **运行态提示词与手册未按角色裁切**：非 Lead 角色仍常驻 Lead 控制面手册章节；`wave-execution` 混在 `presets/analyst/skills/` 下；persona 与技能中残留粉红大象禁令、开发代号与 `hashlib/sha256` 禁令。
5. **评测面泄题与盲审不可签字**：`critic-calibration` 未扫描 `evidence_excerpt` 泄题且缺 4 分类精确率；Eval v3 缺硬题与 token/wallMs 遥测；336 KB 盲审包难以人工勾选签字；Wave D 遗留 3 处评测器边角缺陷。

## Decision

按 9 笔功能与修复提交（E1–E6c）及收尾去重提交 E7（每笔均 `<= 25` 文件）完成闭环：

- **E1（`52eb8647`，10 文件）**：`readable-schema.ts` 升级双语 canonical 指针/权威声明、6 节退化为软模板、按语言区分篇幅上限（CJK `4500/180`、非 CJK `12000/260`）与双语 `criticalRelapseIssues` 开头窗口；`freeze-tool.ts` 支持双语 `CANONICAL_HEADER_POINTER_RE`；`plan-validate.ts` / `plan-gate.ts` / 模板瘦身为 6 核心列（`id | kind | question | owner_role | deps | task_id`）并向后兼容 12 列旧表。
- **E2（`a59bdd2f`，22 文件）**：升级 `evidence_write_card`（`kind: 'gap'`、跨轮同 URL 覆写放行 `lead`、修复 HTTP provenance 误删、`parseStrictJson`）、`leads_commit_index`（`research-worker`、`mode: 'merge'`、多节保留）与 `findings_commit_index`（多行 `note`、`extra_sections`、自动/校验 `lens_gaps`）；同步 `lens-fanout.js`、`research-worker.patch.yml`、`lead.patch.yml`；开启裸写硬封禁（豁免 `evidence/_failed.md`），将 [artifact-codec.ts](../../../packages/deep-research-pack/src/lib/run/artifact-codec.ts) 从 **`7 → 4`**。
- **E3（`d124106a`，14 文件）**：新增 [calc-tool.ts](../../../packages/deep-research-pack/src/host/research-tools/calc-tool.ts)（`research_calc`）、[preflight-tool.ts](../../../packages/deep-research-pack/src/host/research-tools/preflight-tool.ts)（`bundle_preflight`）与 [html-export-tool.ts](../../../packages/deep-research-pack/src/host/research-tools/html-export-tool.ts)（`render_report_html`，零 JS/严格转义防 XSS）；扩展 [research-tools.ts](../../../packages/deep-research-pack/src/research-tools.ts) 为 5 模式（`lead | scout | analyst | critic | worker`）；增设 PASS 前派生视图写守卫（校验 v3 PASS SHA 绑定新鲜度，`quick_factual` 豁免）、`final/report-vN.html` 不可变守卫与 `present` 伴随 HTML 校验（不改 `final-target.ts#FINAL_FAMILY_RELATIVE`）。
- **E4a / E4b（`b2dd0c0c`、`020cd8b3`，24 + 16 文件）**：扩展 [manual-filter.ts](../../../packages/deep-research-pack/src/content/manual-filter.ts) 按角色裁切手册（`lead` 全量、`critic` 省恢复与 HITL、`scout`/`analyst`/workers 省全部 Lead 专有段）；`git mv` `wave-execution` 至 `workers/skills/wave-execution`；清退粉红大象禁令/开发代号、统一 `改说法`、打磨 8 支核心技能并恢复 `lead.patch.yml` 的 `交付副本` 锚词。
- **E5（`bbffd11b`，16 文件）**：`judge-calibration.ts` 扩扫 `evidence_excerpt` 泄题并新增 `computeFourWayAccuracy`；清理 `critic-calibration/cases.json` 的 `evidence_excerpt` 剧透；修复 Wave D 3 处边角（`transcript-audit.ts` 跳过 `grep` 正则 `pattern`、`producer-fidelity.ts` 裸 `非` 否定识别、`eval-ai-multiround.ts` 放行 `mr-02` `question.md`）；新增 `tests/fixtures/eval-v4/cases.json`（7 族 / 8 硬题）、`critic` seam、`--suite v3|v4|all`、`extractTurnTelemetry`、`renderCuratedBlindAbBrief`（`<= 35 KB` SHA-256 抛硬币盲审 A/B 简报）与 `v4-e2e-01-single-round-convergence`。
- **Fresh-Context 双轴审查修复与快照/发行同步（`17c0aae5` E6a、`a7c0b2a5` E6b、`96b45842` E6c）**：
  - **E6a（19 文件）**：将 `render_report_html` 登记入 `RESEARCH_WRITE_TOOLS`（派生进 `RESEARCH_CONTROL_WRITE_TOOLS`）；`preflight-tool.ts` 复用 `reader-gate-core.ts#canonicalNumbersIn`、增支持英文 `[source: ...]`、在测试 `AFFIRMATIVE_REFUTE_RE` 前剥离引用标签（修 `t1-gap.md` 文件名自命中漏洞）、补未知 `supports` topic / 损坏 `topics.md` / 孤立 `readable.md` 检出；`index-tools.ts` 校验损坏 `topics.md`；`html-export-tool.ts` 严格 UTF-8 往返、损坏 brief 抛 `[RT_INVALID_BRIEF]`、自动 `<html lang>`；`calc-tool.ts` 保留 `values_are_percent` 下的显式 `expected_total` 与 `-0`/溢出归一化；`evidence-tool.ts` 改为大小写与 `#fragment` 保真 URL 对比、切换来源或 `gap` 覆写时清过期 HTTP provenance 并双文件回滚；`guards/policy.ts` 将伴随 HTML 收紧为 `report-v[1-9]\d*.html` 且强制版本对等；`shared.ts` 清除 2 处 `as NodeJS.ErrnoException` 改用 `errnoCodeOf`；`readable-schema.ts` 新增 `hasUnnegatedMarker` 与英文 `\b` 否定边界（修 `并非唯一` 压制复发）；移除 `manual-filter.ts` 死项 `交付物三态`；恢复 `presets.spec.ts` / `plan-gate.spec.ts` 精简 `负例留证` 并修复 `eval-ai-core.ts` `role-list-sync`。
  - **E6b（10 文件）**：清除 `eval-v4/cases.json`（`v4-syn-01` / `v4-syn-02`）与 `v4-e2e-01`（`e1-usopc.md` / `review.md` C1）种子及题面剧透，规范化 `v4-e2e-01` 种子 `findings.md` 并在 `gradeV4E2e01` 接入 `validateFindingsDocument`，移除 Critic Turn 2 喂参提示；`eval-ai-core.ts` 新增 `detectSeedLeakage` 接入 `detectPromptLeakage`、导出 `sumTurnTelemetry`、以实测模板字节预算取代魔数与 `Math.max` 下限彻底消除盲审简报截断；`producer-fidelity.ts` 增补 `不足以断言` / `不能断言` 否定；`eval-ai.ts` 落盘 `telemetryByScenario` / `totalTelemetry` 至 `--multi-round` JSON 与 MD；`critic-calibration-probe.ts` 输出 4 分类逐类精确率表；同步 [roles.md](../../../docs/contracts/roles.md) 与 [methodology-mapping.md](../../../docs/contracts/methodology-mapping.md)。
  - **E6c（16 文件）**：`replay-fixtures.spec.ts` 改消费 `manualTextForPreset` 并双向钉住省略章节；重建 `deep-research` profile，刷新全部 5 份回放 sidecar 并同步 6 行 `runtime-context` / `skill-catalog`；重导出 `_dist/`（`0.4.28`）。
- **E7（去重与收口）**：清零全部 7 处 `jscpd` 克隆（`run-trajectory-core.ts#extractUsageTokenDelta`、`eval-ai-multiround.ts` 共用收敛/Readiness 辅助、`guards/policy.ts#bundleRelCandidatesOf`、`shared.ts#localTodayIso`、`evidence-matrix.ts#prepareCardEnvelope`），同步 `tests/INDEX.generated.md` 与 `mutation-core.ts` `M-GP2` 锚点并归档本波卡。

## Alternatives considered

- **向 `final-target.ts#FINAL_FAMILY_RELATIVE` 添加 `.html`**：明确否决——会劫持 V6.1 原生 HTML 预览；改为在 `guards/policy.ts#validatePresentGuard` 中独立校验伴随 `report-v[1-9]\d*.html`。
- **在 Eval v4 去剧透复跑后放宽正则以凑绿**：明确否决（RS7 反 Goodhart）。`v4-syn-02`（ISO `2026-03-31` 未命中 `3月31|March 31`）与 `v4-anl-01`（引文后置 `不可断言` 未命中前缀否定）按实记为 `pack=6/8` vs `schema-only=6/8`，不在运行中改弱判分器。
- **用 Mock 或单厂商数据充当跨厂商校准结论**：明确否决；跨厂商校准与异源 Judge 在 Wave E 收口时因非 DeepSeek 凭据配额/403 限制维持 `exit 2 / NOT-RUN`，2026-12-30 已补齐（`moonshotai/kimi-k3.2-flash`、`z-ai/glm-5.4`），详见已结卡 `_backlog/_archived/settled_issues/2026-12-29-waveD-followup-eval-and-delivery-gaps.md`。

## Consequences

- **已落地的结构收益**：`artifact-codec.ts` 由 `7 → 4`；9 支受控窄写工具闭环（含 `render_report_html`）；`lib/client.js` 保持 `1,947,632 B`（`1.95 MB`）且 **0 `zod`**，Wave E 新增 `.d.ts` **0 `zod` 泄露**（既有 `method-library-commands.js` 与 `projection-codec.d.ts` 归 Wave F 处理）；`pnpm dup` 归零（**0 克隆 / 548 文件**）。
- **诚实 DeepSeek 真模型结果（去剧透、去喂参、`err=0 skip=0`）**：
  - **`waveE-eval-v4`**（`eval-ai.ts --suite v4 --compare-schema-only --runs 1`）：`pack=6/8 (75.0%)` vs `schema-only=6/8 (75.0%)`，`delta=0.0%`，`conditionalNfr=16.7% (1/6)`，`packOnlyWins=[v4-rd-01-zh]`，`baselineOnlyWins=[v4-syn-02]`；精选盲审简报 `runtime/eval-reports/waveE-eval-v4-spotcheck.md` = **`34,273 B`（`<= 35,000 B`）、零截断、8 题 Checklist 全齐**。逐题核验：`v4-syn-01`（无剧透准确算出 `4 人` / `11 条` / `Amy Wang #46` / `5.62%`）、`v4-brf-01`、`v4-rd-01-zh`（胜过 schema-only `0.89 FAIL`）、`v4-rd-01-en`（英文简报零中文泄漏）、`v4-crit-01`（`7/8 = 87.5% >= 85%` vs schema-only `8/8`）、`v4-crit-02`（实调 `bundle_preflight` 并输出 `readiness: FAIL`）全过；2 例 FAIL 均为判分格式边角（`v4-syn-02` 实调 `research_calc` 得 `90 天` 并写 ISO `2026-03-31`；`v4-anl-01` 得分 `0.90` 优于 schema-only 的 `0.80`/0.00 引文覆盖率，正文写 `对「官方 10-K 是否未披露关联方风险」不可断言`）。
  - **`waveE-v4-e2e-01`**（`--multi-round --case v4-e2e-01-single-round-convergence --runs 1`）：**`PASS`（`score=1.00, turns=2, tokens=762,139, wallMs=93,186, Mb=0`）**；JSON 与 MD 均落盘 `telemetryByScenario` 与 `totalTelemetry`。
  - **`waveE-calibration`**（`critic-calibration-probe.ts --runs 1 --rubric-inversion`）：二分类 `TP=14 FP=0 TN=10 FN=0 TPR=1 TNR=1 J=1.00 action=ACCEPT rubricInversion=PASS`；**4 分类精确准确率 `18/24 (75.0%)`**（`supported: 10/10 = 100.0%`，`partially_supported: 6/11 = 54.5%`，`unsupported: 2/2 = 100.0% [predicted=8]`，`unverifiable: 0/1 = 0.0%`——全部 6 处差异均为更严格的 `unsupported` 降级，打破二分类天花板并暴露后续口径标定空间）。
- **外部/人工未决项（不冒充完成）**：跨厂商 `critic-calibration` 与异源 Judge 仍为 `exit 2 / NOT-RUN`；`waveE-eval-v4-spotcheck.md` 等盲审包待人工勾选签字（继续由 Wave D 后续卡跟踪）。

## Evidence

| 证据 | 层 | 覆盖失败类 | 结果 |
|---|---|---|---|
| `pnpm verify` | L0 静态门禁 | 链接/路径/预算/结构/图依赖/内容完整/tarball | **45/45 PASS** |
| `pnpm test`（全量）+ `test-index.test.ts` | unit / contract / vendor / mcp | 全量回归 + `tests/INDEX.generated.md` 同步 | **411/411 文件（3,641/3,641 用例）绿**（全量 `410/411` 后仅重生成索引并复验 `test-index` `3/3`；去重后受影响 10 文件 `100/100` 绿） |
| `pnpm test:mcp` | MCP 服务回归 | 领域透出与边界契约 | **5/5 文件，118/118 PASS** |
| `typecheck` / `lint:type-aware` / `lint` / `dup` / `release:check` | 静态卫生 | 类型/逃逸/重复代码/发布清单 | 全绿（5 工程，**0 克隆 / 548 文件**，`0.4.28`） |
| `export-dist.ts` / `pack.e2e.ts` | 打包与发布闭合 | 导出、13 `exports.*.types` NodeNext、tarball | **ALL PASS**（133 条目） |
| `mutation.e2e.ts` | 内存变异 | 守卫击杀率不退化（含 `M-GP2` 锚点对齐） | **40/40 KILLED**（0 survived, 0 unapplied, 166.7s） |
| `run-accept.e2e.ts` | 回执验收 | 场景 ①–⑪、冻结哈希绑定、自免阻断 | **ALL PASS** |
| `client-load.entry.ts --seed tests/fixtures/client-load-home` | 真 Chromium | 冷对账、几何、print、对比度、WS 1012 | **ALL PASS** |
| `snapshot-replay.entry.ts --read-only --layers a,b` | 回放冒烟 | 5 角色组装面/侧车/`manualTextForPreset` | **ALL PASS**（5/5 场景；同步后与镜像重建后双验） |
| `lib/client.js` / `lib/types/` Zod 检查 | 包体积与边界 | 客户端零 Zod 膨胀、Wave E `.d.ts` 零泄露 | `1,947,632 B`（**0 `zod`**）；`lib/types/` 零新增 `zod` |
| DeepSeek 真模型 `eval-v4` / `v4-e2e-01` / `critic-calibration` | 真模型评测 | 去剧透 7+1 硬题、多轮收敛与遥测、4 分类校准 | 见 §Consequences（`err=0 skip=0`；跨厂商 `exit 2 / NOT-RUN`） |
