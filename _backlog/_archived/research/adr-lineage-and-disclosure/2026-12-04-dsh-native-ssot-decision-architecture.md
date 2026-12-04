---
topic: ADR 架构定案：兼容 vendor/dsh 原生 SSOT、全仓 ADR 检索协议与预算/防漂移落地方案
intent: 沉淀上游源码考古、双源冲突排雷、最终架构定案、全仓 ADR 找法协议与三切片实施蓝图，供 issue 卡推进落地
---

# ADR 架构定案：兼容 `vendor/dsh` 原生 SSOT 与全仓 ADR 检索协议

> 本文件承接首轮诊断报告 [2026-12-04-adr-lineage-and-progressive-disclosure.md](2026-12-04-adr-lineage-and-progressive-disclosure.md)，记录二轮深入推敲、上游 `vendor/dsh` 一手机制考古、备选方案排雷，以及**用户确认的最终架构定案**。后续实施由问题卡 [2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md) 承接推进。

---

## 1. 二轮核心追问与定量考古补证

首轮调研揭示 `docs/decisions.md` 已达 **17,877 / 20,480 B（87.3%）**（约再增 9 条 D 号即撞顶）、覆盖率严重不足且出现 `workflow-adoption` vs `D45` 真实脱节后，二轮推敲聚焦四个根本问题：

1. **预算与无限增长**：决策记录天然随项目生命周期无限增长，如何从根本上破解单文件天花板？
2. **不同步**：如何消除“台账 ↔ 合同 ↔ Note ↔ 否决件”之间的结构性漂移与语义漂移？
3. **与 `vendor/dsh` 原生哲学相容 & Single Source of Truth（SSOT）**：DSH 的 Agent Notes 本身承担了什么角色？怎样避免另造第二套平行 ADR 体系导致严重双源冲突？
4. **全仓一致的 ADR 找法**：如何让**整个仓库**（每个常驻入口、每个子系统、每个冷启动 agent 与人类维护者）都清楚明白地知道“查历史 ADR 与为何不选别的一律怎么找”？

### 1.1 `docs/decisions.md` 实测结构解剖

对当前 HEAD（`D1–D65`）做逐字节与全仓引用分析，得到四个决定架构走向的事实：

1. **字节构成（总计 17,877 B，65 行，均摊 ~275 B/行）**：
   - 首列锚点 `<a id="dN"></a>DN`：1,217 B（6.8%）；
   - 决定列：7,179 B（40.2%）；
   - 路由列：7,842 B（43.9%），其中**仅相对 URL 路径字符就占 5,716 B（占整文件 32.0%）**。
2. **预算位置与指标错配**：
   - [docs/decisions.md](../../../../docs/decisions.md) **不在** [checks/doc-budgets.json](../../../../checks/doc-budgets.json) 的常驻文档预算表中；其 `20 KB` 硬顶仅硬编码在 [decisions-now.test.mjs](../../../../tests/checks/repo/decisions-now.test.mjs)（`BYTE_CEILING = 20 * 1024`）。
   - 该上限原意是防 D56 前单行写 250 字散文墙，但单行密度已由 `DECISION_MAX = 100` / `REFS_MAX = 120` 把守；给单调递增的 $\Omega(N)$ 编号表加固定 $O(1)$ 总字节硬顶在数学上必然反复撞墙（16 KB → 20 KB 仅隔两周）。
3. **全仓 `D#` 外部引用实测（共 247 处）**：
   - 分布：`docs/` 82 处、`_backlog/` 87 处（含 `_archived/`）、`notes/` 65 处、`checks/tests/` 4 处、其余 9 处；
   - **冷热分化极严重**：`D41`(14)、`D40`(11)、`D18`(10)、`D60`(9)、`D53`(9)、`D56`(8) 是高频跨切面宪法锚点；但有 **28 / 65 条 D 号（43%）在全仓外部仅被引用 0–1 次**，大量局部功能或单次缺陷修复规则（如 `D49`、`D64`、`D65`）缺乏准入门槛而持续挤占总表。
