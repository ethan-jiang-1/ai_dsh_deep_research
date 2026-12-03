# Agent Note: notes 制度与 DSH 完全对齐——class 轴、机器 token、骨架与封印

Status: implemented
Archived: 2026-12-03

## Problem

`notes/` 长期走"有意的偏离"路线：无 class 层、私有 `> 状态：` banner、搬家账本对**活跃层**开豁免、
归档层无封印、外加一个"被取代但仍留活跃"的第三态（`> 历史注记：`）。这些偏离各自都有当时的理由，
合起来却让两层记忆的语义反了：

- **`implemented/` 在腐烂**：`md-links` 承认 `checks/test-path-redirects.json` 对 `notes/implemented/`
  与 `notes/rejected/` 的豁免，实测 **53 篇 157 条链接**指向已不存在的路径，靠 400 条账本"看起来绿"。
  上游的 `implemented/AGENTS.md` 要求事实随实现同 diff 更新——同一条纪律，本仓的门禁却在替它遮掩。
- **`archived/` 在动**：号称"正文永不修改"，实测冻结后仍有 **36 次改写**（1+/1- 的纯路径重定向）、
  1 条真死链、没有任何清单能判"这一篇被改过"。冻结是声明，不是事实。
- **延期的决定会静默死亡**：2026-11-14 的 P1 封印被挂到 `_backlog/triggers.md` 的"P1 行"上，
  而该行**不存在**（`grep 封印 = 0`）。没有载体的延期 = 没有延期。
- **制度只活在门禁注释里**："哪些算 Note、六类怎么分、何时写、何时归档/删、格式与豁免"此前散在
  `c-notes.mjs` 的实现注释与 README 的表格里，没有一个可读的单一入口。

## Decision

1. **路径网格与上游同构**：`notes/{lifecycle}/{class}/yyyy-mm-dd-topic.md`，class 为六类闭集
   （`feature` / `bug-fix` / `simplification` / `architecture` / `process` / `testing`）。结构正本单列
   [`checks/lib/repo/note-tree.mjs`](../../../checks/lib/repo/note-tree.mjs)（生命周期闭集 + class 闭集 +
   深度恰三层 + 文件名语法 + INDEX 禁令），`note-tree` / `note-format` / `note-graduation-rewrite`
   共用同一 walker——闭集只有一份。300 篇迁移：implemented = process 44 / bug-fix 32 / testing 30 /
   architecture 22 / feature 17；archived = process 73 / testing 27 / feature 16 / architecture 15 /
   bug-fix 12 / simplification 2；rejected = process 4 / feature 3 / architecture 2 / simplification 1。
   分类由七个子代理按上游六类定义与判序独立读文判定、逐批回报低置信条目（过程账在来源卡上）。
2. **机器 token**：活跃 Note 头部四行精确为 `# Agent Note: <标题>` / 空 / `Status: <状态>` / 空；
   状态与目录互验且全文件唯一；`> 状态：` banner 退役（冻结层保留封印时形状）。
3. **骨架**：`## Problem` 开篇，`implemented` 必有 `## Decision` / `## Consequences`，`rejected` 必有
   `## Proposal`；每篇必带 `## Alternatives considered`（"没记击败了什么的决定会重开讼"）；
   提案期标题（`## Proposal` / `## Plan` / `## Migration plan` / `## Acceptance criteria` 及中文等价）
   禁入 implemented。前格式豁免 = 上游那行精确注释，且只对 2026-11-30 之前的 Note 有效。
4. **活层保真**：账本豁免收窄到冻结层（`notes/archived/`、`_backlog/_archived/`、`vendor/`、
   `snapshots/replay/`）；`notes/implemented/` 与 `notes/rejected/` 的链接必须直接指现行路径。
5. **归档封印**：`notes/archived/manifest.json` 的 sha256 清单 + `note-seal` 门禁（逐篇复算；
   缺清单、清单条目失存、任何字节改动一律红）。唯一写入面 =
   [`tools/record/record-archive-seal.mjs`](../../../tools/record/record-archive-seal.mjs) `--write`。
   归档头部 = `Status: implemented` + `Archived: YYYY-MM-DD`（合法日历、不早于文件名日期）。
