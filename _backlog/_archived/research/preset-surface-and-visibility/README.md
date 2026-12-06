---
status: 已定性
opened: 2026-12-06
---

# preset-surface-and-visibility：单用户入口（Lead）深研产品的 Preset 零选择器架构与原生能力复用

> 状态：已定性
> 问题：在单用户入口角色的深研插件（`dsh-deep-research-pack`）中，10 个非用户直选 preset（内部研究子代理/worker 5 个 + 方法编辑共创档 1 个 + DSH 出厂编码模式 4 个）与唯一入口 Lead 一并暴露在首页下拉与设置页，造成认知过载、窄屏挤压与误选连锁 bug；如何在零改动 `vendor/dsh/` 前提下彻底消除用户对角色/Preset 的选择动作，同时守住所有内部机制与历史会话兼容？
> 消费者：[2026-12-06-single-entry-preset-surface.md](../../settled_issues/2026-12-06-single-entry-preset-surface.md)（2026-12-06；已定案路线 D 零选择器架构并归档）
> 产出的卡：[2026-12-06-single-entry-preset-surface.md](../../settled_issues/2026-12-06-single-entry-preset-surface.md)（已结）
> 结论：与多高管入口的 `company-pack` 不同，`deep-research-pack` 唯一用户入口是 `lead`，无需也不应照搬「白名单下拉选择器」；当前最优为「零选择器架构」——Host 侧保持全量原生注册不动 + `cordis.patch.yml` 禁用 `ui-agent-preset`（使 `conversation.hero.agentPreset` 空槽静默退场、Hero 行自然收口为工作区 + 偏好）+ 三处极小边界收口（补 8 条 `settings.agentPreset` 兜底字典防 `ui-settings-plugin-inventory` 裸 key、启动自愈脏 `selectedDefault` 回 `lead`、历史非 Lead 会话顶栏仅异常态只读提示）。
> 归档：2026-12-06

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-06-single-entry-preset-surface-architecture.md](2026-12-06-single-entry-preset-surface-architecture.md) | 本仓 11 个 preset 与连锁工程债盘点、`vendor/dsh` 一手机制实证、五路线对比、零选择器架构与三处边界收口蓝图、消费者影响矩阵及待拍板口径 | 2026-12-06 |
