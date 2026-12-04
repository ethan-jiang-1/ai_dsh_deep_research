# Agent Notes

这里只住一种设计文档。一篇 **Agent Note** 记录一个影响本仓的决定或提案——它的*为什么*、*放弃了什么*，
以及代码与文档承载不了的部分。本文件定义 Note 住哪、何时写、分成哪几类、如何冻结，以及
[文件内部格式](#文件格式)。

> 上游对应物 = `vendor/dsh/.agents/notes/README.md`（机制权威，只读）。本文件是它的**逐节本仓化**：
> 章节顺序、判据与闭集与上游同构。差异只保留两类——**语言**（正文中文、单语无 triplet）与
> **路径**（`notes/` 留在仓根，2026-11-13 用户指令登记的偏离）。任何新差异必须先登记在
> [§与上游的差异](#与上游的差异) 并写明理由，否则按上游办。

## 布局与命名

每篇 Note 的两根轴**都编码在路径里**——`{lifecycle}/{class}/yyyy-mm-dd-topic-title.md`：

- **Lifecycle**（顶层目录）是 Note 的状态，状态变化即搬家：
  - **`proposed/`** — 实现前需要人显式评审的提案；尚未落地（或只落了一部分）。
  - **`implemented/`** — 决定已交付。本篇记录决定了什么、输掉了什么，并且**与真实落点保持同步**：
    代码后来移动了文件、改了包名或默认值，Note 在**同一个变更**里跟着改（事实面：路径、名称、结构；
    **不是**改决定）。见 [implemented/AGENTS.md](implemented/AGENTS.md)。
  - **`rejected/`** — 提案被考虑并否决。只在它的理由能防止一个诱人的、有意义的错误时保留，否则删整篇；每篇活跃否决件须有所属活 `docs/` 入链指针（`note-owner` 把守）。
- **Class**（嵌套目录）是决定的**种类**——见 [§分类](#分类)。

文件名里的日期是**主题首次被提出**的日期（按 git 历史）。Note 之间的互引一律用相对 Markdown 链接
（相对链接写法：`[topic]` 指向 `…/implemented/architecture/<日期>-<slug>.md`），**不写裸文字或编号**——链接可被机械检查，
且随搬家自动正确。

活跃树就是工作清单：按 lifecycle/class 浏览，或在仓里检索（仓根 [`.rgignore`](../.rgignore) 自动排除 `notes/archived/`）。**不建 `notes/INDEX.md`**：索引重复路径
元数据，还让所有无关的 Note 变更争抢同一个生成文件。仍有历史决策价值、但已不大可能指导未来工作的
Note 搬到冻结树 [`archived/`](archived/AGENTS.md)。

## 分类

每篇 Note 属于**一个** path 编码的 class，取自 [`checks/lib/repo/note-tree.mjs`](../checks/lib/repo/note-tree.mjs)
的闭集（门禁 `note-tree` 拒绝闭集外的目录）。加一类是**显式动作**：同时改闭集常量与本节。

| Class | 覆盖什么 |
|---|---|
| `feature` | 新的**用户面或模型面**能力。 |
| `bug-fix` | 修一个缺陷，或关掉一次复盘揭出的缺口。 |
| `simplification` | 删代码、删行为、删表面**而不加能力**。 |
| `architecture` | 关于**发布的源码**的结构决定——包之间怎么连、运行时词汇是什么、seam 在哪、数据合同与节点拓扑。 |
| `process` | **围绕**代码的工装、政策与流程——门禁、仓布局、文档纪律、发布、vendor、backlog 与 notes 流程。不是运行时行为。 |
| `testing` | 测试基础设施与测试策略——测试层、夹具、探针、oracle，以及"被测对象是测试资产"的门禁。 |

`architecture` / `process` 的分界：**architecture 是我们发布的源码；process 是围绕它的工装与流程。**
（`refactor` 故意缺席——它与 `simplification` 重叠，后者的判别词"可观察行为是否改变"已经覆盖。）

**class 回答"放哪"，不回答"写不写"**：准入只由 [§何时写一篇](#何时写一篇) 判定，本节只决定已准入的决定住哪一类。

写新篇时的判断顺序：
1. 这个变更在**产品/运行时**改变了什么？若答案只是"我们怎么干活" → `process`。
2. 删掉行为、没加能力 → `simplification`，哪怕规模很大。
3. 修一个缺陷（BUG-n、复盘、事故、回归）→ `bug-fix`，哪怕顺手动了架构。
4. 主对象是测试资产/策略/探针/oracle → `testing`（比 `process` 优先）。
5. 研究与吸纳类：按**实际改了什么**定——产品运行时 → `architecture`（用户可见能力则 `feature`）；仓工装 → `process`。

## 归档与删除

**直接删**：只描述小 UI 调整或纯机械变更的 implemented Note；连同互链一起清理。局部 bug 修复、
性能改动、新能力或实质性行为决定**不因为实现小**而获得删除资格。

**归档**（其余 implemented）只在三条同时成立时：决定已完整交付、理由已不大可能指导未来工作、
记录仍有历史决策价值。**留活跃**的判据：替代方案、所有权边界、负向保证、持久/wire 语义、安全规则、
重新引入条件仍在被用。**永不归档 proposed**——过时的提案就否决；rejected 只在能防住一个可信错误时保留。

归档 = 只做三件机械动作：搬进 `archived/{class}/`、在 `Status: implemented` 行下插唯一一行
`Archived: YYYY-MM-DD`、修好或删掉入链。**这是归档期间唯一允许的正文改动**。归档判断的校准载体 =
[`archiving-a-note`](../.agents/skills/archiving-a-note/SKILL.md)（按未来决策价值判定，**不按**字数、年龄或配额）。

**一旦封印，永久冻结**：不编辑、不翻译、不重排版、不更新、不搬移、不删除，也不当作当前行为的权威。
文档门禁跳过 archived 源（含其出链）；活跃文本可以链进 archived（有意引用历史时）。
封印 = `archived/manifest.json` 的 sha256 清单 + append-only，由 `note-seal` 门禁逐篇复算（唯一写入面 = `tools/record/record-archive-seal.mjs --write`）。

## 何时写一篇

只为一个**持久的决定理由**写或改 Note，且与变更**同一个提交**——代码、测试与现有文档解释不了的
"为什么选它、主动放弃了什么"。要做的大块未来工作先落 `proposed/`；已经做出的决定直接落 `implemented/`。
机械或局部编辑（含本地 UI 呈现与交互改动）豁免。

动笔前过三问；答案写不出就不写：

1. **边际价值**：删掉卡、本次改动、测试与现行文档之后，这篇 Note 还剩哪一句？
2. **规则而非清单**：剩下的是一句未来变更可能违反的规则，还是一个输掉的方案加理由？
   只描述改了什么、改在哪、怎么验的，归卡与 `docs/`，不归 Note。
3. **表面**：这条规则约束谁——D 行、合同节、门禁还是 oracle？指名它；Note 链它，不抄它的现状。

准入只在这里判定；`_backlog` 的结论去向方法只负责把已准入的结论送到正确载体。

校准样例（学形状，不学题材）：

- [verify 退出前必须排空 stdout](implemented/bug-fix/2026-11-16-verify-exit-truncation.md)——一条规则 + 机制 + 红绿，没有文件清单；
- [值级 oracle 的边界](implemented/testing/2026-11-16-value-level-oracle-boundary.md)——该钉结构与不该钉值的分界，含「未验证 + 重议条件」；
- [搜索降级在 pack 层不可行](implemented/architecture/2026-09-27-search-fallback-seam.md)——负向能力：vendor seam 决定「不做什么」，含输掉的方案。

**已经拥有该决定的 Note，改它就够了，不建重复。** 一篇 Note 永远不会被编辑成*另一个决定*：用新篇取代，
双方互链，除非旧篇后来被按下面的合并规则完整吸收。**把一篇 implemented Note 改成"这个决定现在住哪"
是义务，不是禁止**（见 [implemented/AGENTS.md](implemented/AGENTS.md)）。

**完整取代的合并**：可以吸收进当前的 owner 并删除。删除前，owner 必须保住旧篇每一条独有的理由、
替代方案、后果、必需验证与具名覆盖缺口；修好每一条入链。**部分取代不合格**——两篇都留、互链、
并更新仍然成立的每一条事实。合并不得把旧篇改写成它的反面，也不得把 git 历史当成理由的唯一副本。

**功能移除的负向证明**：功能新增 Note 只有在功能从生产代码、配置、schema、持久/wire 格式、迁移与兼容行为里
**全部消失**，且没有现行文档把它写成可用、没有测试把它当受支持行为时，才能被后续移除 Note 吸收删除。
移除方必须保留原动机、为什么不再成立、完全移除的替代方案、放弃的能力、重新引入条件，以及"确实不存在"的验证。
删掉一个传输、一个默认值、一种实现或一种呈现 = **部分取代**；任何存活的持久数据或兼容处理同理。

## 文件格式

活跃 Note 遵循同一套文件格式；门禁 `note-format` 把守。冻结件保留封印时的形状 + 一行归档日期。

### 头部块

每篇 Note 开头是状态面（门禁与所在目录互验）：

```markdown
# Agent Note: <标题>

Status: <status>
```

`Status:` 取值：`proposed` · `implemented` · `rejected — <一行理由>`。
状态**不带日期、不带括号**：日期在文件名，其余在 git；"以修正案通过"是正文内容。
拒绝理由是唯一带内容的状态——读者来看的就是这个裁决。
机器 token（`# Agent Note:` 与 `Status:`）保持英文，正文中文（与上游 `.zh.md` 同规）。

### 正文骨架

正文以 `## Problem` 开篇：动机，写到自己能独立成立（不依赖后面的解法）。其后的必需节按生命周期固定；
真正 bespoke 的技术节（包拓扑、wire 合同、schema）在必需节之间自由。

**`proposed/`**

```
## Problem
## Proposal
…bespoke…
## Alternatives considered
## Acceptance criteria
## Risks
```

`## Proposal` 说打算改什么，允许将来时。`## Acceptance criteria` 说可观察的"完成"是什么。
`## Risks` 兼收会出什么错与本次主动放弃什么。

**`implemented/`**

```
## Problem
## Decision
…bespoke…
## Alternatives considered
## Consequences
```

`## Decision` 用**现在时**描述已交付的现实，整篇按 [implemented/AGENTS.md](implemented/AGENTS.md) 保持同步。
`## Consequences` 记录这笔取舍**代价与所得**。提案期标题在这里是 spec 腔，门禁拒绝：
`## Proposal`、`## Plan`、`## Migration plan`、`## Acceptance criteria` 不得出现在 implemented。
`## Testing`、`## Verification`、`## Deferred`、`## Related` 只要陈述现在时事实即可。

**`rejected/`**

被否决的方案（可由 `proposed/` 迁入或由 `_backlog/` 推敲直接吐出）：裁决写在 `Status: rejected — <一行理由>`；
头部块、`## Problem` 开篇、`## Proposal`（原方案）、`## Alternatives considered` 强制条款适用，并须写清可观察的 `## 重启条件`（复活条件，见 [rejected/AGENTS.md](rejected/AGENTS.md)）。

### 输掉的方案——强制

每篇 Note 必带 `## Alternatives considered`：每个真正比较过的替代方案与它为什么输了，一个加粗领起的段落
一条，争议大的用 `### Why not <X>?` 小节。**没记击败了什么的决定会重开讼**——这正是 Note 存在的意义。

替代方案是**记录**出来的，不是编出来的。格式改造前（本仓 = 2026-11-30 之前）的 Note，若无法从记录重建，
在该节位置放这一行精确注释，门禁只对"前格式历史件"接受：

```markdown
<!-- agent-note-format: alternatives-not-recorded (pre-format Agent Note) -->
```

### 生命周期之间搬家

搬家 = 同一变更里改 `Status:` 行并重新满足目标目录的骨架，否则门禁判红。具体地：
`proposed/` → `implemented/` 要把 `## Proposal` 改写成现在时的 `## Decision`，把 `## Acceptance criteria` 与
`## Risks` 折进 `## Consequences`（或一个现在时的 `## Verification`/`## Testing` 节，说明什么在钉住行为），
并把计划换成已交付的事实；`proposed/` → `rejected/` 改 `Status: rejected — <理由>`、补齐可观察的 `## 重启条件`，并同变更在所属活 `docs/` 挂入链（`note-owner` 把守）。

## 与上游的差异

登记在案的偏离只有两类；其余一律按上游办。

| 维度 | 上游 | 本仓 | 理由与边界 |
|---|---|---|---|
| 根路径 | `.agents/notes/`（隐藏、agent 面） | `notes/`（顶层、人机共面） | 2026-11-13 用户明确指令。代价：与上游路径不同构；收益：人验收时直接看得到。**只此一项路径差异**，内部网格与上游逐字同构 |
| 语言 | 英文 + `.zh.md` + `.i18n.yaml` triplet | 中文正文、单语 | 本仓只有一种读者语言，triplet 的第二份与哈希配对无收益；两个机器 token 保持英文 |

**落地状态**：头部机器 token、英文骨架节名、归档封印、第三态退场四项已于 2026-11-30 同日落地，
本表不再有"待办"行——两项登记差异之外，看到任何第三套写法都按 bug 处理。

## 事故复盘（本仓附加层）

事故叙事不设独立时态层。达到"bug 到达了不该到达的地方"（真实用户 / 已合并提交 / 一次交付）时，
以**三十秒摘要**起手（什么坏了 / 影响了谁 / 根因一句话），再按五节写：症状 / 为什么没早发现 / 根因 /
修复 / 新增防线；结案后作为历史证据冻结进 [`archived/`](archived/AGENTS.md)，不再作为活跃层维护。
**不收**：探针抓到的文档漂移（卫生整治归 `implemented/`）；未到达"不该到达的地方"的普通 bug
（修在 `implemented/` 的验证节）。新增防线落 [docs/testing.md](../docs/testing.md) 或由发起方登记复发观察才算闭环。

## 主动清理：把"隔一阵子清一次"变成同 diff 动作

判定只看**"还指不指导当前工作"**，不看年龄。触发点三个：
1. **写时**：新增或修订 D 号、换 pin、改角色/机制的同 diff——搜同机制旧 Note 与 `notes/rejected/`（核对是否命中重启条件）；被取代或复活者按 [notes/AGENTS](AGENTS.md) 与 §何时写一篇 处置。
2. **审时**：[reviewing-a-delivery](../.agents/skills/reviewing-a-delivery/SKILL.md) 的跨面自审加一条：
   这次决定是否让某篇旧 Note 的现在时结论变假？
3. **发布前 / 换 pin 后**：按机制名抽查旧 Note（不按年龄、不通读），只处理"现在时结论已假"的。

## 已知缺口（机械面管不到的一半）

| # | 缺口 | 可证伪观察 |
|---|---|---|
| G1 | 该写 Note 而没写——无存在性门禁（机械/局部编辑豁免是设计） | 出现能判"本次改动触及公开接口却没 Note"的机械检查 |
| G2 | 理由质量——无质量门禁 | 出现可机械判的质量判据 |
| G3 | 骨架在场 ≠ 内容为真（`note-graduation-rewrite` 自认只证在场） | 增加任何形式的内容检查 |
| G4 | 归档判断不可靠——只有入链可见性门禁 | 下一批归档按 `archiving-a-note` 执行且报告与 diff 逐条对上 |

这四条是设计取舍的账，不是缺陷清单：让读者知道哪一半是硬的、哪一半是软的，不要把软的当硬引用。
