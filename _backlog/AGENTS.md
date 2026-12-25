# _backlog/ · 状态机与把门规则

> 只收需澄清/查证/判断的工作；不是实施前置门，不授予实施授权（D19/D24）。用户直派按其范围执行。
> 本页 = agent 协议：frontmatter、状态机、下一步、审查、归档。工作路径/目录归属 = [README.md](README.md)；
> 卡片模板/初始 frontmatter = [issues/README.md](issues/README.md) · [bugs/README.md](bugs/README.md) · [research/README.md](research/README.md)；方法 = [methods/](methods/README.md)。
> **推敲前先核历史 ADR（全仓二步找法）**：① 读受影响域的 `docs/contracts/*.md`（或 `docs/{architecture,testing,policy}.md`，原地 1 跳看清域内核心 `implemented/` 与全部 `notes/rejected/` 指针）；② 扫 `notes/rejected/` 目录树 + 搜活跃 `notes/`（仓根 `.rgignore` 默认屏蔽 `notes/archived/`，防词汇漂移重踩旧坑）。推敲中消化掉的诱人错路按 [issue-to-note](methods/issue-to-note.md) 吐出至 `notes/rejected/` 或 owning Note，勿沉死在归档卡。

## 默认闭环

需预研先 research 后 issue；issue 按 [notes 准入](../notes/README.md#何时写一篇) 写（`none` 也走准入）；bug 按机制聚类（[方法](methods/bug-to-fix.md)）；`已结`/`已修`/失去最后一个消费者的 research 同变更自归档。用户说“收口”= 扫清全部已完结未归档项并报活口。细则 = [README §默认闭环](README.md#默认闭环)。

## frontmatter（status 首字段）

- issues：`status`、`opened`；bugs：`status`、`severity`、`opened`、`source`（来源分类见 bugs README）。
- research 题名页：`status`、`opened` + banner `> 状态：`；材料仍 `topic`、一行 `intent`，**不设** status。
- `status` = 当前阶段唯一家；状态行 `> 状态：` 镜像并记历史；目录只分活跃/归档。

## 状态 = 门，不是计时器

| 段 | issue | bug | research 题 |
|---|---|---|---|
| 研究 | `推敲中` | `排查中` | `调研中` |
| 定性（ready） | `待落地` | `修复就绪` | `已定性` |
| 落地 | `待落地` 期间 | `修复落地` | 结论转卡/Note |
| 审查/验收 | `等人拍板`（按重要性） | `修复落地`（判据/证据） | `已定性`（证据评审） |
| 归档 | `已结` | `已修` | 目录 + `> 归档：` |

侧态：`等人拍板`（任何活跃态等用户；只有用户能移动）、`叫停`（issue）、`待修`（bug）。

## 状态即下一步

- `推敲中` → 查证/收敛；`现在做` 票齐 → `待落地`；`以后做/不做/并入` → `已结`（去向）；缺用户判断 → `等人拍板`。
- `待落地` → 选去向（`proposed` RFC / `implemented` Note）；**不是授权**；交付/载体成立 → `已结`。
- `排查中` → `修复就绪`（根因 + 修法 + 判据；P1/P2 授权，P0/触面 → `等人拍板`）；`修复落地` → 跑判据/记证据/审查 → `已修`。
- `调研中` → 结论写进 `> 结论：` + `产出的卡` → `已定性`；无活跃消费者 → 整目录归档。
- `已结/已修` 只在归档池；与去向载体同变更；永不重开（复发 = 引用旧卡的新卡）。

## 翻转守卫（缺一不翻）

- `待落地` = `结论倾向：现在做` + 非空 `## 验收标准` + `去向`（proposed/implemented）+ 方案；只用于现在做。
- `修复就绪` = 根因证据 + 修法 + 非空 `## 修复判据`；P1/P2 修理型 = 修复授权；P0/入口链/门禁与验收合同/文档合同/pack 公共行为/顶层架构决策 → `等人拍板`。
- `已结/已修` = 审查/跳过已记 + 业务验收（如需）+ 去向载体成立 + 归档同变更；活跃卡 `可关闭：否`，`是` 只随归档翻转。bug 的 `修复落地`/`已修` 另须 `## 修复落地` 的 `json fix-evidence` 块（changes/red/green/guard，exit 为 oracle；旧卡 < 2026-11-15 grandfather），且 `changes` 与代码/测试同暂存集——只翻状态/移卡 = 假修（细则 = [bugs/README](bugs/README.md)；机械面 = `staged-change-pairing`）。
- `已定性` = 结论 + 证据评审 + `产出的卡` 已链；归档靠目录，不设独立状态。

## 审查（可跳，不可静默）

机械门禁/测试不跳；语义自审按风险（入口链/门禁与验收合同/文档合同/pack 公共行为/顶层架构决策/P0-P1 必审）；
用户验收按重要性（P0/公共行为/业务结果/阶段边界请用户）；跳过记 `审查：跳过 — 理由`，不写成 verified；Note 验证节只收实际证据。

## 沉默与归档

沉默不翻转；只有用户答复移动 `等人拍板`，只有用户叫停/复活。归档 = `git mv`，文件名不改、正文不重写；状态行带 🔒 的触发只有用户能判。

## 归档代谢与自足红线（L0 / L1 / L2）

- **分级保留**：`_archived/` 默认在工作树保留各池热窗（L0），`suspended_bugs/` 与 `suspended_issues/` 永久常驻 L0；超窗且无活面硬链接的历史由 `pnpm backlog:gc`（默认 `--dry-run`）出树进 L1 [`_archived/ledger.json`](_archived/ledger.json) 与 L2 Git 父提交历史（详解见 [`_archived/AGENTS.md`](_archived/AGENTS.md)）。
- **零读账本与查档**：**日常建/修 BUG 不改也不必读 `ledger.json`**（热窗非空时直接取盘上最大号 + 1，或运行 `pnpm backlog:gc --next-bug-id` 一步取号）；工作树查不到的旧卡运行 `pnpm backlog:history <BUG-NNN | stem | slug | 归档路径>` 还原，不是丢失。
- **禁改与冷指针**：严禁手改或缩减 `ledger.json`、回生已出树编号，或删除 `ledger.permanentGuards` 守卫文件；活面引用已出树归档记录一律使用反引号冷指针（`` `_backlog/_archived/...` ``），`docs/` 禁止 Markdown 链接指入 `_backlog/_archived/`。
