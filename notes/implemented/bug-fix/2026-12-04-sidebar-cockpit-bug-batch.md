# Agent Note: 研究侧栏与驾驶舱首屏/工作台替换接缝与真值投影收口（BUG-515..531）

Status: implemented

## Problem

用自研极薄侧栏（`ResearchSidebarShell` + `ResearchSidebarBrowser`）接管 DSH 原生 `ui-sidebar` / `ui-workspace` 并叠加首屏 `StartCard` 与全局 `ResearchHubPanel` 后，跨槽位接缝集中暴露了两类根因问题：

1. **接管原生浏览器与侧栏外壳时遗漏宿主生命周期、反馈与无障碍契约（`BUG-515 / 517 / 518 / 519 / 520 / 521 / 525 / 526 / 529 / 530 / 531`）**：
   - `ui-workspace` 被禁用且 `observeFixedInput` 消费快捷键后，原生归档弹窗、6 秒撤销 `Toast`、已归档恢复入口、主动拒绝二次确认（`WorkspaceArchiveError`）以及当前会话被归档时的工作区回落（`startResearch(preferredCwd)`）一并丢失，导致误点或快捷键归档当前会话直接落入死空屏与会话释放异常；
   - `ResearchSidebarShell` 声明的 `sidebar.panellist.actions` 与 `shortcuts` 服务未全量消费且采用一次性同步抓拍（错过晚挂载服务）；行组件使用 `role="button"` 且缺失 `aria-selected` 导致原生行定位契约断裂；`onKeyDown` 未校验 `event.target === event.currentTarget`、自动展开抽屉使用 level-triggered 效果、`SidebarRenameModal` 与 `DefaultsPanel` 未守卫中文 IME 组合态 `Enter`、批量清理未排除置顶项且无确认弹窗或部分失败汇总、删除当前过滤工作区后界面残留幽灵状态且相对时间缺少定时刷新；`!wide` 折叠态早退丢弃了挂载在同棵树下的 Portal 弹窗与撤销 `Toast`。
2. **跨面板会话真值与离页守卫各自为政（`BUG-516 / 522 / 523 / 524 / 527 / 528`）**：
   - `StartCard`、`ResearchHubPanel` 与 `resolveRunSessionMatch` 各自读取会话列表时忽略了 `workspaces.archivedSessionIds`，把已归档会话暴露在最近研究与 Run 归属中；
   - `StartCard` 忽略 `running` 布尔真值而给已暂停课题误画进行中圆点，并在点选模板时直接覆写用户模板后的手改草稿；
   - `ResearchHubPanel` 的方法库未保存草稿离页守卫只守自身内部切换，侧栏与导航动作（`startResearch` / `backToChat` / `openSession` / `openSessionFinal` / `promoteSession`）直接切走导致丢稿；分段页签容器写窄定宽导致中英文标签折行裁切。

## Decision

统一收口为两条跨面工程规则（逐卡证据与映射见 [总归档卡](../../../_backlog/_archived/settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)）：

1. **接管原生侧栏与快捷键时必须完整承接宿主反馈、状态标注与折叠态 Portal 生命期**：
   - [useSidebarSessionActions.ts](../../../packages/deep-research-pack/src/client/sidebar/useSidebarSessionActions.ts) 承接归档主路径、仅在 `WorkspaceArchiveError`（`workspace/session-active`）时弹出停止确认弹窗、`onArchivedCurrent(cwd)` 安全落点回调、基于 `sweeping` 锁与置顶排除（[sidebar-partition.ts](../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts)）的批量整理，以及弹窗内联 `[role="alert"]` 报错；
   - [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx) 在折叠态（`!wide`）与展开态共享同一组 Portal 弹窗与 6 秒撤销 `Toast` 挂载边界，统一 `archived` 折叠抽屉恢复入口、60 秒相对时间定时器与工作区存在性回落；
   - [SidebarBrowserSections.tsx](../../../packages/deep-research-pack/src/client/sidebar/SidebarBrowserSections.tsx) 与 [SidebarRowMenu.tsx](../../../packages/deep-research-pack/src/client/sidebar/SidebarRowMenu.tsx) 统一行级 `role="treeitem"` + `aria-selected`、`event.target === event.currentTarget` 键盘隔离、全形态图钉标、唯一 `aria-label`、search clear 回焦与 IME 组合态 `Enter` 守卫（同类守卫同步落至 [DefaultsPanel.tsx](../../../packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx)）；
   - [research-sidebar-wiring.ts](../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts) 与 [ResearchSidebarShell.tsx](../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarShell.tsx) 经响应式 `shortcuts` 订阅与 `observeFixedInput` 统一接管搜索/新建工作区/重命名/归档快捷键（异步失败显性记录）、订阅并渲染 `sidebar.panellist.actions`，并通过 `sessions.using` 串联冷会话 `promoteSession` 失败显性抛错。
