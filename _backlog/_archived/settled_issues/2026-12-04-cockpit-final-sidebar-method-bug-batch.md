---
status: 已结
opened: 2026-12-04
closed: 2026-12-04
---

# 推敲：驾驶舱终稿、侧栏快捷键、状态轨道、方法库与冒烟缺陷批修复（BUG-532…556）

> 立卡：2026-12-04 ｜ 结项：2026-12-04 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md`（用户 2026-12-04 授权 owner 自主全量闭环）
> 对象：`_backlog/bugs/` 中 `BUG-532`–`BUG-556` 全量活跃缺陷卡。

**问题与期望结果：** 经代码审查与真浏览器探索发现跨越侧栏快捷键接缝、终稿/简报双渲染、状态与数据折算、方法库及冒烟门禁的多组真实缺陷。按根因聚类一次性实现红→绿修复、双半构建、L0 全量校验与真浏览器冒烟，并在同次归档清零。

## 聚类总表（按机制归簇）

| 卡 | 症状摘要 | 表面 / 边界 | 共有根因簇 | 严重级 | 处置 |
|---|---|---|---|---|---|
| [BUG-532](../fixed_bugs/BUG-532-session-shortcuts-bypass-hub-leave-guard.md) | `session.new`/`fork` 绕过 Hub 离页守卫 | `research-sidebar-wiring.ts` | 簇 A：侧栏/快捷键/预设接缝 | P1 | 已修 |
| [BUG-533](../fixed_bugs/BUG-533-sidebar-shortcuts-silent-consume-in-hub.md) | Hub 态无声消费 `rename`/`archive` 或放行后台归档 | `research-sidebar-wiring.ts` | 簇 A：侧栏/快捷键/预设接缝 | P2 | 已修 |
| [BUG-534](../fixed_bugs/BUG-534-sidebar-orphan-treeitem-and-rename-input-a11y.md) | `treeitem` 缺 `tree` 父容器且输入框缺 `aria-label` | `SidebarBrowserSections.tsx` / `SidebarRowMenu.tsx` | 簇 A：无障碍容器契约 | P2 | 已修 |
| [BUG-539](../fixed_bugs/BUG-539-research-hub-shows-wrong-workspace-on-switch.md) | Hub 未优先绑定 `mainView` 当前主会话工作区 | `ResearchHubPanel.tsx` | 簇 A：跨面板会话锁定 | P1 | 已修 |
| [BUG-544](../fixed_bugs/BUG-544-start-research-ignores-selected-sidebar-workspace.md) | 侧栏选中工作区未透传至新研究各入口 | `research-sidebar-wiring.ts` / `index.ts` | 簇 A：工作区过滤共享态 | P1 | 已修 |
| [BUG-545](../fixed_bugs/BUG-545-start-research-reuses-non-lead-blank-session.md) | `buildStartResearchOptions` 漏传 `agentPreset: 'lead'` | `startup.ts` | 簇 A：角色预设边界 | P1 | 已修 |
| [BUG-547](../fixed_bugs/BUG-547-single-ws-search-archived-only-blank-void.md) | 单工作区仅搜中已归档时不自动展开且搜索钮消失 | `ResearchSidebarBrowser.tsx` / `SidebarBrowserSections.tsx` | 簇 A：侧栏显隐状态机 | P2 | 已修 |
| [BUG-551](../fixed_bugs/BUG-551-promote-session-sends-lead-kickoff-to-non-lead-preset.md) | 「深挖」向非 Lead 会话直接下发 Lead 提示 | `research-sidebar-wiring.ts` | 簇 A：角色预设边界 | P1 | 已修 |
| [BUG-552](../fixed_bugs/BUG-552-confirm-rename-skips-saving-unpersisted-fallback-title.md) | 未持久化回退标题不改字点保存被误判未改动 | `useSidebarSessionActions.ts` / `ResearchSidebarBrowser.tsx` | 簇 A：持久态与展示态分离 | P2 | 已修 |
| [BUG-535](../fixed_bugs/BUG-535-deck-html-hardcoded-en-010-print-blank.md) | 导出 HTML 表头硬编码中文缺失、`010` 编号与打印尾空白 | `deck-html.ts` / `BriefView.tsx` | 簇 B：双渲染器共享与本地化 | P2 | 已修 |
| [BUG-538](../fixed_bugs/BUG-538-brief-view-missing-metric-th-column-mismatch.md) | 矩阵省略 `columns` 时表头与数据列错位及英文 `Tier` | `deck-html.ts` / `BriefView.tsx` | 簇 B：双渲染器共享与本地化 | P1 | 已修 |
| [BUG-541](../fixed_bugs/BUG-541-deck-html-short-row-cells-column-mismatch.md) | `row.cells` 短于 `comp.columns` 时列数不齐 | `deck-html.ts` | 簇 B：双渲染器共享与本地化 | P2 | 已修 |
| [BUG-542](../fixed_bugs/BUG-542-citation-linkify-breaks-escaped-brackets.md) | 引用转换破坏 `\[` 转义边界 | `citation-linkify.ts` | 簇 B：引用转义解析 | P2 | 已修 |
| [BUG-543](../fixed_bugs/BUG-543-final-studio-brief-empty-220px-left-column.md) | Studio 模式 `BriefView` 左侧占位空 `<div>` 留白 | `ResearchFinalTab.tsx` / `brief-status.ts` / CSS | 簇 B：精读台三栏收敛 | P2 | 已修 |
| [BUG-546](../fixed_bugs/BUG-546-final-tab-silent-on-invalid-brief-and-stale-cache.md) | 损坏 `brief` 静默无告警且切页返航滞留过期缓存 | `ResearchFinalTab.tsx` / `brief-status.ts` | 簇 B：工件故障显性化 | P1 | 已修 |
| [BUG-548](../fixed_bugs/BUG-548-claims-audit-filter-resets-on-rerender.md) | `ClaimsAuditView` 因 `summary.rows` 引用变化清空筛选 | `ClaimsAuditView.tsx` / `StudioInspectorPane.tsx` | 簇 B：稳定标识重置 | P2 | 已修 |
| [BUG-555](../fixed_bugs/BUG-555-final-toolbar-wraps-two-rows-at-standard-sidebar-width.md) | 窄右栏下 `FinalToolbar` 折成双行 | `FinalToolbar.tsx` / `ResearchFinalTab.module.css` | 簇 B：窄栏单行响应式 | P2 | 已修 |
| [BUG-540](../fixed_bugs/BUG-540-runs-catalog-archived-delivered-marked-delivered.md) | `archive/` 已交付档案误标为 `delivered` | `runs-catalog.ts` | 簇 C：状态/轨道/协议/cmd/title/方法库 | P2 | 已修 |
| [BUG-549](../fixed_bugs/BUG-549-track-rail-places-midway-anchor-after-final.md) | `TrackRail` 将扩展锚点放在「交付」步骤之后 | `TrackRail.tsx` | 簇 C：轨道序一致性 | P2 | 已修 |
| [BUG-550](../fixed_bugs/BUG-550-protocol-card-drops-output-deviations-and-bandless-effort.md) | `ProtocolCard` 丢弃 `output`、`deviations` 与无 `band` 预算 | `ProtocolCard.tsx` | 簇 C：协议全字段投影 | P2 | 已修 |
| [BUG-553](../fixed_bugs/BUG-553-research-defaults-slash-command-hardcoded-bilingual.md) | `/research-defaults` 描述中英混排硬编码 | `defaults/index.ts` / `research-commands.ts` | 簇 C：双语命令覆写 | P2 | 已修 |
| [BUG-554](../fixed_bugs/BUG-554-session-title-fallback-leaks-xml-md-and-misses-xin-yanjiu.md) | 冷会话标题兜底漏脱 `<system_notice>`/`# ` 与「新研究」 | `session-title-fallback.ts` | 簇 C：标题清洗闭集 | P2 | 已修 |
| [BUG-556](../fixed_bugs/BUG-556-method-library-duplicate-name-react-key-and-selection-bug.md) | 我的库同名条目键撞车与多行双亮 | `MethodLibraryView.tsx` / `useLibraryData.ts` / `model.ts` | 簇 C：实例唯一键隔离 | P2 | 已修 |
| [BUG-536](../fixed_bugs/BUG-536-product-boot-smoke-red-after-ux-overhaul.md) | 首屏改版后 `product-boot` 过时断言失败 | `checks/smoke/product-boot.entry.mjs` | 簇 D：冒烟契约对齐 | P1 | 已修 |
| [BUG-537](../fixed_bugs/BUG-537-cockpit-locale-s29-red-after-auto-final.md) | `cockpit-locale` S29 未经 `addTab` 误读自动打开的终稿 | `checks/smoke/cockpit-locale.entry.mjs` | 簇 D：冒烟导航选择器 | P1 | 已修 |

## 方案与取舍

见批 Note [2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)。

## 判据形状（引入/修改判据时必填；否则写「不适用」）

不适用 — 仅修正客户端状态、纯折算函数、双语字典及冒烟导航选择器，不改变盘上运行件契约与阶段拓扑。

## 验收标准

1. L0：`pnpm verify`、`pnpm test`、`pnpm typecheck`、`pnpm lint` 全绿零跳过；
2. 构建与真机：`pnpm --filter dsh-deep-research-pack build`、`product-boot.entry.mjs`、`cockpit-locale.entry.mjs` 通过；
3. 全卡结构化 `json fix-evidence`、`guard-ledger` 及同次 `git mv` 归档完成。

## 关闭条件

全部卡已完成红→绿修复、验证、台账同步与归档。
