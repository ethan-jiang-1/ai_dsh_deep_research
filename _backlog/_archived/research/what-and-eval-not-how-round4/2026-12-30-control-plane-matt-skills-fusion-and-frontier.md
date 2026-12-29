---
topic: 控制面腐烂审计、Matt Pocock 全局技能融合、Wave E–H 改观蓝图与 Frontier F1–F6
intent: 量化活跃控制面膨胀与双 OS 技能碰撞，产出零重复、反 Goodhart 的四波落地路线及仅需人类拍板的 6 项设计树决策（F1–F6）
---

# 控制面审计、Matt Pocock 技能融合、Wave E–H 蓝图与 Frontier（F1–F6）

> 核验基线：`HEAD eb66fdcd`（2026-12-30），对照全局 `~/mattpocock-skills/` 与 `~/.gemini/config/skills/`。本文件只提方案与待拍板 Frontier（F1–F6），待用户答复后再 promote 为 `_backlog/issues/` 的 `/goal` 卡。

---

## §1 活跃控制面膨胀（`1.95 MB`）与腐烂实证

| 控制面层 | 文件数 | 行数 | 体积 | 核心问题 |
|---|---:|---:|---:|---|
| 根 + 子树 `AGENTS.md` | 13 | 489 | `44.9 KB` | 根 `AGENTS.md` 6,203 B（相对精炼，保持 `+0 B` 红线） |
| `.agents/skills/`（12 `SKILL.md` + 1 ref） | 13 | 1,041 | `79.0 KB` | 与全局技能大面积重叠，且含多处断链与退役口径 |
| `docs/`（现行 md） | 31 | 3,820 | `462.1 KB` | `policy.md` §3.3 手抄 40+ 文件路径、`code-discipline.md` 46.2 否定/100L、`architecture.md:76-77` 仍写 11 类 Codec 与 `≤150 KB` |
| `_backlog/`（活跃 md） | 12 | 894 | `120.4 KB` | `triggers.md` `31.7 KB`、`issues/README.md` `25.7 KB`（含 35 条第二归档清单） |
| `notes/implemented/`（活跃！） | **149** | **10,695** | **`1,244.2 KB`** | **占整个活跃控制面 `64%`！** 12 月新增 `87` 篇，其中 `68` 篇是批次交付日志而非真 ADR；**`26` 篇（`236.6 KB`）全仓零引用** |
| `notes/rejected/` | 11 | 536 | `43.3 KB` | 精炼、高防复犯价值 |

### 1.1 `_backlog/triggers.md`（65 行，`42/65 = 64.6%` 已腐烂）

- **`29` 处死路径（横跨 `28` 行）**：反引号指向已被 `epoch-001..013` 压缩删除的 `_backlog/_archived/...` 路径（因非 Markdown 链接而漏过 `md-links`）；
- **`1` 行已明确完成**：第 65 行（支柱 4 治理减负）仍留旧 Wave 2 `stubAs 54 → 14`；
- **`12` 行事实过时**：如第 18 行仍写 `0.4.24`（已错过 4 次发版至 `0.4.28`）、第 28 行 `manual.md` `8,536 B`（现 `4,367 B`）、第 29 行 `dev-loop.md` `296L`（现 `153L`）、第 16 行 `readiness v2`（现 `v3`）、第 54 行 `971 tests`（现 `3,629`）、第 55/62 行仍引用已退役 `agent-team-profile`；
- **`1` 行违背退役词政策**：第 53 行仍含禁用词 `产品首屏`、`插件即产品`。

### 1.2 12 支仓级 `.agents/skills/` 实证缺陷与全局 Matt Pocock 技能碰撞

