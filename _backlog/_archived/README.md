# _archived/ · 已离开活跃区的记录

> 归档层操作宪章、硬红线与容错速查 = [AGENTS.md](AGENTS.md)。

归档按最终状态分池，**静态保存**（2026-12-29 收口：旧 `backlog-gc` / `backlog:history` / `backlog-liveness` / `staged-change-pairing` / `fix-evidence` 工具链已退役，无自动 GC 与热窗；[`ledger.json`](ledger.json) 只作最后一次机读快照留档，不再更新）：
- `fixed_bugs/`、`settled_issues/`、`suspended_bugs/`、`suspended_issues/`、`research/` 全量保留盘上；
- 归档由手工 `git mv` 完成并更新来源/目标索引；薄层历史可用 `git log --follow` 查看。

| 池 | 内容 | 索引与代谢策略 |
|---|---|---|
| [settled_issues](settled_issues/README.md) | 已有结论的问题卡 | 静态保留；历史快照见 [`ledger.json`](ledger.json) |
| [suspended_issues](suspended_issues/README.md) | 用户明确叫停、尚无结论的问题 | 常驻 L0，不参与自动出树 |
| [fixed_bugs](fixed_bugs/README.md) | 已修复缺陷记录 | 静态保留；历史快照见 [`ledger.json`](ledger.json) |
| [suspended_bugs](suspended_bugs/README.md) | 已确认但尚未修复的缺陷 | 常驻 L0，不参与自动出树 |
| [research](research/README.md) | 不再服务活跃卡的历史研究材料 | 按归档时间窗保留（`--include-research` 才出树） |

历史索引与正文不随意重写；新记录退出活跃区时更新来源与目标 README，新 BUG 号 = 盘上现有 `BUG-*` 与快照 `nextBugIdFloor` 的较大者 + 1。