2. **跨面板共享单一归档/运行态真值、草稿保护与共享离页守卫**：
   - `archivedSessionIds` 过滤与 `resolveSessionDotState`（[research-projection.ts](../../../packages/deep-research-pack/src/lib/events/research-projection.ts)）作为唯一真值同时约束 [StartCard.tsx](../../../packages/deep-research-pack/src/client/start-and-chrome/StartCard.tsx)、[ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx) 与左侧栏分区；`StartCard` 经 `useInput` 与 `lastTemplateRef` 区分未编辑模板与手改草稿，仅在空白或未手改时替换；
   - [rightbar-nav.ts](../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts) 与 [index.ts](../../../packages/deep-research-pack/src/client/index.ts) 暴露共享 `createHubNavControl`（`registerHubLeaveGuard` / `canLeaveActivePanel`），统一拦截 Hub 活跃时的 `backToChat`、`startResearch`、`openSession` 与 `openSessionFinal`，同时放宽 [hub.module.css](../../../packages/deep-research-pack/src/client/research-hub/hub.module.css) 分段页签容器宽约束防截断。

## Alternatives considered

- **继续在 `ResearchSidebarBrowser.tsx` 堆叠逻辑而非拆出 `SidebarBrowserSections.tsx` 与 `useSidebarSessionActions.ts`**：会突破 `client-file-size` 单文件 500 行预算并把状态突变与多分区 JSX 混在同一文件内。
- **只在 `SidebarRenameModal` 修 IME 而放任 `DefaultsPanel` 受众输入**：同类 BUG 会在相邻配置表单继续误提交未上屏拼音，按契约探针纪律一并类修。
- **保持无撤销直接归档与自动删除置顶旧对话**：P0 数据安全缺陷不可接受，必须与原生 `ui-workspace` 撤销 Toast 及确认提示保持一致。

## Verification

本批改动连同客户端拆分、台账收口与归档状态切换后，统一通过仓库无凭据全量验证链路与真浏览器烟测；唯一未全绿的既有用例 `cockpit-locale.entry.mjs` S29 为脚本既有 `openGuide` 选择器假设问题，详见归档总卡记录。

## Related

- 归档总卡与 17 张缺陷详情：[2026-12-04-sidebar-cockpit-bug-batch](../../../_backlog/_archived/settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)
- 现行契约文档：[client-ui](../../../docs/contracts/client-ui.md)
- 核心回归守卫：[research-sidebar.spec.mjs](../../../tests/cockpit/client/research-sidebar.spec.mjs) · [research-hub-panel.spec.mjs](../../../tests/cockpit/client/research-hub-panel.spec.mjs) · [start-card.spec.mjs](../../../tests/cockpit/client/start-card.spec.mjs) · [defaults-panel-confirm.spec.mjs](../../../tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs) · [sidebar-partition.spec.mjs](../../../tests/cockpit/lib/workspace/sidebar-partition.spec.mjs) · [research-projection.spec.mjs](../../../tests/cockpit/lib/events/research-projection.spec.mjs)

## Consequences

- **单文件预算守恒**：将侧栏渲染与异步动作拆分至 `SidebarBrowserSections.tsx` / `useSidebarSessionActions.ts`，并将 Hub 离页守卫控制器收入 `rightbar-nav.ts`，确保全部 `src/client/*.ts(x)` 保持在 500 行以内。
- **契约耦合点收口**：后续任何新增侧栏行状态、快捷键接管或从侧栏离开主工作区的入口，均须复用 `archivedSessionIds`、`resolveSessionDotState` 与 `canLeaveActivePanel()`，并维持 `role="treeitem"` + `aria-selected` 行键定位契约。