**已证实的破损路径/退役残骸与高否定密度**：
- [adding-a-research-role/SKILL.md](../../../.agents/skills/adding-a-research-role/SKILL.md) 第 31 行：仍指向不存在的 `runtime/harness-home/profiles/research/`（实际为 `deep-research`）及旧 `0.1.7`；
- [changing-ui-copy/SKILL.md](../../../.agents/skills/changing-ui-copy/SKILL.md) 第 49 行：仍指向不存在的 `src/lib/config-tables.ts` 及错误后缀 `i18n.test`/`locales.test`；
- [writing-a-gate/SKILL.md](../../../.agents/skills/writing-a-gate/SKILL.md) 第 44 行（**否定密度 `25.0/100L` 全技能最高**）：要求把反证写入登记表 `反证记录` 列，但 `gates-ledger.generated.md` 根本无此列；
- [exploratory-verification/SKILL.md](../../../.agents/skills/exploratory-verification/SKILL.md) 第 10、80 行（`9,728 B` 最大）：仍称 `当前轮 = 命名空间搬家卡` 并要求更新已退役的 `失败类账本`/`台账`；
- [bumping-vendor-pin/SKILL.md](../../../.agents/skills/bumping-vendor-pin/SKILL.md)：仍留 `agent-team-profile` 与 017/020 历史包袱；
- [running-a-research-run/SKILL.md](../../../.agents/skills/running-a-research-run/SKILL.md)（`8,528 B`）：与 `docs/guides/run-ops.md §0` 大段重复过程 HOW 并缓存 zstd 魔数；
- [docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md) 否定密度高达 **`46.2/100L`**；[docs/contracts/review-standards.md](../../../docs/contracts/review-standards.md) **`33.3/100L`**（并逐字复制全局 `code-review` 的 12 条 Fowler 坏味道）。

**双 OS 技能碰撞矩阵（仓级 `.agents/skills/` vs 全局 `~/.gemini/config/skills/`）**：

| 全局 Matt Pocock 技能 | 仓级重叠/冲突载体 | 诊断与建议 |
|---|---|---|
| `code-review` | `reviewing-a-delivery` + `review-standards.md` | 重复双轴流程与 12 条 Fowler 坏味道；且全局查找 `CODING_STANDARDS.md` 缺席 → 瘦身为仓级增量指针 |
| `tdd` + `codebase-design` | `adding-a-test-asset` + `docs/testing.md` | 四套自造分类法（五台阶 / C1–C12 / 三环四账五关 / W1–W5）与全局术语（禁 `boundary`）冲突 → 瘦身为仓级车道与武器映射 |
| `diagnosing-bugs` | `reproducing-a-failure`（源于 10-13 单次事故） | 与全局 10 级紧反馈环高度重复 → 收缩/退役单次事故技能 |
| `domain-modeling` | `docs/reference/glossary.md` + 149 篇 `notes/implemented/` | 全局查找根目录 `GLOSSARY.md` 缺席；`glossary.md` §二混 36 行实现路径；Note 被当作批次交付日志而非三门槛 ADR |
| `writing-for-agents` | 全仓控制面 | 违反沉淀清理、零环境缓存、正向目标替代粉红大象、短上下文预算四条准则 |
| **本仓专有（不可替代，保留）** | `adding-a-research-role` · `changing-node-topology` · `changing-ui-copy` · `running-a-research-run` · `bumping-vendor-pin` · `writing-a-gate` | 保留并清理死链、退役词与冗余 HOW（`using-a-probe` / `archiving-a-note` / `exploratory-verification` 同步去过期） |

---

> **Pass-2 红队核验已就绪**：本页路线与 Frontier 已按 [red-team-verification-and-deep-blueprint.md](2026-12-30-red-team-verification-and-deep-blueprint.md) 修正（1 处事实勘误 + 9 处施工暗雷全部拆雷完毕，F1–F5 升级为 F1–F6）。

## §2 四波零重复改观蓝图（Wave E → F → G → H）

> 按 `06-what-and-eval-not-how` 原则组织：**先修正智能体质量本体、补缺失认知工具与评测真尺子（E），再深化硬功夫与安全/性能底盘（F），然后建设写时防漏与验证减重（G），最后清淤控制面与双 OS 技能融合（H）**。每波均待 F1–F6 拍板后 promote 为 `/goal` 卡（单提交 `<= 25` 文件，禁裸代理数字退出门，必经 Fresh-Context `Spec + Standards + RS7` 三查）。

