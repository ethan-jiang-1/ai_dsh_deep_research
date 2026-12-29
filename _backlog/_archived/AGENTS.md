# _backlog/_archived/ · 冻结历史与查档说明

> **定位**：`_backlog/_archived/` 是问题、缺陷与研究题结案后的静态历史。全局状态机见 [../AGENTS.md](../AGENTS.md)，目录总览见 [README.md](README.md)。

## 现状（2026-12-29 收口）

- 旧 backlog 自动代谢子系统（`backlog-gc` / `backlog:history` / `backlog-liveness` / `staged-change-pairing` / `fix-evidence` 以及 `ledger.json` 的日常更新）已退役；当前没有热窗、自动出树或 L1/L2 还原工具链。
- `_archived/` 全量静态保存：`fixed_bugs/`、`settled_issues/`、`suspended_bugs/`、`suspended_issues/`、`research/`；`ledger.json` 仅作最后一次机读快照留档，不再读写或更新。
- 归档 = 手工 `git mv` 到对应池并在来源/目标 README 更新索引。归档正文保持原样，不为新模板重写。

## 查档

- 直接 `rg` / 阅读 `_backlog/_archived/` 盘面；薄层已出树的旧记录用 `git log --follow -- <path>` 查 Git 历史（`ledger.json` 的 `epochs[].parentSha` 是快照时的线索）。
- 新 BUG 编号 = 盘上现有 `BUG-*` 与快照 `watermark.nextBugIdFloor` 的较大者 + 1；不要重新使用已归档编号。

## 冷指针纪律

- 活面文档引用已归档记录用反引号冷指针（`` `_backlog/_archived/...` ``）；`docs/` 不得用 Markdown 链接指入 `_backlog/_archived/`。
- 归档层本身不再有机械门禁；仍以 [../AGENTS.md](../AGENTS.md) 的状态机为协议正本。
