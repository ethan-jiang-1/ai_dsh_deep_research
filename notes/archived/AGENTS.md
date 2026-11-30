# archived/ — 冻结快照（过去时）

> **本页是目录宪章**：只写稳定条款；条目清单 = 目录树。

## 时态与职责

冻结。完整交付、且不再指导未来工作的 Note 的永久封存层。它不是“旧文件仓库”，也不是活跃区
的垃圾桶。**事故复盘也冻结在此层**（判据与五节骨架 = [notes/README §事故复盘](../README.md)）。

## 进门条件（全部满足）

1. 决定或事故复盘完整交付，无未兑现承诺；
2. rationale / alternatives / 反保证 / 所有权边界**不再可能指导未来变更**——仍被 `docs/`、
   门禁台账、红证证据链（门禁/契约测试的反证出处）、负知识、复活条件引用者留活跃；
3. 历史理由值得保留（纯机械 / 小 UI 记录直接删，不进此层）。

事故复盘另需：新增防线已落 `evaluation.md` / `triggers.md`；五节骨架按
[notes/README §事故复盘](../README.md)，旧篇保留原形状（grandfather）。

不为凑数归档；边界个案用判断并留档。

## 冻结纪律

- **正文永不修改**：不重排版、不更新事实、不补链接、不删除。
- 搬移时唯一的机械编辑 = 在 `Status: implemented` 行下插一行 `Archived: <YYYY-MM-DD>`（头部四行 + 该行由 `note-seal` 与 `note-format` 的归档元数据条款把守）。
- **不检修档案的出链**；活跃文本指向此层的链接在搬移时重定向，或登记为历史指针
  （[checks/archived-note-pointers.json](../../checks/archived-note-pointers.json)）。
  边界：搬移当时因路径变更产生的出链重定向（仅改相对路径、不动任何内容）属于归档变更
  本身，不算检修；此后冻结。
  `md-links` 与 `md-anchors` 已免扫 `notes/archived/*.md` 出链（本页 `README.md` 目录宪章除外），
  不因活面重排或改标题逼改冻结历史；活面指向本层的入链仍由 `archived-note-pointer` 把守。
- 复活 = 写**新** Note 引用快照，档案本体不动。

## 阅读契约

只作历史证据；**不按档案里的“当前”陈述行动**。要现行事实，去 `docs/`；要现行决定理由，
去 [implemented/](../implemented/AGENTS.md)。

## 出门

无。冻结层不参与取代检查的“更新 owner”分支——取代动作发生在活跃区。