### Wave E · 智能体本体减法、真不变量门 C、3 支认知工具与诚实 Eval v4
- 按 **F1** 重构 `readable-schema.ts` 门 C 为双语纯不变量，**同步升级** `criticalRelapseIssues`（中英摘要节 ∪ 首 H2 节 ∪ 前 40 非空正文行 + ASCII 引号 + 英文绝对词）、`freeze-tool.ts:18` 双语 `CANONICAL_HEADER_POINTER_RE` 与语言感知篇幅上限。
- 按 **F2** **先升级 3 支窄工具前置能力**（`evidence_write_card` 补缺口卡 + 跨轮同 `source_url` 修订/保 provenance + 同步 `lens-fanout.js`；`leads_commit_index` 补 `mode: 'merge'` 与多节保留；`findings_commit_index` 补多行 `note`/`extra_sections`/自动 `lens_gaps`），再锁裸写（豁免 `_failed.md`）；并将 `plan.md` 瘦身为 **6 列极简表** + `图版本`/`protocol: vN`（退役 `budget` 与 `## 剩余工作`，保 `ResearchGraphTab`/`status-state`/`protocol-audit` 全绿）。
- 按 **F6** 新增 3 支零审批确定性工具（`research_calc`、`bundle_preflight`、`render_report_html` 接入 `present`）并硬拦 Critic PASS 前提前写 `final/readable.md` 与 `final/*.html`（根治 3/3 大 run R2→R3 同步内耗）。
- 实施运行态 Prompt 大减法：`manual-filter.ts` 覆盖 `scout`/`analyst`/`critic`；移出 Analyst 技能目录内的 `wave-execution`；删除未挂载工具/bash/`sha256` 粉红大象禁令；修 `[guard:brief-schema]` 坏指针与 `改说法` 矛盾；清零开发代号（`BUG-*`、`D17/18/28`、`0.2.2`、`门C`）。
- 重建诚实 **Eval v4**：修 `judge-calibration.ts` 让 `evidence_excerpt` 同受反泄题守卫并报 **4 分类准确率**；落地 Pass-2 设计的 **7+1 真实 run 硬题**（`v4-syn-01/02`、`v4-anl-01`、`v4-crit-01/02`、`v4-brf-01`、`v4-rd-01` ZH+EN、`v4-e2e-01` 真多轮含 `subagent` 与 `token/cost/turnCount/wallTimeMs` 遥测）；修复 Wave D 跟进卡的 3 处评测器边角；按 **F5** 以 **8–10 题盲态 A/B 15 分钟决策简报** 替代 336 KB / 568 复选框堆砌。

### Wave F · 硬功夫深化：安全/性能止血、真 6 大深模块、`MethodLibraryStore` 与正则造虫厂拆解
- 立即修复 `mcp/src/bootstrap.ts:108` 含空格 tarball 路径穿越绕过；拆解 `mcp/src/service.ts`（1,340L）并去 1s 同步全盘轮询，补齐 `artifacts.ts:493,516` 读取大小上限；收敛 `credential-status`（删 `mcp/` 克隆）/ `hitl-resolver` 与悬空 Promise/硬编码模型名。
- 落地 Pass-2 **真 6 大深模块**（`guards/`、`lib/review/`、`lib/run/` 替换 3 个 `export *` 假 barrel 并移出 DOM `draftInProgress`、`fetch-fallback/`+`doctor/`、`mcp/src/jobs/`、`mcp/src/bundle/`+`runtime/`，把 `domain.ts` 瘦回 `<350L`）；以 `mountCockpitBench`（DSH W1：`applyClient` + `SlotRegistry` + `LocaleRuntime` + `RemoteMock`，保持 `src/client/index.ts` 只导 `{ inject, apply }`）迁移 ~32–35 份组件/接线测试，并将 9 个客户端域 `.tsx` 沉入 `internal/` 由 Gate #45 自动锁死。
- 用单一 Layer-0 **`MethodLibraryStore`**（`useSyncExternalStore`）替代 `method-library/` 46 `useRef` 缠结；移除 `useGraphFeed` 5s 独立轮询、统一 `ResearchHeaderPill` 事件折叠、修 `useEvidencePreview` 渲染期重建与缺 `AbortSignal`、去重 `BUILTIN_LENS_IDS`。
- **严守 Host 独占边界**迁 `protocol-schema.ts`/`verdicts-schema.ts` 到 Zod（`+0 KB` 到 `lib/client.js`）；`credentials-parse.ts` 改用 `yaml@2.9.1`（配 `tsdown.config.ts` `nodeProtocol: true` 与 `attachDebugInfo: 'none'` 提至 `shared`）；`readiness.json` 增绑 **`reviewSha256`** 后再跳过读路径 `review.md` 散文解析（防 `BUG-1254` 裂脑）；统一 `drt_<slug>` 与路径归一化单源。
- 清退 `src/` 30 条可消豁免（9 条真不安全未校验收窄 + 21 条散落 `dsh-seam` 重复强转，并收拢 18 条 branded-ID）；扩展 `type-escape-ledger.ts` 封口 `unknown → NamedInterface` 单 `as` 盲区。