4. **关联文档约束实测**：
   - [docs/README.md](../../../../docs/README.md) 已达 **8,158 / 8,192 B（99.6%，仅余 34 B）**，且 [docs-consistency.test.mjs](../../../../tests/checks/repo/docs-consistency.test.mjs) 要求 `docs/` 下每个 tracked `.md` 必须在 `docs/README.md §文档地图` 登记；
   - `notes/archived/` 176 篇已做 sha256 封印（`note-seal`），永不可编辑；`md-links` 与 `md-anchors` 已免扫 `notes/archived/*.md` 出链，但仍校验活面与 `_backlog/_archived/` 的链接与 `#dN` 锚点。

---

## 2. 上游 `vendor/dsh` 原生思路一手考古（1,270 篇 Note 规模实证）

逐篇核读 `vendor/dsh`（`dsh-v0.2.1-rc.5` @ `b830ec950f`，只读权威）的 5 篇核心过程 Note 与入口规范：
- `vendor/dsh/AGENTS.md`、`vendor/dsh/docs/AGENTS.md`、`vendor/dsh/.rgignore`
- `vendor/dsh/.agents/notes/README.md`、`AGENTS.md`、`implemented/AGENTS.md`、`archived/AGENTS.md`
- `vendor/dsh/.agents/notes/archived/process/2026-07-19-remove-generated-agent-note-index.md`
- `vendor/dsh/.agents/notes/archived/process/2026-06-20-agent-note-classification.md`
- `vendor/dsh/.agents/notes/archived/process/2026-07-04-doc-tiers-and-budgets.md`
- `vendor/dsh/.agents/notes/archived/process/2026-07-05-uniform-agent-note-format.md`
- `vendor/dsh/.agents/notes/implemented/process/2026-07-26-frozen-agent-note-archive.md`

上游在 **1,270 篇 Note**（924 归档 + 296 活跃已实现 + 42 提案 + 8 否决——本仓 4 倍规模）下稳定运行的 5 条原生设计原则：

1. **Agent Notes 就是唯一的 ADR 事实源（无 `docs/decisions.md`）**：
   - `docs/` 只写当前状态（架构、子系统合同、防御红线、操作手册）；“为什么选 X、输掉了什么、验证实录”只住在 `.agents/notes/`。
2. **渐进式披露靠「现行文档与代码原地直链 Note」，绝不建中央大表**：
   - `AGENTS.md`（11 处）、`docs/architecture.md`、`docs/subsystems/*.md`（如 `agent-team.md` 首段直链 owning Note）、`docs/defensive-patterns/*.md`、各包 `README.md` 与源码注释（由 `verify-doc-refs.ts` 门禁校验），都在规则或子系统正文的落点处直接链接对应 Note。
   - 因为决策指针**天然按子系统分散挂靠**，不存在 $\Omega(N)$ 膨胀的单文件中央台账。
3. **明确删除生成式 Note 索引，明确否决文件内分类元数据行**：
   - `2026-07-19-remove-generated-agent-note-index.md`：上游亲手实现过又删除了生成式 Note 索引，原因是重复路径元数据、把无关 Note 变更绑成共享文件热点、增加生成器与新鲜度门禁维护税。
   - `2026-06-20-agent-note-classification.md`：否决在 Note 内部加 `Classification:` / `Domain:` 行，避免与路径形成第二套需手工同步的分类轴。
4. **预算只锁易堆砌的常驻入口，生长型参考面不设总字节死顶**：
   - `2026-07-04-doc-tiers-and-budgets.md`：只给常驻入口（`AGENTS.md`、`architecture.md`、`testing.md` 等）设上限；明确否决对全量参考文档一刀切设顶（会惩罚合理事实增长并诱发机械提顶）。
