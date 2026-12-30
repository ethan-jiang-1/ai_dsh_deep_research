---
status: 已定性
opened: 2026-12-30
---

# 侧栏与全局工作台导航腾挪：研究档案下沉左栏、红框一级直达

> 状态：已定性
> 问题：如何将「研究档案」从全局 Hub 二级 Tab 迁出到左侧栏底部浏览区（并重构为适合窄侧栏的差异化形态），同时利用左侧栏顶部区域重新规划「方法库」「开题默认」等一级入口、取消主区冗余 Tab 栏，以提升日常研究体验？
> 消费者：用户 2026-12-30 界面走查直派推敲并拍板授权自主落地
> 产出的卡：[2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md](../../settled_issues/2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md)
> 结论：采纳方案 A + 品牌更名 `Sousa`（研究档案下沉左栏底部补位/全量抽屉 + 原生 HoverCard，红框平铺方法库与开题默认一级入口，退役蓝框 3-Tab 与 `RunsView.tsx`），已全量落地验收并沉淀至 [Sousa 品牌更名与导航腾挪 Note](../../../../notes/implemented/feature/2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md)。
> 归档：2026-12-30

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-30-sidebar-hub-navigation-reorg.md](2026-12-30-sidebar-hub-navigation-reorg.md) | 现状解剖、用户企图还原、绿框/红框腾挪方案对比、交互原型线框与架构/门禁波及清单 | 2026-12-30 |
| [prototype-reorg.html](prototype-reorg.html) | 深色 DSH 原生风格高保真可交互多方案对比原型（主推方案 A / 方案 B / 方案 C / 旧版对照 + 窄栏预览） | 2026-12-30 |
| [2026-12-30-scheme-a-deep-design.md](2026-12-30-scheme-a-deep-design.md) | 方案 A 工程级深度敲打：7 处源码边界坑确定解、分片实施路线与 5 个经实查去重的新品牌名候选 | 2026-12-30 |