### Wave G · 写时防漏机制与验证架构真减重（回收 `~10.5k` LOC）
- 建设**跨面差分一致性套件**（同 bundle 联跑 Host Tool → Guards → Offline Gate → MCP → Client）与 **4 类高发缺陷共享 `fast-check` + 故障注入夹具**（路径/symlink/编码、Markdown 围栏与否定词、多写中间态回滚、异步瞬态错误/删除/切会话/重试）。
- 按 Pass-2 逐文件切割清单执行 **零安全损失减负（保守 `~10,499` LOC）**：`tests/checks/` RETIRE 33 + MERGE/SLIM 15（`docs-consistency` 623→~120L、`ci-workflow` 1.5kL 巴什元测试 → ~100L `yaml@2` 测试）+ KEEP 42；`checks/verify/` **45 → 39**（RETIRE 6 + SIMPLIFY 4，保留 `root-layout` 冻结门）；`checks/lib/` 安全删 14（严禁误删 4 处非 ES 调用方与 `smoke-lane`/`registry.json`）；`probes/analyze/` 删 7 零调用脚本；`tools/` 删 5 零调用脚本；消除 CI 空转（`tsconfig.scripts` `3→1`、`oxlint` `2→1`、`docs:check` `2→1`、`pnpm build` `2→1`）；将 `cockpit-locale`、`cli-exit` 与 350px/print/CSS Modules 作用域校验纳入 PR 防御面。

### Wave H · 控制面真减负与 Matt Pocock 双 OS 融合
- 按 **F3** 退役 `doc-paths` 对 `notes/implemented/` 的扫描与 **6 处反减法底线**（`a-docs.ts:344` `noteCount<50`、`f-repo.ts:298` `probe<20`、`scripts-typecheck`、`test-lanes`、`pack-mirror`、`test-surface`）；删 0 活文档破坏的 `test-path-redirects.json`(989L) + `waiver-metadata.json`(246L) 与零消费 `alignment-ledger.json`(1,373L)；按 `git mv` + `record-archive-seal.ts --write` 归档 **`~85–100` 篇**批次日志 Note（保留 `~45–64` 篇真 ADR，含 3 篇 `root-layout.json` 锁 + `run-bundle-charter.md`）；清理 `_backlog/triggers.md`（`65 → ~15` 活行）与 `_backlog/issues/README.md` 重复归档日志。
- 按 **F4** 修复仓级技能死链与退役残骸、瘦身重叠技能、去重 `docs/contracts/review-standards.md` 中重复的 Fowler 表格、更正 `docs/architecture.md:76-77` 与 `docs/policy.md` §3.3 路径缓存、对齐全局技能词表/标准指针；保持根 **`AGENTS.md` 净增 `<= 0 B`**。

---

## §3 红线（零妥协）

`vendor/dsh/` 绝对只读 · 原生 Agent Teams 主编排 · 禁建 `.claude/` / `CLAUDE.md` · 未经人类批准不动 `checks/root-layout.json` · 禁裸代理数字作 `/goal` 退出门 · 根 `AGENTS.md` 净增 `<= 0 B` · 缺凭据真模型硬 `exit 2`（严禁用 Mock 或 `n=1` 顶替）· 严禁向 `lib/client.js` 泄露 Zod。

---

## §4 待拍板 Design-Tree Frontier（F1–F6）

> 所有可查事实均已完成 Pass-2 源码与真 run 红队核验；以下仅列真正需人类拍板的产品/合同/治理取舍（回复 **`F1–F6 按推荐，promote 并开干`** 或逐项覆写即可进入 `_backlog/issues/` 建 Wave E–H 卡并用 `/goal` 驱动落地）。

1. **F1 · 读者版门 C（`readable-schema.ts`）放松为双语纯不变量？**
   - **`A`（推荐）**：门 C 仅锁真不变量（双语 canonical 指针、数字超集、限定词与 `CRITICAL` 驳回表述不复发、禁行内 `[来源:]` / `evidence/` / `drt_/` 路径），同步升级 `criticalRelapseIssues`（双语摘要节 ∪ 首 H2 ∪ 前 40 行 + ASCII 引号 + 英文绝对词）、`freeze-tool.ts:18` 双语指针改写与语言感知篇幅上限；取消 6 中文 H2 硬锁（降为默认软模板），放行英文与 `table-tennis` 级定制佳作。
   - `B`：保留现行 6 中文 H2 与 4,500 字硬锁（仅补英文版 6 个硬编码标题）。