5. **用「核心负知识永不按年龄归档 + `.rgignore` 屏蔽归档」保住默认检索信噪比**：
   - `2026-07-26-frozen-agent-note-archive.md` 明确规定：*"Foundational boundaries, durable and wire semantics, security rules, recurring design temptations, and unresolved reintroduction conditions remain active regardless of age or word count."*
   - 仓根 `vendor/dsh/.rgignore` **仅屏蔽 `/.agents/notes/archived/`**，从而让默认 `rg` 直接命中全部活跃 `implemented/` + `rejected/` + `proposed/`，历史考古才显式搜 `archived/`。

**本仓偏离与失衡根因**：
本仓此前在三处与上游反向操作——① 把 `docs/decisions.md` 做成无准入门槛的中央大表又套 20 KB 死顶；② 根 `AGENTS.md` 把 `notes/` 整体排除在默认搜索外且未配 `.rgignore` 屏蔽 `notes/archived/`；③ 过早把 9 条仍约束架构边界的 Note 封印进 `notes/archived/`，同时 `note-owner` 未覆盖 `notes/rejected/`，导致 4/10 否决件在 `docs/` 隐身。

---

## 3. 备选架构对比与否决理由

| 维度 | 方案 A（否决）：新建 `docs/decisions/<domain>.md` 子目录 + 自定义 `Domain:` 头 + 生成器 | **方案 B（最终定案）：回归 `vendor/dsh` 原生 SSOT + `docs/decisions.md` 宪法化收口** |
|---|---|---|
| **Single Source of Truth** | **严重双源风险**：在 `docs/contracts/` 与 `notes/` 之间夹出第三套平行按域 ADR 体系，产生三方同步债 | **严格单一事实源**：现行合同与域入口 = `docs/contracts/*`（及顶层合同），唯一 ADR 正本 = `notes/`，宪法短锚 = `docs/decisions.md` |
| **与 `vendor/dsh` 兼容** | 新增 3 处结构偏离（文件内 `Domain:` 头、平行 ADR 子目录、重造上游已删除的 Note 索引生成器） | **高度同构**（`.rgignore`、合同原地直链 Note、核心负知识留活跃、零 `notes/INDEX.md`、零改动 `note-tree`/`note-format` 4 行头） |
| **预算与无限增长** | 靠 6 域子文件摊薄增长，但单域生成区仍会继续膨胀 | **源头刹车**：日常决策不再占 D 号，自然随 `docs/contracts/*` 分片挂靠 + `notes/` 代谢归档（上游 1,270 篇规模已验证） |
| **渐进式披露** | 改代码需看合同页 + 再跳 `decisions/<domain>.md` + 再跳 Note | **少跳一次**：改哪个域读哪份 `docs/contracts/*.md`，顺眼即见本域核心 `implemented/` 与全部 `rejected/` 禁区；`decisions.md` 原位按 6 域分组速扫 |
| **迁移代价与兼容性** | 须改写 137 篇活跃 Note 加头、维护生成器、重排 247 处 `#dN` 或维系双锚、`docs/README.md` 预算仅剩 34 B 立即爆顶 | **极轻、零断链**：不动 137 篇旧 Note 头部格式、不动 176 篇冻结件、全仓 247 处 `#dN` 锚点零改写 |

> **方案 A 的重议触发条件**：只有当严格执行 D 号宪法准入后，`docs/decisions.md` 仍持续增长至超过 ~100 条活跃宪法 D 号（> 32 KB 软预警线）且单页分节已明显影响冷启动扫描效率时，才把 `docs/decisions.md` 已分好组的 6 个领域小节做 1-to-1 机械拆分为 `docs/decisions/<domain>.md`（深度 2，无冗余 README）。

---

## 4. 最终架构定案（五个咬合组件）

### 4.1 三层职责收口（彻底消灭双源）

