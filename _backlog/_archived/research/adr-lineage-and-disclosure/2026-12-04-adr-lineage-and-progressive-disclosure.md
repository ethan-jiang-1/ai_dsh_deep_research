---
topic: docs/decisions.md 的 ADR 角色、否决方案脉络、backlog/note 历史回溯与渐进式披露深度调研
intent: 盘清现行制度、定量缺口、真实失效案例与渐进式披露断点，为后续架构演进提供依据
---

# ADR 脉络、否决记忆与渐进式披露机制调研

> **最终定案指引（2026-12-04）**：本文件为首轮盘点诊断报告（记录一手量化事实、制度断点与真实失效实证）。文末 §6–§7 所列早期候选方向经二轮上游 `vendor/dsh` 原生源码考古与 SSOT 排雷后，**已收敛为最终定案**（否决平行 `docs/decisions/` 子目录与生成式 `adr-atlas` 索引，回归 `vendor/dsh` 原生 SSOT + 全仓统一找法 + `issue-to-note` 负知识吐出闭环），详见 [二轮架构定案蓝图](2026-12-04-dsh-native-ssot-decision-architecture.md) 与待落地问题卡 [2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md)。

## 1. 核心结论（Executive Summary）

对当前仓库（`docs/`、`notes/`、`_backlog/`、`checks/`、`tests/` 及上游 `vendor/dsh/`）的机制考古与定量盘点显示，当前文档体系呈现出鲜明的**不对称性**：

