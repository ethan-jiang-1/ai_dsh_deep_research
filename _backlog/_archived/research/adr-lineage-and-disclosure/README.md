---
status: 已定性
opened: 2026-12-04
---

# ADR 脉络、否决记忆与渐进式披露机制调研

> 状态：已定性（2026-12-04，两轮源码考古与上游对照完成，最终架构已获用户拍板并落地结案）
> 问题：`docs/decisions.md`（D56 纯路由台账）、`notes/` 与 `_backlog/` 现行结构能否承担 ADR「选什么 + 为什么不选别的」的长期技术脉络？如何在不撞预算天花板、不制造双源不同步的前提下与 `vendor/dsh` 原生哲学兼容，并让整个仓库清楚明白 ADR 的标准找法？
> 消费者：[2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md)
> 产出的卡：[2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md)（已结，2026-12-04）、[实现 Note](../../../../notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md)
> 结论：**回归 `vendor/dsh` 原生 SSOT（拒绝在 `notes/` 旁另建平行 ADR 目录与生成索引）**：① `notes/` 是唯一 ADR 正本、`docs/contracts/*`（及顶层合同）原地直链本域核心 `implemented/` 与全部活跃 `rejected/`；② `docs/decisions.md` 降维为按 6 域分节的跨切面宪法短锚（新决策严准入刹车、取消 20 KB 总字节死顶改守单行密度、保留全部 `#dN` 锚点零断链）；③ 用 `.rgignore` 屏蔽 `notes/archived/` + 扩展 `note-owner` 强制 `notes/rejected/` 拥有活 `docs/` 入链 + 全仓 8 处入口统一写入「ADR 三步找法协议」 + 升级 `_backlog/methods/issue-to-note.md` 建立负知识（`rejected`）吐出闭环。
> 归档：2026-12-04

## 本方向范围与约束

- 只读调研、上游机制考古与架构定案；所有量化数据、门禁行为与上游原则均取自当前 HEAD 一手源码（含 `vendor/dsh/` `dsh-v0.2.1-rc.5` @ `b830ec950f` 只读权威）。
- 正式改造（门禁、合同挂链、入口找法、`_backlog/` 与 `notes/` 闭环）由产出的 issue 卡 [2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md) 分三切片推进落地。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-04-adr-lineage-and-progressive-disclosure.md](2026-12-04-adr-lineage-and-progressive-disclosure.md) | 首轮盘点诊断：机制考古、全仓定量盘点、`workflow/D45` 失效实证与渐进式披露断点分析 | 2026-12-04 |
| [2026-12-04-dsh-native-ssot-decision-architecture.md](2026-12-04-dsh-native-ssot-decision-architecture.md) | 二轮定案蓝图：`vendor/dsh` 1,270 篇规模原生考古、SSOT 双源排雷、全仓 8 处 ADR 标准找法协议、`issue-to-note` 负知识吐出规则与三切片推进计划 | 2026-12-04 |