| 层 | 载体 | 唯一拥有的事实 | 维护边界 |
|---|---|---|---|
| **现行合同与域级入口** | `docs/architecture.md` · `docs/testing.md` · `docs/policy.md` · 9 份 `docs/contracts/*.md` | 当前行为、不变量、架构边界；以及**指向本域核心 `notes/implemented/` 与全部活跃 `notes/rejected/` 的指针链接** | 只放极短链接指针（一句话边界 + 相对链接），**绝不复述**备选推理正文 |
| **唯一 ADR 正本** | `notes/{proposed,implemented,rejected}/<class>/*.md`（+ 冻结 `archived/`） | 完整 `## Problem`、`## Decision`/`## Proposal`、`## Alternatives considered`（为何不选 Y）、重启/复活条件与验证实录 | 沿用上游 `note-tree` 与 `note-format`，不加自定义 `Domain:` 头、不建 `notes/INDEX.md` |
| **跨切面宪法短锚** | [docs/decisions.md](../../../../docs/decisions.md) | 仅登记全仓跨切面、需短码高频引用的宪法级决定（承接既有 `D1–D65` 锚点零断链），**按 6 域分节** | **新决策默认不再发 D 号**；只锁单行密度与活载体，不设固定总字节死顶 |

### 4.2 全仓统一的「ADR 标准找法协议」（必须让整个 repo 明白怎么找）

全仓人读入口、agent 常驻指令、推敲区与开发技能统一采用同一套 **三步渐进式 ADR 找法**（零词汇漂移盲区，≤ 2 跳直达正反理由）：

1. **第一步 · 查所属域的现行合同页（最优先、免猜关键词）**：
   - 先打开受影响子系统的合同页（`docs/architecture.md` / `docs/contracts/*.md` / `docs/testing.md` / `docs/policy.md`），顺手读完该页挂出的**本域核心 `notes/implemented/` 决定理由**与**本域全部 `notes/rejected/` 已否决禁区**。
2. **第二步 · 查宪法短锚与全局禁区（防跨切面撞红线）**：
   - 打开 [docs/decisions.md](../../../../docs/decisions.md)，直接定位到对应**领域小节**（6 域之一）速扫跨切面宪法约束；
   - 提出新方案或改架构前，扫一眼 `notes/rejected/` 目录树（活跃否决件极少，3 秒全览标题与 `Status:` 裁决，**彻底免疫 `workflow` vs `wave` 这类词汇漂移**）。
3. **第三步 · 检索活跃 `notes/`（默认屏蔽历史噪音）**：
   - 直接在默认检索范围搜索活跃 `notes/`（仓根 `.rgignore` 默认排除 `/notes/archived/`，只搜高信噪的 `implemented/`、`rejected/`、`proposed/`）；
   - 仅当追溯历史实现快照或某条旧 D 号的历史出处时，才显式指定搜索 `notes/archived/`（只作历史考据，不作当前权威）。

**必须同步写明这套找法的全仓 8 个触达面**（让任何入口进来的读者/agent 都不会迷路）：

