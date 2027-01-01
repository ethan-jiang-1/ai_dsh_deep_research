---
status: 已定性
opened: 2027-01-01
---

# DSH 0.4.0-rc.2 插件迁移：先保挂载，再收 workflow 退场

> 状态：已定性 ｜ 归档：2027-01-01
> 问题：`vendor/dsh` 从 `dsh-v0.3.0-rc.4` 升到官方 `dsh-v0.4.0-rc.2` 时，本仓的 deep-research-pack、测试、生成物与验证面需要怎样迁移，才能先保证插件正常安装和挂载？
> 消费者：用户 2027-01-01 直派升 pin；[迁移实施卡](../../settled_issues/2027-01-01-dsh-040rc2-vendor-pin-migration.md)。
> 产出的卡：[2027-01-01-dsh-040rc2-vendor-pin-migration](../../settled_issues/2027-01-01-dsh-040rc2-vendor-pin-migration.md)
> 结论：必须适配且可实施；先保插件安装/挂载，退场 workflow 活动面并用原生 research-worker 并行替代，同批修 Workspace v3 身份/清理器/WorkspaceFiles、客户端拆包、MCP sdk-preset 语义与全档证据。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2027-01-01-dsh-vendor-040rc2-migration.md](2027-01-01-dsh-vendor-040rc2-migration.md) | 迁移计划正文：上游破坏面、本仓映射、退场决策、实施顺序、验收与回滚 | 2027-01-01 |