6. **第三态退场**：`> 历史注记：` 的指针信息折成 `## Related` 一条，token 本身退役——被取代的现在时结论
   只有两条去处：更新为真，或完整吸收后进冻结层。
7. **宪章**：[notes/README.md](../../README.md) 重写为上游同构的判据表（布局/分类/归档删除/何时写/格式/差异）；
   四个生命周期宪章改名 `AGENTS.md`（进入子树即自动加载），不再是"要被想起来才读"的 README。

## Alternatives considered

- **维持既有偏离**（无 class 层 + 私有 banner + 账本豁免 + 无封印）：2026-10-10 与 2026-11-13 两次复核
  都维持过。输在"让规则会响"的那一半永远缺——活层继续烂、冻结层继续动，且每加一层偏离就多一处
  只有门禁源码知道的事实。
- **只加 class 层，不动 token 与封印**：输在把结构对齐当成制度对齐。token 与封印是同一套
  "路径即状态 + 冻结即事实"的两端，分开做会长期留下两套并存写法。
- **保留搬家账本对活跃层的豁免**：输在它正是活层腐烂的机制——账本让"没改"看起来像"改过了"。
  冻结层与录制证据的出链豁免已经足够：那份历史本来就不该追改。
- **把存量 300 篇整体留作前格式豁免**：输在豁免只覆盖 `## Alternatives considered` 一项（上游同款），
  Problem / Decision / Consequences 无法豁免；不补语义节就等于只交付一个外壳。
- **把 `notes/` 搬进 `.agents/notes/`**：不做。2026-11-13 用户明确指令保留仓根路径（人验收可见），
  这是登记差异而不是遗漏。

## Consequences

- **代价**：一次 300 篇的路径迁移 + 152 篇的语义补写（144 个空 `## Problem`、104 篇缺 `## Consequences`、
  10 篇 rejected 缺 `## Proposal`、7 篇缺拒绝理由、6 篇缺 `## Alternatives considered`）；仓内 1245 处路径引用改写；冻结层被搬动一次（宪章授权的
  "搬移时路径重定向"，仅相对路径行）。
- **所得**：分类可浏览（六类闭集）、状态可机检（四行头 + 目录互验）、冻结可验证（sha256 逐篇）；
  活跃层从此不能靠账本假装绿。
- **代价**：两条新的维护义务——新增归档件必须跑一次 `record-archive-seal.mjs --write`；新增 Note 必须
  写出 Problem / Decision / Alternatives / Consequences，写不出来就说明它不该是一篇 Note。
- **所得**：制度从门禁注释回到宪章——"哪些算 Note、六类怎么分、何时写、何时冻结"有了单一可读入口。
- **残留**：分类是判断不是判据（低置信条目在过程账上具名留了复核入口）；`note-graduation-rewrite`
  的计划体扫描保留，它比上游的标题禁行更宽，但属同一条纪律的加强而非另一条路。

## Verification

- `node checks/verify/verify.mjs` 全绿（含 `note-tree` / `note-format` / `note-seal` / `note-status` /
  `note-graduation-rewrite`）。
- **红证**（先红）：结构收紧后 `note-tree` 报 300 处「Note 必须住 `<class>/`」；账本豁免收紧后
  `md-links` 报 53 篇依赖旧路径；向任一冻结件追加一行后 `note-seal` 红并点名该篇。
- **绿证**：迁移后 `note-tree` 报 300 篇结构一致；链接就地改写后 `md-links` 绿（540 条仅冻结层经账本解析）；
  封印后 `note-seal` 报 145 篇封印一致。
- `pnpm test` 324 pass / 0 fail；新增 [`tests/checks/repo/note-tree.test.mjs`](../../../tests/checks/repo/note-tree.test.mjs)
  九条边界断言（未知 lifecycle、未知 class、漏 class 层、第四层、坏文件名、INDEX、缺席层、空语料）。
- 过程账与逐批认定记录 = [2026-11-30-notes-align-with-dsh](../../../_backlog/_archived/settled_issues/2026-11-30-notes-align-with-dsh.md)。