2. **F2 · 工件与窄工具收敛（两步安全版）？**
   - **`A`（推荐）**：**(a)** 先补齐 3 支窄工具前置能力（`evidence_write_card` 缺口卡 + 跨轮同 `source_url` 修订/保 provenance + 同步 `lens-fanout.js`；`leads_commit_index` `merge` 模式与多节保留；`findings_commit_index` 多行 `note`/`extra_sections`/自动 `lens_gaps`），再锁 `evidence/*.md`、`leads.md`、`findings.md` 裸写（豁免 `_failed.md`）；**(b)** 将 `plan.md` 由 12 列+`## 剩余工作` 瘦身为 **6 列极简表**（保 `ResearchGraphTab`/`status-state`/`protocol-audit` 全绿，仅退役零消费的 `budget` 列与 `## 剩余工作`）。
   - `B`：保留双路径裸写与 12 列 `plan.md` 管道表校验。

3. **F3 · 控制面与元治理 `~10.5k` LOC 真减负？**
   - **`A`（推荐）**：退役 `doc-paths` 历史 Note 扫描与 6 处反减法底线、删 0 活文档破坏的 `test-path-redirects.json`/`waiver-metadata.json` 与死 `alignment-ledger.json`、退役 33 份冗余 `tests/checks/` + `ci-workflow` 1.5kL 巴什元测试 + 6 道低信噪比 L0 门禁（保留 `root-layout` 冻结门）、按 `git mv` + 封印归档 `~85–100` 篇批次日志 Note（留 `~45–64` 篇真 ADR）并清理 `triggers.md`（`65 → ~15`）。
   - `B`：仅修 `triggers.md` 死链，保留 `test-path-redirects.json`、`alignment-ledger.json`、`tests/checks/` 与 `149` 篇活跃 Note。

4. **F4 · 全局 Matt Pocock 技能融合与根布局边界？**
   - **子题 (a) 仓级技能瘦身**：**推荐 `A`** — 将与全局重叠的 3 支仓技能（`reviewing-a-delivery`、`adding-a-test-asset`、`reproducing-a-failure`）瘦身为全局 Matt Pocock 技能之上的薄仓级增量指针，保留 6 支本仓专有技能并修复全部死链。
   - **子题 (b) 根目录 `GLOSSARY.md` / `CODING_STANDARDS.md` 入口**：
     - **`B1`（推荐）**：不动冻结的 `checks/root-layout.json`，在现有 `AGENTS.md` 入口链（保持 `<= 0 B` 净增）中明示纯概念化的 `docs/reference/glossary.md` 与 `docs/contracts/review-standards.md` 对应全局技能语义。
     - `B2`：批准修改 `checks/root-layout.json`，新增根 `GLOSSARY.md` 与 `CODING_STANDARDS.md` 两个极薄指针文件，使全局技能零摩擦自动发现。

5. **F5 · Eval v4 硬题化、盲审重设计与 Wave D 跟进卡收编？**
   - **`A`（推荐）**：用 Pass-2 设计的 **7+1 真实 run 硬题 + token/cost/turn 遥测 + 8–10 题盲态 A/B 15 分钟决策简报** 替代 336 KB / 568 复选框堆砌，并将 [Wave D 活跃跟进卡](../../issues/2026-12-29-waveD-followup-eval-and-delivery-gaps.md) 的未签字盲审包与 3 处评测器边角收编进 Wave E 统一收口（跨厂商凭据 `exit 2` 独立保留）。
   - `B`：继续维持 336 KB 逐轮全量盲审包与独立 Wave D 跟进卡。

6. **F6 · 新增 3 支认知确定性工具 + PASS 前派生写守卫？**
   - **`A`（推荐）**：新增 **`research_calc`**（零审批比例/份额求和/排名计数/日期差/字数统计）、**`bundle_preflight`**（Critic 前一键引用绑定/跨文件漂移/僵尸日期/覆盖矩阵体检）、**`render_report_html`**（冻结后单源静态 HTML 渲染并接入 `present`），并硬拦 Critic PASS 前提前写 `final/readable.md` 与 `final/*.html`（根治 3/3 大 run R2→R3 同步内耗并一并关闭 Wave D 遗留的 HTML-after-PASS 政策项）。
   - `B`：不新增这 3 支工具，维持人工核对算术/HTML 与软提示。