| # | 触达面 | 必须承载的清晰指引 |
|---|---|---|
| 1 | 根 [AGENTS.md](../../../../AGENTS.md) | 布局表默认搜索范围**纳入 `notes/`**（注明 `.rgignore` 默认排除 `notes/archived/`）；硬红线 §3 浓缩写入「ADR 三步找法：合同页直链 → `decisions.md` 域节 → 活跃 `notes/` 与 `notes/rejected/`」（严守 16 KB 预算） |
| 2 | [docs/README.md](../../../../docs/README.md) | 30 秒速查表**单列一行**「查决策理由 / 为何不选别的 / 已否决路线 → `docs/decisions.md` + 对应合同页 + `notes/{implemented,rejected}/`」；文档地图明示 `notes/` 为唯一 ADR 理由正本（收紧冗余措辞，严守 8,192 B 预算） |
| 3 | [docs/AGENTS.md](../../../../docs/AGENTS.md) | 明确两层正本分工与 D 号严准入红线；精确澄清 slop 清单第 5 条——禁复述局部备选推理过程，**允许且要求合同页用一行链接挂靠本域 `notes/implemented/` 与 `notes/rejected/`** |
| 4 | [docs/decisions.md](../../../../docs/decisions.md) | 页首读法宣告全仓 ADR 分工与找法（宪法短锚 vs `notes/` 正本 vs `docs/contracts/` 域挂靠）及新 D 号严准入；全表按 **6 域分节**（`总架构与 seam` / `角色与方法论` / `运行态、数据与交付` / `研究驾驶舱` / `验证与评测` / `工程治理与文档`），保留全部 `<a id="dN"></a>` |
| 5 | 9 份 `docs/contracts/*.md` + `docs/{architecture,testing,policy}.md` | 补齐 100% 活跃 `notes/rejected/` 入链 + 补齐 18 篇此前漏出 `docs/` 的 `implemented/{architecture,feature}` 核心 Note 挂靠（顶部读法或尾部极简 `## 关键决策与已否决路线` 指针区） |
| 6 | 仓根 `.rgignore` + [notes/AGENTS.md](../../../../notes/AGENTS.md) + [notes/README.md](../../../../notes/README.md) | 新增仓根 `.rgignore` 屏蔽 `/notes/archived/`（对齐 `vendor/dsh/.rgignore`）；`notes/AGENTS.md` §取代检查明确展开为 `implemented/` + **`rejected/`（含复活核销闭环）** + `docs/decisions.md`（若触及 D 号） |
| 7 | [`_backlog/AGENTS.md`](../../../AGENTS.md) + [`_backlog/issues/README.md`](../../../issues/README.md) + `_backlog/methods/{requirements-elicitation,requirements-synthesis,issue-to-note}.md` | 统一写入三步 ADR 找法；开卡骨架 `## 已知与未决` 增设软提示项「**历史 ADR 与否决边界核对**」；修正 `requirements-elicitation.md:61` 直指合同页、`decisions.md` 与 `notes/rejected/`；`requirements-synthesis.md` 对比方案时显式核对 `rejected/` 重启条件；**升级 `issue-to-note.md` 建立「负知识 / `rejected` 吐出机制」（见 §4.4）** |
| 8 | [docs/guides/dev-loop.md](../../../../docs/guides/dev-loop.md) + [.agents/skills/reviewing-a-delivery/SKILL.md](../../../../.agents/skills/reviewing-a-delivery/SKILL.md) + [.agents/skills/archiving-a-note/SKILL.md](../../../../.agents/skills/archiving-a-note/SKILL.md) | `dev-loop.md` 开工核对影响面指向三步找法；`reviewing-a-delivery` 交付自审补「是否打破合同页挂出的 `rejected/` 或触发其重启条件」；`archiving-a-note` 对齐上游归档红线（仍被活跃 D 号/合同页/负知识引用的核心 Note 不论年龄一律留活跃） |

### 4.3 五条防漂移机械与制度闭环

1. **`note-owner` 门禁对称扩到 `notes/rejected/`（最硬防线）**：
   - 在 [c-notes.mjs](../../../../checks/verify/gates/c-notes.mjs) 中扩展 `note-owner`：每篇活跃 `notes/rejected/` 必须拥有**至少一条来自活 `docs/`（`architecture/testing/policy/decisions/contracts/guides`）的入链**（不是单向出链，而是**活文档入链**！）。
   - 效果：否决件物理上不可能成为孤岛；复活删除否决件时，`md-links` 自动逼迫合同页同步摘链，双向闭环！
2. **重构 `decisions-now.test.mjs` + 登记 `_backlog/triggers.md` 重议阈值**：
   - `tableOf` 支持 `## 已定` 下按 `### <领域>` 分表汇总解析（继续强制 D 号 `1..max` 连续、无重号、全锚点在首列、单行 `≤100`/`≤120` 字、至少 1 条活载体链接、退役行带 `#dN` 取代者）；
   - **彻底移除 `20 KB` 固定总字节死顶**（同步清理 `docs/decisions.md` 页首已过时的 `16KB` 表述），专注把守单行密度防膨胀；并在 `_backlog/triggers.md` 登记可观察重议触发项：`docs/decisions.md` 若在严准入下仍超 `32 KB`（~100 条活跃宪法 D 号）且影响冷启动扫描，则按已成形的 6 域小节做 1-to-1 机械拆分为 `docs/decisions/<domain>.md`。