1. **「当前怎么用 / 怎么改」的渐进式披露很强，但「为什么这样选 / 为什么不选别的」的 ADR 脉络存在结构性断点。**
   - 根 [AGENTS.md](../../../../AGENTS.md) → [docs/README.md](../../../../docs/README.md) → 16 文件核心骨架（[D59](../../../../docs/decisions.md#d59)）对**现行规则与开发操作**实现了 1–2 跳可达。
   - 但在技术决策维度上，[D56](../../../../docs/decisions.md#d56)（2026-11-14）将 [docs/decisions.md](../../../../docs/decisions.md) 收敛为**纯路由台账**（决定列 `≤100` 字、路由列 `≤120` 字、全文件 `20 KB` 硬顶），把“为什么选 X、为什么放弃 Y”全部推给 `notes/`；而 `docs/AGENTS.md` 的 slop 清单又禁止 `docs/contracts/` 写“被否掉的局部备选”。结果是：**`docs/` 层几乎不承载“为何不选 Y”的脉冲记忆，而 `notes/` 层又严格禁止集中索引**。
2. **全仓已有 313 篇 Note（约 2.29 MB），但其中大部分决策记忆与否决记录已从顶层入口“隐身”。**
   - `notes/implemented/` 共 **127 篇**（1,119.7 KB），但只有 **38 篇（29.9%）** 被 `docs/decisions.md` 链接、**60 篇（47.2%）** 被 `docs/` 任意文档链接；有 **35 篇（27.6%）** 在 `docs/`、根文件、活跃 `_backlog/`、`.agents/skills/` 中**没有任何入链**（包括 18 篇 `architecture`/`feature` 决策 Note 中的多篇核心架构决定）。
   - `notes/rejected/` 共 **10 篇**（37.3 KB），但 `docs/decisions.md` **仅链接了 1 篇**（[D18](../../../../docs/decisions.md#d18) → [ui-skin.md](../../../../notes/rejected/feature/2026-09-24-ui-skin.md)）；有 **4 篇在活入口与 `docs/` 中零引用**（其中 2 篇在全仓活面零引用）。
   - `notes/archived/` 共 **176 篇**（1,134.4 KB，占总 Note 篇数的 **56.2%**），其中承载着 **9 条活跃 D 号**（`D4, D9, D14, D15, D17, D21, D22, D23, D27`）唯一关联的 Note 理由与被否决方案（例如 `D27` 的 `A0–A3 / P0–P3` 否决论证），但 `notes/archived/` 被定性为“冻结快照、不作当前权威”。
3. **真实失效实证已出现：`workflow` 否决重启与 `notes/rejected/` 脱节。**
   - [2026-09-30-workflow-adoption.md](../../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md)（2026-10-02 修订）明确写出了开放 `workflow` 的「受控内线轨」三条重启条件；该文件在 `docs/` 与活跃 `_backlog/` 零入链。
   - 2026-11-10 落地的 [D45](../../../../docs/decisions.md#d45)（[2026-11-10-wave-execution-lens-fanout.md](../../../../notes/implemented/architecture/2026-11-10-wave-execution-lens-fanout.md)）事实上完全按「受控内线轨」把 `workflow` 挂进了 `analyst` 路径，却**既没有链接那篇否决 Note，也没有按 [notes/rejected/AGENTS.md](../../../../notes/rejected/AGENTS.md) 规则将其吸收并删除**——至今该否决件仍在 `notes/rejected/` 孤立躺着，与现行系统现实打架。
4. **`_backlog/` 推敲与 `notes/` 写作缺少“先核历史 ADR 与否决边界”的显式入口与硬动作。**
   - 推敲卡模板（[_backlog/issues/README.md](../../../issues/README.md)）没有「历史 ADR / 否决边界核对」栏位；[notes/AGENTS.md](../../../../notes/AGENTS.md) 的「取代检查」只要求搜“活动树”；而 `docs/decisions.md` 按时间编号（`D1–D65`）平铺且已占满 `20 KB` 硬顶的 **87.3%（17,877 B）**，无法作为按领域渐进披露的 ADR 导航图。

---

## 2. 制度考古与上游对照（机制从何而来）

### 2.1 三角分工与 D56 纯路由化

本仓在 [D56](../../../../docs/decisions.md#d56)（[2026-11-14-decisions-routing-ledger.md](../../../../notes/implemented/process/2026-11-14-decisions-routing-ledger.md)）确立了「一处事实一个家」的三分架构：

| 层次 | 回答什么 | 唯一家 | 当前规模 / 约束（实测） |
|---|---|---|---|
| **现行合同层** | 现在是什么、怎么做 | `docs/architecture.md`、`testing.md`、`policy.md`、`contracts/`、`guides/` | 16 核心骨架（[D59](../../../../docs/decisions.md#d59)）；`docs/AGENTS.md` 禁止写变更史与“被否掉的局部备选” |
| **路由台账层** | 哪条决定、去哪读 | [docs/decisions.md](../../../../docs/decisions.md) | 65 行（62 已定 + 3 已退役）；`decisions-now.test.mjs` 强制 `决定 ≤100 字`、`路由 ≤120 字`、`≤20 KB`、每行 `≥1` 条非冻结跟踪链接 |
| **理由与负知识层** | 为什么选、输掉了什么 | `notes/implemented/`、`notes/rejected/`、`notes/archived/` | 313 篇（2.29 MB）；`note-format` 强制 `## Alternatives considered`；**禁止建 `notes/INDEX.md`** |

D56 当时解决的是“真实疼痛”：旧 `decisions.md` 把合同参数和理由全塞进表格，膨胀到 `32,734 B`（单行依据列达 `220–260` 字），导致双份事实漂移。但 D56 的副作用是：**它把 `decisions.md` 压缩成了一张失去“不选什么”上下文、且几乎不覆盖 `notes/rejected/` 与半数以上 `notes/implemented/` 的纯序号表。**

### 2.2 与上游 `vendor/dsh`（`dsh-v0.2.1-rc.5`）的关键差异

对照 `vendor/dsh/docs/` 与 `vendor/dsh/.agents/notes/`（只读权威）：

| 维度 | 上游 `vendor/dsh/` | 本仓现状 | 产生的结构性张力 |
|---|---|---|---|
| **ADR 总台账** | **不存在 `decisions.md`** | 自建 `docs/decisions.md`（D1–D65），受 `decisions-now.test.mjs` 约束 | 承担了“总决定索引”心智期待，却又被 D56 限制只能做 ≤100 字纯路由 |
| **中层领域文档** | `docs/subsystems/` + `docs/defensive-patterns/` + `docs/persistence-changes/` + 11 份自动生成目录 | 8 份 `docs/contracts/` + 3 份 `.generated.md` | 合同数量少而精，但**没有承载“子系统历史选型对比与禁区”的中层载体** |
| **Notes 位置与索引** | `.agents/notes/`（924 归档 + 296 已实现 + 42 提案 + 8 否决）；禁止 `INDEX.md` | 顶层 `notes/`（人机共面，176 归档 + 127 已实现 + 0 提案 + 10 否决）；沿用禁止 `INDEX.md`（`note-tree.mjs` 把守） | 本仓 `notes/` 同时肩负人读 ADR 记忆库职责，但没有上游 `subsystems/` 分流，313 篇全靠 `rg` 盲搜 |
| **Notes 生命周期宪章** | 仅 `.agents/notes/`、`implemented/`、`archived/` 有 `AGENTS.md` | 4 个生命周期目录全部强制有 `AGENTS.md`（`note-status` 把守） | 写 Note 时规矩清楚，但“写前去哪找历史 ADR”仍只查活动树 |
| **归档与冻结机制** | `archived/` 三语 triplet + `sha256` 封印；活面可链但 `postmortem` 在 `docs/postmortem/` | `archived/` 单语 `sha256` 封印（`note-seal`）；`postmortem/` 并入 `archived/`；新增 `archived-note-pointer`（227 条 JSON 登记） | 任何活面链接 `notes/archived/` 都必须手工登记 `checks/archived-note-pointers.json`（62.8 KB），客观上抑制了对归档 ADR 的引用 |
| **推敲工作区** | 无 `_backlog/`（走 GitHub Issues/PR） | 自建 `_backlog/{issues,bugs,research,methods,triggers.md,_archived}`（D19/D24） | 单人文件工作流中 `_backlog/` 是新路径诞生的主现场，但它与 `decisions`/`notes/rejected` 之间缺少制度化闭环 |

### 2.3 现行机械门禁实际把守了什么、没把守什么

通过核查 [a-docs.mjs](../../../../checks/verify/gates/a-docs.mjs)、[c-notes.mjs](../../../../checks/verify/gates/c-notes.mjs)、[f-repo.mjs](../../../../checks/verify/gates/f-repo.mjs)、[backlog-liveness.mjs](../../../../checks/lib/repo/backlog-liveness.mjs) 与 [decisions-now.test.mjs](../../../../tests/checks/repo/decisions-now.test.mjs)：

- **已机械把守的**：
  - `decisions-now.test.mjs`：`decisions.md` ≤20 KB、D 号连续、决定列 ≤100 字、路由列 ≤120 字、已定行至少 1 条非冻结活链接、已退役行带 `#dN` 取代者。
  - `doc-drefs`：live 文档中 `Dn` 链接语法必须指向 `docs/decisions.md#dn`。
  - `note-tree` & `note-format` & `note-graduation-rewrite`：Notes 目录闭集、头四行格式、`## Problem` 起首、`## Alternatives considered` 必填（4 篇例外：1 篇 2026-09-25 历史 `implemented` 缺节、3 篇早期 `rejected` 缺节）、`implemented` 禁未来时态/计划标题。
  - `note-owner`：每篇 `notes/implemented/` 至少有一条往返 `docs/` / `AGENTS.md` / `tests/` / `checks/` 的链接（预警线 145 篇）。
  - `doc-paths`（notes 现在时段）：`notes/implemented/` 的 `Problem/Decision/Consequences` 里的内联路径必须有效（历史节如 `Alternatives considered` 豁免）。
  - `archived-note-pointer`：活面引用 `notes/archived/` 必须登记到 `checks/archived-note-pointers.json`。
  - `backlog-liveness`：卡片状态镜像、结论倾向闭集、`待落地` 非空 `## 验收标准` 与 `去向`、bug `fix-evidence` 与 `guard.path` 存活。
- **完全没有把守的（软盲区）**：
  - `docs/decisions.md` 是否覆盖了核心架构/功能决定（无覆盖度检查——67 篇 `implemented` 和 9 篇 `rejected` 游离于台账之外完全绿）。
  - `notes/rejected/` 没有任何入链要求（不像 `implemented` 有 `note-owner`），也没检查当新决定采纳同类方案时是否核销或互链旧否决件。
  - `_backlog/` 立卡或推敲时是否检索/引用了相关 `D#` 与 `notes/rejected/`。

---

## 3. 盘面实测诊断（定量数据与失效实证）

### 3.1 定量盘点（2026-12-04 仓库实测）

1. **`notes/` 规模与分布（总计 313 篇，约 2.29 MB）**：
   - `notes/implemented/`：**127 篇**（1,119.7 KB）——`architecture` 19、`bug-fix` 31、`feature` 16、`process` 41、`testing` 20。
   - `notes/rejected/`：**10 篇**（37.3 KB）——`architecture` 2、`feature` 3、`process` 4、`simplification` 1。
   - `notes/proposed/`：**0 篇**（0 KB）。
   - `notes/archived/`：**176 篇**（1,134.4 KB）——`architecture` 18、`bug-fix` 19、`feature` 18、`process` 82、`simplification` 2、`testing` 37。
2. **`## Alternatives considered` 覆盖度**：
   - 137 篇活跃 Note（`implemented` + `rejected`）中 **133 篇**包含 `## Alternatives considered` 节（`alternatives-not-recorded` 历史占位符实测仅 1 篇在更早写法前，严格占位注释 `0` 篇，说明绝大部分 Note **其实记录了“为什么没选别的”**，只是这些内容被埋在散落文件里，没有被组织进可检索/可披露层）。
   - 全部 10 篇 `notes/rejected/` 均写了重启/重议/复活条件。
3. **`docs/decisions.md` 覆盖与容量实测**：
   - 字节数：**17,877 / 20,480 B（87.3%）**，仅剩 2,603 B 余量（在 D63 时已从 16 KB 提过一次顶，当时只剩 35 B；按当前平均 ~275 B/行，**约再加 9 条 D 号即再度撞墙**）。
   - 62 条活跃 D 号中：
     - **9 条**（`D1, D2, D3, D5, D6, D7, D8, D10, D13`）零 Note 链接（仅链向 `docs/` 或 `notes/README.md`）；
     - **9 条**（`D4, D9, D14, D15, D17, D21, D22, D23, D27`）唯一关联的 Note 已经进入 `notes/archived/`；
     - 仅 **1 条**（[D18](../../../../docs/decisions.md#d18)）链向 `notes/rejected/`。
   - **大量核心架构与产品决定不在 `decisions.md` 中**：在 35 篇 `implemented/architecture` 与 `implemented/feature` Note 中，有 **18 篇**未被 `docs/decisions.md` 收录（例如 [search-fallback-seam](../../../../notes/implemented/architecture/2026-09-27-search-fallback-seam.md)、[plan-review-gate](../../../../notes/implemented/feature/2026-10-07-plan-review-gate.md)、[research-method-config](../../../../notes/implemented/feature/2026-10-12-research-method-config.md)、[rerun-version-face](../../../../notes/implemented/feature/2026-10-23-rerun-version-face.md)、[state-machine-and-contract-architecture](../../../../notes/implemented/architecture/2026-11-23-state-machine-and-contract-architecture.md)、[cockpit-ux-ui-native-upgrade](../../../../notes/implemented/feature/2026-11-26-cockpit-ux-ui-native-upgrade.md)、[cockpit-ux-v2-and-dsh-showcase](../../../../notes/implemented/feature/2026-11-28-cockpit-ux-v2-and-dsh-showcase.md)、[hero-headline-harness-branding](../../../../notes/implemented/feature/2026-12-03-hero-headline-harness-branding.md)）。
   - 全量 **127 篇 `implemented` Note 中，35 篇（27.6%）**在全部活入口（`docs/`、根文件、活跃 `_backlog/`、`.agents/skills/`）中**零入链**——它们靠出链到 `tests/` 或 `checks/` 通过了 `note-owner` 门禁，但任何从入口文档顺藤摸瓜的读者都看不见它们。

### 3.2 `notes/rejected/` 的可达性盲区与真实失效实证

10 篇否决 Note 在活入口（`docs/`、活跃 `_backlog/`、`.agents/skills/`、`notes/implemented/`）的入链盘点：

| 否决 Note | 活入口入链现状 | 暴露的问题 |
|---|---|---|
| [synthesizer-role](../../../../notes/rejected/architecture/2026-09-24-synthesizer-role.md) | 3 处（`contracts/roles.md` 等） | 绑定在合同页的，可达性好 |
| [floor-gates](../../../../notes/rejected/process/2026-09-24-floor-gates.md) | 2 处（`contracts/methodology-mapping.md` 等） | 同上 |
| [ui-skin](../../../../notes/rejected/feature/2026-09-24-ui-skin.md) | 2 处（`decisions.md#d18` 等） | 唯一进了 `decisions.md` 的否决件 |
| [network-vanilla-restore](../../../../notes/rejected/simplification/2026-10-13-network-vanilla-restore.md) | 2 处（`guides/run-ops.md`、`triggers.md`） | 绑定操作指南与触发器，可达性好 |
| [workflow-adoption](../../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md) | 仅 `backlog-methodology-absorption.md` 1 处（`docs/` 零链） | **已发生实质性脱节（见下）** |
| [browser-use-adoption](../../../../notes/rejected/feature/2026-09-30-browser-use-adoption.md) | 仅 `backlog-methodology-absorption.md` 1 处（`docs/` 零链） | `docs/` 与 `_backlog/` 活面不可见 |
| [frontmatter-caliber-gate](../../../../notes/rejected/process/2026-09-24-frontmatter-caliber-gate.md) | 仅 `backlog-methodology-absorption.md` 1 处（`docs/` 零链） | 同上 |
| [hitl-feedback-protocol](../../../../notes/rejected/feature/2026-10-06-hitl-feedback-protocol.md) | 仅 `plan-review-gate.md` 1 处（`docs/` 零链） | 同上 |
| [channel-restart-selfheal](../../../../notes/rejected/process/2026-10-12-channel-restart-selfheal.md) | **0 处**（全活面零引用） | 纯孤岛，必须正好搜对文件名或关键词才看得到 |
| [gate-registry](../../../../notes/rejected/process/2026-10-23-gate-registry.md) | **0 处**（全活面零引用） | 纯孤岛，重新提议门禁注册表时极易忽略 |

> **真实失效实证（`workflow-adoption` vs D45）**：
> [2026-09-30-workflow-adoption.md](../../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md) 于 2026-10-02 根据 `vendor/dsh` 源码重写了 `## 重启条件`，精确划分了「主通道轨」与「受控内线轨（1. 某角色 preset 内挂两行 `workflow-ptc + tool-workflow` 不替代主通道；2. 封闭无 HITL 子任务域；3. 实证疼痛 + 显式 `maxTotalAgents` 上限）」。
> 2026-11-10 的 [D45](../../../../docs/decisions.md#d45)（[2026-11-10-wave-execution-lens-fanout.md](../../../../notes/implemented/architecture/2026-11-10-wave-execution-lens-fanout.md)）恰好就是按这三条把 `workflow` 挂进 `analyst` / `research-wave` 落地的——但新 Note 全文未提旧否决件，也未按 [notes/rejected/AGENTS.md](../../../../notes/rejected/AGENTS.md)（「复活条件被满足并落地后，本条目不再是否决——把独有理由吸收进新 owner，然后删除」）核销旧件。**因为没有索引把两者连起来，连同一仓库的后续开发都绕过了那篇孤立的否决 Note。**

### 3.3 「为什么没选别的」在四层中的失落链路

1. **在 `docs/decisions.md`**：D56 规定只能写 `≤100` 字结论 + 路由链接。部分条目写了“不做什么”（62 条中有 40 条含否定词），但**几乎不写“被拒绝的备选方案是什么、为什么输、什么条件重议”**。
2. **在 `docs/contracts/`**：[docs/AGENTS.md](../../../../docs/AGENTS.md)（slop 清单第 5 条）禁止写“被否掉的局部备选”，要求“只写现在是什么”。虽有个别合同主动链接了 `rejected/`（如 `roles.md` → `synthesizer-role`、`methodology-mapping.md` → `floor-gates`），但这全靠作者自觉，没有结构要求。
3. **在 `notes/implemented/`**：虽然 126/127 篇都写了 `## Alternatives considered`，但其中 67 篇不在 `docs/` 任何链接里、89 篇不在 `decisions.md` 里；而且同机制多次演进后，决定散落在多篇时间序 Note 里（例如检索与抓取、驾驶舱架构各有 5–8 篇相关 Note），读者不逐篇翻读根本拼不出完整脉络。
4. **在 `notes/archived/`**：9 条活跃 D 号（`D4, D9, D14, D15, D17, D21, D22, D23, D27`）及多条核心演进链（如 `client-ui.md` §7 引用的 6 篇）的“当时为什么这样选、否决了哪几套方案”已被封印进 `notes/archived/`。按 `notes/archived/AGENTS.md`，这里“不再可能指导未来变更”，但事实上这些架构边界（如 D17 harness/bundle 分离、D22 零外部服务依赖、D27 阶梯前缀消歧）至今仍在约束每一轮开发。

---

## 4. 渐进式披露（Progressive Disclosure）与可检索性评估

用「一个没有前置会话记忆的 agent 或新维护者，想找某件事时经过几跳、读多少噪音」来检验当前结构：

### 4.1 做得好的维度（保留不要破坏）

- **操作/合同维度的 L0 → L1 路由清晰**：根 `AGENTS.md`（~9.6 KB / 16 KB 上限）首屏 1 跳直达 `docs/README.md`、“30 秒按问题找入口”与 5 个高频起点；各目录 `AGENTS.md` 实现“进入哪层就自动加载哪层规则”，且受 `doc-budgets` UTF-8 字节预算控制（无单行段落墙）。
- **代码/测试/探针资产已实现生成式披露**：`docs/reference/{package-catalog,cockpit-registry,gates-ledger}.generated.md`、`probes/INDEX.generated.md`、`tests/INDEX.generated.md` 让代码层资产一跳可查、零漂移。

### 4.2 渐进式披露失效的五个断点（针对 ADR 与技术脉络）

| 断点 | 现象与实测事实 | 为什么“不容易让人查到该找的内容” |
|---|---|---|
| **断点 1：缺乏按域组织的 L1.5 ADR 地图** | `docs/decisions.md` 是按时间递增编号的 65 行流水账（架构、测试、UI、backlog 流程、发布、bug 口径全部混排） | 想知道“关于检索/驾驶舱/测试/工作流历史上全部决定与否决”，必须通读全表 65 行，且仍然漏掉 70% 的 `implemented` Note 和 90% 的 `rejected` Note。 |
| **断点 2：“禁止 `notes/INDEX.md`”脱离本仓规模现实** | 上游 `vendor/dsh` 用 `docs/subsystems/` + `persistence-changes/` + `defensive-patterns/` 承接了中层领域脉络，所以 `.agents/notes/` 不需要总目录；本仓没有对应中层，却照搬了禁止 `INDEX.md`（`note-tree.mjs` 拒绝），同时积累了 313 篇 Note（2.29 MB） | 想查“以前有没有讨论过某技术路线”，没有一页轻量目录可先扫标题/主题/结论/否决项，只能靠 `rg` 猜关键词；一旦换了措辞（如 `synthesizer` vs `综合角色`、`floor` vs `数值下限`、`workflow` vs `wave`、`channel-restart` vs `自愈`），检索立即漏检。 |
| **断点 3：默认检索边界把 `notes/` 与 `archived/` 挡在外面** | 根 [AGENTS.md](../../../../AGENTS.md) 布局表最后写“搜索限定 `packages/`、`tests/`、`checks/`、`docs/`”；[notes/AGENTS.md](../../../../notes/AGENTS.md) 取代检查写“先搜**活动树**” | agent 按指令默认不搜 `notes/`，就算搜 `notes/` 也容易只搜 `implemented/` 忽略 `archived/`（176 篇）与 `rejected/`（10 篇），从而错过 D4/D9/D14/D15/D17/D21/D22/D23/D27 的真实论证和历史踩坑。 |
| **断点 4：`docs/README.md` 弱化了决策与否决入口** | [docs/README.md](../../../../docs/README.md) 的“30 秒表”把 `decisions.md` 放在最后一行与 `commands.md`/`policy.md` 并列；“文档地图”表完全未列 `notes/` 及其四层分工 | 新读者从入口地图看，`decisions.md` 像个附录字典，看不出它是全仓技术脉络总开关，也不知道去 `notes/rejected/` 避坑。 |
| **断点 5：`archived-note-pointer` 与 `decisions.md` 20 KB 天花板的制度摩擦** | `checks/archived-note-pointers.json` 已有 227 条（62.8 KB）；`decisions.md` 已占 17.9 KB / 20 KB（87.3%） | 一方面，活文档或 `_backlog/` 卡每次链接一篇有用的冻结历史 ADR 都要加一条 JSON 登记，形成“不如不链”的阻力；另一方面，`decisions.md` 纯按单表平铺，再增 ~9 条 D 号就会再次爆预算，更不可能放进“为何不选 Y”的摘要。 |

---

## 5. `_backlog/` 推敲与 `notes/` 写作防止“重踩错误技术路径”的缺口

逐一核对了 [_backlog/AGENTS.md](../../../AGENTS.md)、[_backlog/README.md](../../../README.md)、[issues/README.md](../../../issues/README.md)、[methods/README.md](../../../methods/README.md)、[methods/requirements-elicitation.md](../../../methods/requirements-elicitation.md)、[methods/requirements-probes.md](../../../methods/requirements-probes.md)、[methods/requirements-synthesis.md](../../../methods/requirements-synthesis.md)、[methods/issue-to-note.md](../../../methods/issue-to-note.md)、[triggers.md](../../../triggers.md)、[notes/AGENTS.md](../../../../notes/AGENTS.md) 及 [.agents/skills/reviewing-a-delivery/SKILL.md](../../../../.agents/skills/reviewing-a-delivery/SKILL.md)：

1. **入口与模板无“历史 ADR 核对”槽位**：
   - [_backlog/issues/README.md](../../../issues/README.md) 骨架有 `## 已知与未决`、`## 方案与取舍`、`## 判据形状`、`## 验收标准`，但**没有显式要求或字段记录“已核对哪些既有 D 号 / `notes/rejected/` / `triggers.md` 边界”**。是否查到历史 ADR 全靠执行者记忆（例如 [2026-12-04-manager-research-sidebar-ux.md](../../settled_issues/2026-12-04-manager-research-sidebar-ux.md) 主动引用了 D10/D18，但机制上并无强制检查点）。
2. **`methods/` 指路偏斜**：
   - [requirements-elicitation.md](../../../methods/requirements-elicitation.md) 第 44 行写“Search by domain concept for an existing card, implementation or rejection”，但第 61 行把 canonical decisions 路由到 `docs/README.md` 而不是直接指向 `docs/decisions.md` 与 `notes/rejected/`；[requirements-synthesis.md](../../../methods/requirements-synthesis.md) 比较候选方案时，未把“核对 `notes/rejected/` 复活条件与 `decisions.md` 禁区”列为必过动作。
3. **`notes/` 的“取代检查”缺 `rejected/` 与 `D#` 核销闭环**：
   - [notes/AGENTS.md](../../../../notes/AGENTS.md) 只检查“活动树里覆盖同一决定或同一机制的旧 Note”，没有要求“检查本决定是否落入某篇 `notes/rejected/` 的复活条件、或修订了某条 `D#` 路由与否决清单”。
   - [.agents/skills/reviewing-a-delivery/SKILL.md](../../../../.agents/skills/reviewing-a-delivery/SKILL.md) 第 120 行虽检查“旧 Note 一致性”，但发生在**交付前**，如果路线选错了，此时代码已经写完。
4. **`_backlog/triggers.md` 与 ADR 的角色错位**：
   - [triggers.md](../../../triggers.md)（71 行）记录的是“运行态/交付态工作中可直接观察到的重议信号”，对“何时重修/重开某个局部取舍”非常有效，但它按时间倒序混合了大量 bug 观察与微调触发，**不能替代按子系统整理的“技术路线边界与否决清单”**。

---

## 6. 首轮候选方向（历史讨论记录——最终裁决见二轮定案蓝图）

> **裁决状态（2026-12-04 已定案）**：下列方向 A–D 为首轮诊断后提出的初始候选空间。经二轮深挖 `vendor/dsh`（1,270 篇 Note 规模）一手原生机制后，**方向 B（机器生成 `adr-atlas.generated.md` / `notes/INDEX`）与另建平行 `docs/decisions/<domain>.md` 目录已被明确否决**（避免 SSOT 双源冲突与背离上游）；其余方向已整合重构为最终方案，执行请一律以 [2026-12-04-dsh-native-ssot-decision-architecture.md](2026-12-04-dsh-native-ssot-decision-architecture.md) 与问题卡 [2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md) 为准。

为同时满足用户提出的三个目标——**① `decisions.md` 成为真正的 ADR 脉冲枢纽（含“为何选 X”与“为何不选 Y”）；② `_backlog/` 推敲与 `notes/` 写作能清楚对齐历史 ADR、不重选错路；③ 架构真正支持按主题渐进式披露**——梳理出四项可正交组合的改造杠杆，各有不同代价与上游对齐度：

### 方向 A：重塑 ADR 台账与“为何不选别的”载体（解决脉络与 20 KB 天花板）

- **方案 A1（纯增量，不动 `decisions.md` 单文件形态）**：
  - 给 `docs/decisions.md` 引入**按领域/子系统分组**（如：`架构与组合边界`、`协作与研究方法`、`驾驶舱 UI`、`运行态与数据契约`、`验证与门禁制度`、`发布与交付`、`工程治理与文档`），保留 `<a id="dN"></a>DN` 编号与锚点兼容性，**不再按时间流水账混排**；
  - 把“不选什么 / 否决理由指针”显性化（例如在 `依据/出处` 或精简第 4 列标出关联的 `rejected` Note / 关键输掉备选一句话，或将长青架构 ADR 从 `notes/archived/` 中提取/链接到活面）。
  - *局限*：仍受制于单文件 20–32 KB 上限，依然无法容纳 127 篇 `implemented` 和全部 `rejected` 的细节。
- **方案 A2（两层 ADR 架构：`decisions.md` 作“L1 领域宪法总览” + 生成式/分域 ADR 档案作“L1.5 完整脉冲”）**：
  - `docs/decisions.md` 保留核心架构/产品/工程原则（D 号）并按**领域分节**，每条补齐**极简负向边界（不选什么 / 适用条件）**；
  - 新增一个**确定性生成式全景索引**（见方向 B），让 D 号以外的 60+ 篇重要 `implemented` 与全部 10 篇 `rejected` 都能 1 跳被按域检索到，而不需要把每件事都强塞进 `decisions.md` 撑爆 20 KB 上限。

### 方向 B：用“机器生成索引”破解 313 篇 Notes 的无索引死结

- 上游与本仓之所以禁止手写 `notes/INDEX.md`，核心理由（见 `notes/README.md` §布局与命名）是“重复路径元数据，且让无关 Note 变更争抢同一个生成文件”。
- **但本仓已经用 `pnpm docs:gen` + `docs:check` 成熟地解决了同类问题**（`package-catalog.generated.md`、`cockpit-registry.generated.md`、`gates-ledger.generated.md`、`probes/INDEX.generated.md`、`tests/INDEX.generated.md`）。
- **可选做法**：新增一个轻量提取脚本（纳入 `pnpm docs:gen` 或 `notes` 只读视图，如 `docs/reference/adr-atlas.generated.md` 或 `notes/INDEX.generated.md`——若放 `docs/reference/` 连 `note-tree.mjs` 禁止 `notes/INDEX.md` 的上游规则都不用破），按 **`class` / 主题域** 自动汇总全部 `implemented/`、`rejected/`、`proposed/`（以及可选的带 D 号/架构 `archived/` 摘要）：
  - 每条只抽：**标题 + 状态（`implemented` / `rejected — 理由`）+ `## Problem` 首句 + `## Alternatives considered` 粗体选项列表 + 重议/复活条件 + 关联 D 号**。
  - **渐进式披露效果**：任何人/agent 想查某方向历史，只需 **1 跳打开一份 ~15–25 KB 的结构化索引**，即可扫清“做过什么、否决过什么、输掉过什么、去读哪篇全文”，彻底摆脱 `rg` 盲猜关键词；且因为是确定性生成物（只在跑 `docs:gen` / 收尾时刷新），不违反“一处事实一个家”。
  - *需权衡*：与上游 `vendor/dsh`“无 notes 索引”规则的显式偏离登记（如果放 `docs/reference/adr-atlas.generated.md` 则属于 `docs/reference/` 自动生成参考物，仅需遵循 `docs/AGENTS.md`）。

### 方向 C：把“历史 ADR 核对”钉入 `_backlog/` 与 `notes/` 的工作流入口

1. **`_backlog/` 推敲前置**：
   - 在 [_backlog/issues/README.md](../../../issues/README.md) 的开卡骨架 `## 已知与未决` 下增加固定提示项「**历史 ADR 与否决边界核对**（已查 `decisions.md` / `notes/rejected/` / 相关 `implemented`）」（仅推敲新方案时填写，不设为机械阻塞，避免变成官僚手续）；
   - 修正 [methods/requirements-elicitation.md](../../../methods/requirements-elicitation.md) 第 61 行与 [methods/requirements-synthesis.md](../../../methods/requirements-synthesis.md)，明确直接指向 `docs/decisions.md`、`notes/rejected/` 与生成的 ADR 索引；
   - 让 [AGENTS.md](../../../../AGENTS.md) 布局表“搜索范围”显式纳入 `notes/`（至少 `notes/implemented/` 与 `notes/rejected/`）。
2. **`notes/` 写作与核销闭环**：
   - [notes/AGENTS.md](../../../../notes/AGENTS.md) §取代检查由“搜活动树”扩展为：**先查 `decisions.md` + `notes/rejected/` + `notes/implemented/` +（如相关 D 号指向冻结层）对应 `notes/archived/`**；
   - 明确**复活核销动作**：当新决定落入某篇 `notes/rejected/` 的重启条件时，必须在同 diff 吸收并处置旧 `rejected/` Note（先扫出并补修如 `2026-09-30-workflow-adoption.md` 的历史债）。

### 方向 D：修复“重要架构理由被过早归档进黑洞”的语义断层

- 重新审视 9 条仅链 `notes/archived/` 的 D 号（`D4, D9, D14, D15, D17, D21, D22, D23, D27`）与 `docs/contracts/client-ui.md` §7 的历史指针：
  - **真问题**：很多 `archived/` Note（如 `2026-09-24-run-bundle-drt-separation.md`、`2026-09-24-deep-research-harness-analysis.md`、`2026-10-21-six-dim-hygiene-round.md`）之所以被归档，是因为当时实现结束了，但它们承载的**负知识与“为何不选 Y”至今仍是系统核心约束**——按 `notes/archived/AGENTS.md` 自己的标准（“仍在指导未来 / 负知识 / 所有权边界引用者留活跃”），这批核心架构 ADR 其实不该沉在冻结层，或者其核心“为何不选 Y”摘要应升入现行 `docs/contracts/`（新开一节如 `## 设计边界与已否决路线`）或活 ADR 索引。
  - 这样也能顺手减负 `checks/archived-note-pointers.json`（227 条登记中大量是为这些高频架构理由打的补丁）。

---

## 7. 首轮三个核心问题的最终裁决（2026-12-04 已拍板）

1. **`docs/decisions.md` 本身怎么走？** → **已裁决**：降维为按 6 域分节的跨切面宪法短锚（保留 `D1–D65` 锚点零断链、严控新 D 号准入、移除固定 20 KB 总字节死顶改守单行密度，32 KB 拆域重议条件登记至 `_backlog/triggers.md`）；**否决**新建生成式 `adr-atlas.generated.md`，以 `notes/` 作为唯一 ADR 正本并配 `.rgignore` 屏蔽 `notes/archived/`。
2. **`docs/contracts/` 对“被否掉备选”的规则怎么定？** → **已裁决**：继续禁止在合同页复述长篇推理过程（守住 SSOT），**明确允许并要求**各域合同页用极短指针链接挂靠本域核心 `notes/implemented/` 与全部活跃 `notes/rejected/`。
3. **`_backlog/` 与 `notes/` 的防误选动作做到多硬？** → **已裁决**：**机械门禁 + 全仓统一找法 + 负知识吐出闭环**三线齐落——`note-owner` 对称扩到 `notes/rejected/`（强制活 `docs/` 入链）、`docs-consistency` 守卫全仓 ADR 找法与 `.rgignore`、全仓 8 处入口统一写入「ADR 三步标准找法协议」、`_backlog/methods/issue-to-note.md` 建立四出口 `rejected` 负知识吐出闭环。

完整定案与三切片实施计划见 [2026-12-04-dsh-native-ssot-decision-architecture.md](2026-12-04-dsh-native-ssot-decision-architecture.md) 与 [2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md)。
