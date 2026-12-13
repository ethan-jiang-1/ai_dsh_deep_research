# _archived/ · 已离开活跃区的记录

> 归档层操作宪章、硬红线与容错速查 = [AGENTS.md](AGENTS.md)。

归档按最终状态分池，并实行 **L0（工作树热窗） / L1（[`ledger.json`](ledger.json) 机读冷账本） / L2（Git 父提交历史）** 分级代谢：
- **L0 热窗**：`fixed_bugs` 与 `settled_issues` 按分池默认上限保留最近归档，`research` 保留近窗已定性目录，`suspended_bugs` 与 `suspended_issues` 常驻 L0、不参与自动出树；
- **L1 冷账本**：`pnpm backlog:gc`（默认 `--dry-run`，`--apply` 执行出树）将超窗且无活面硬入链的记录折叠写入 [`ledger.json`](ledger.json)（已出树编号区间/stem、`nextBugIdFloor` 水位线、永久守卫路径与批次父 SHA）；
- **L2 按需还原**：通过 `pnpm backlog:history <BUG-NNN | stem | slug>` 直接从 L0 或 L1 记录的 `parentSha` 还原历史正文，各门禁日常仅读 L0 + L1（对浅克隆零依赖）。

| 池 | 内容 | 索引与代谢策略 |
|---|---|---|
| [settled_issues](settled_issues/README.md) | 已有结论的问题卡 | 按文件名热窗保留；超窗入 [`ledger.json`](ledger.json) |
| [suspended_issues](suspended_issues/README.md) | 用户明确叫停、尚无结论的问题 | 常驻 L0，不参与自动出树 |
| [fixed_bugs](fixed_bugs/README.md) | 已修复缺陷记录 | 按 BUG 编号热窗保留；守卫路径沉淀进 `permanentGuards` |
| [suspended_bugs](suspended_bugs/README.md) | 已确认但尚未修复的缺陷 | 常驻 L0，不参与自动出树 |
| [research](research/README.md) | 不再服务活跃卡的历史研究材料 | 按归档时间窗保留（`--include-research` 才出树） |

历史索引与热窗正文不随意重写；新记录退出活跃区时更新来源与目标 README，新增 BUG 号由 `pnpm backlog:gc --next-bug-id` 按热窗与 `nextBugIdFloor` 单调算号。