3. **新增全仓找法防回归守卫（`docs-consistency.test.mjs`）**：
   - 机械断言：仓根 `.rgignore` 存在且含 `/notes/archived/`；根 `AGENTS.md` 默认搜索范围纳入 `notes/`；`docs/README.md`、`docs/decisions.md`、`_backlog/AGENTS.md`、`notes/AGENTS.md` 均保留清晰的 ADR / `notes/rejected/` 找法指针（防后续文档压缩时悄悄删丢）。
4. **现存 `workflow-adoption` vs `D45` 脱节清偿**：
   - 核对 [2026-09-30-workflow-adoption.md](../../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md) 与 [2026-11-10-wave-execution-lens-fanout.md](../../../../notes/implemented/architecture/2026-11-10-wave-execution-lens-fanout.md)（[D45](../../../../docs/decisions.md#d45)）：把「主通道轨仍否决（不替代 Agent Teams）、受控内线轨已由 D45 满足落地」的边界对齐并互链（或在吸收全部独有负知识后收口旧件），消除现存文档自相矛盾。
5. **9 条仅链 `notes/archived/` 的 D 号边界核验**：
   - 冻结件一字节不动；逐条核对 `D4, D9, D14, D15, D17, D21, D22, D23, D27` 对应的活合同页，确保其仍然生效的核心“为何不选 Y”边界已清楚落在活面合同中。

### 4.4 `_backlog/methods/issue-to-note.md` 的负知识（`rejected`）吐出闭环

大量极具价值的否决论证其实在 `_backlog/` 推敲阶段就被“消化掉”了（没写一行代码就排除了诱人错路）。现行 [issue-to-note.md](../../../methods/issue-to-note.md) 存在三个盲区：① `并入已有` 硬映射到 `none`、`不做` 轻易走 `none`，导致高价值负知识沉死在 `_backlog/_archived/settled_issues/`，对活面 ADR 不可见；② `现在做` 只写主线 `implemented` Note，未提示检查是否伴生了需要独立成篇的 `rejected` 路线；③ 路径示例缺少必填 `<class>/` 目录（且未要求吐出 `rejected` 后同步挂链到所属活 `docs/` 合同页）。

定案升级规则（归卡关闭前必过一次**「负知识吐出检视」**）：

| 卡的结论倾向 | 推敲中若否决了“不记住就会重犯的诱人方案” | 吐出落点与同步动作 |
|---|---|---|
| **不做** | 满足 [notes/rejected/AGENTS.md](../../../../notes/rejected/AGENTS.md) 进门两条（明确否决 + 易被重提） | **必须吐出** `notes/rejected/<class>/YYYY-MM-DD-<topic>.md`（含原方案 / 否决理由 / 重启条件），并**同变更挂入所属活 `docs/` 合同页**（`note-owner` 机械兜底），不走 `none` 沉死在归档卡 |
| **并入已有 / 以后做** | 虽未新写代码，但通过实证/考古排除了一条诱人错误路径（例如决定维持现状而非自造机制） | **不默认吞进 `none`**：已有同决定 owner Note → 把输掉的方案与证据**回写进该 owner Note 的 `## Alternatives considered`**；若属于独立诱人路线且无现成 owner → **吐出独立 `notes/rejected/<class>/YYYY-MM-DD-<topic>.md`** 并挂入所属活 `docs/` 合同页（若推敲无防复犯价值才选 `none`/`deferred`） |
| **现在做**（落 `implemented` / `proposed`） | ① 常规同题备选方案<br>② 推敲中同时正式否决了另一条**独立成题、极可能被单独重提**的路线 | ① 常规备选统一吐进主线 `implemented` Note 的 `## Alternatives considered`（不另开 `rejected/`）；<br>② 独立成题的重大否决允许**拆分吐出伴生 `notes/rejected/<class>/...`** 并挂入对应活 `docs/` 合同页（先例：`frontmatter-caliber-gate.md` 从 `data-caliber` RFC 独立析出） |

同时在 `issue-to-note.md` 中修正过时路径示例（补齐 `<class>/` 段：`notes/{proposed,implemented,rejected}/<class>/YYYY-MM-DD-<topic>.md`），并将“吐出 `rejected` Note 时同步在所属活 `docs/` 合同页补入链”写为明确闭环步骤。**与现有门禁天然协同**：`backlog-liveness` 允许 `并入已有` 卡关闭时声明 `> 去向：rejected — [...]`，且 `staged-change-pairing` 会自动校验该 `rejected` Note 与归档卡处于同一暂存提交，无需新增冗余状态字段。

---

## 5. 三切片推进路线（对应 issue 卡执行序列，每片独立先红后绿可提交）

1. **切片 1（地基、`rejected/` 零孤岛闭环与 `decisions.md` 6 域重构，独立可绿提交）**：
   - 仓根新增 `.rgignore`（屏蔽 `/notes/archived/`）；
   - 清偿 `2026-09-30-workflow-adoption.md` vs `D45` 脱节，将全部活跃 `notes/rejected/` 挂回对应活 `docs/` 合同页，并同步扩展 `c-notes.mjs` 的 `note-owner` 对称覆盖 `notes/rejected/`（未补链前先证红 + 补单测与 `gates.e2e` 负控 → 补链后转绿，保证本切片提交即全绿）；
   - 重构 `tests/checks/repo/decisions-now.test.mjs`（支持多域分表、保留单行密度与活载体、移除 20 KB 总字节死顶 + 更新变异矩阵），原位将 `docs/decisions.md` 按 6 域分节并写清页首 ADR 找法与 D 号严准入声明（247 处 `#dN` 锚点零改写），同时在 `_backlog/triggers.md` 登记 32 KB 分域拆分重议触发。
2. **切片 2（全仓 8 处入口统一找法、核心 `implemented` 挂链与 `docs-consistency` 守卫，独立可绿提交）**：
   - 将 18 篇漏出 `docs/` 的 `implemented/{architecture,feature}` 核心 Note 挂回对应 `docs/contracts/*.md` / `architecture.md` / `testing.md` / `policy.md`；逐条核验 9 条仅链 `notes/archived/` 的 D 号（`D4, D9, D14, D15, D17, D21, D22, D23, D27`）核心边界已清晰落在活合同页；
   - 同步更新 `AGENTS.md`（搜索面纳 `notes/` + 三步找法，≤16 KB）、`docs/README.md`（≤8,192 B）、`docs/AGENTS.md`、`docs/guides/dev-loop.md`、`docs/policy.md` / `docs/reference/discipline-matrix.md`（核对一致）、`_backlog/AGENTS.md`、`notes/AGENTS.md`；
   - 在 `tests/checks/repo/docs-consistency.test.mjs` 落地全仓 ADR 找法与 `.rgignore` 守卫（先红后绿）。
3. **切片 3（`_backlog` 推敲与 `issue-to-note` 负知识吐出闭环 + 技能校准 + 毕业 Note，独立可绿提交）**：
   - 同步更新 `_backlog/issues/README.md`、`_backlog/methods/{requirements-elicitation,requirements-synthesis,issue-to-note}.md`、`.agents/skills/{reviewing-a-delivery,archiving-a-note}/SKILL.md`；
   - 执行全仓冷启动找法验收与 `reviewing-a-delivery` 跨面语义自审（触及入口链/门禁/文档合同，交用户业务验收）；
   - 交付 `notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md`（与 D56 Note 互链说明演进），同变更归档问题卡与本调研目录。
