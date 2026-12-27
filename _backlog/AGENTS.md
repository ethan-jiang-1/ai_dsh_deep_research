# _backlog/ · 状态机与把门规则

> 只收需澄清/查证/判断的工作；不是实施前置门，不授予授权。用户直派按其范围执行。
> 协议正本 = 本页；模板 = [issues](issues/README.md) · [bugs](bugs/README.md) · [research](research/README.md)；方法 = [methods/](methods/README.md)；工作路径 = [README.md](README.md)。
> **推敲前二步核 ADR**：① 读受影响域的 `docs/contracts/*.md` 或顶层合同；② 扫 `notes/rejected/` 与活跃 `notes/`（`.rgignore` 屏蔽 `notes/archived/`）。被否错路按 [issue-to-note](methods/issue-to-note.md) 吐出至 `notes/rejected/` 或 Note。

## 默认闭环

需预研先 research 后 issue；issue 按 [notes 准入](../notes/README.md#何时写一篇) 写；bug 按机制聚类（[方法](methods/bug-to-fix.md)）；`已结`/`已修`/无活跃消费者的 research 同变更自归档。“收口”= 扫清已完结未归档项并报活口（[README §默认闭环](README.md#默认闭环)）。

## frontmatter（`status` 首字段）

- issues：`status`、`opened`；bugs：`status`、`severity`、`opened`、`source`。
- research 题名页：`status`、`opened` + banner `> 状态：`；材料用 `topic`、一行 `intent`，不设 `status`。
- `status` = 阶段唯一家；`> 状态：` 镜像并记历史；目录只分活跃/归档。

## 状态 = 门，不是计时器

| 段 | issue | bug | research 题 |
|---|---|---|---|
| 研究 | `推敲中` | `排查中` | `调研中` |
| 定性 | `待落地` | `修复就绪` | `已定性` |
| 落地 | `待落地` 期间 | `修复落地` | 结论转卡/Note |
| 审查/验收 | `等人拍板` | `修复落地` | `已定性` |
| 归档 | `已结` | `已修` | 目录 + `> 归档：` |

侧态：`等人拍板`（仅用户移动）、`叫停`（issue）、`待修`（bug）。

## 状态流转与翻转守卫（缺一不翻）

- **`推敲中 → 待落地`**：`结论倾向：现在做` + 非空 `## 验收标准` + `去向`（proposed/implemented）+ 方案；`待落地` 不是授权，载体成立再归档。`以后做/不做/并入` → `已结`；缺用户判断 → `等人拍板`。
- **`排查中 → 修复就绪`**：根因证据 + 修法 + 非空 `## 修复判据`。P1/P2 修理型为修复授权；P0/入口链/门禁与验收合同/文档合同/pack 公共行为/顶层架构决策 → `等人拍板`。
- **`修复落地 / 已修`**：须含 `## 修复落地` 的 `json fix-evidence`（changes/red/green/guard；旧卡 < 2026-11-15 grandfather），且 `changes` 与代码/测试同暂存集（`staged-change-pairing`）；细则 = [bugs/README](bugs/README.md)。
- **`已结 / 已修`**：只住归档池，同变更落去向载体与 `可关闭：是`（活跃卡 `否`）；永不重开（复发 = 引旧卡的新卡）。
- **`调研中 → 已定性`**：`> 结论：` 非空 + 证据评审 + `产出的卡` 已链；无活跃消费者即整目录归档。

## 审查（可跳，不可静默）

机械门禁/测试不跳；语义自审按风险（入口链/门禁/合同/pack 公共行为/顶层架构/P0–P1 必审）；跳过记 `审查：跳过 — 理由`，不得写成 verified。Note 验证节只收实际证据。

## 沉默与归档

沉默不翻转；只有用户答复移动 `等人拍板` 或叫停/复活。归档用 `git mv`，不改文件名、不重写正文；带 🔒 的触发仅用户可判。

## 归档代谢与自足红线（L0 / L1 / L2）

- **分级保留**：`_archived/` 默认留各池热窗（L0），`suspended_*` 常驻 L0；超窗且无活面硬链者经 `pnpm backlog:gc`（默认 `--dry-run`）出树进 L1 [`_archived/ledger.json`](_archived/ledger.json) 与 L2 Git 历史（[`_archived/AGENTS.md`](_archived/AGENTS.md)）。
- **零读账本与查档**：建/修 BUG 取盘上最大号 + 1 或 `pnpm backlog:gc --next-bug-id`；旧卡运行 `pnpm backlog:history <id|stem|slug|路径>` 还原。
- **禁改与冷指针**：禁手改 `ledger.json`、回生已出树编号或删 `permanentGuards` 守卫；活面引用已出树件用反引号冷指针（`docs/` 禁链接指入 `_backlog/_archived/`）。
