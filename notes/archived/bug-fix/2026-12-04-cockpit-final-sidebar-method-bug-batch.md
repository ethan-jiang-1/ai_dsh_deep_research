# Agent Note: 驾驶舱侧栏/快捷键、终稿与简报、研究状态、方法库与默认指令跨面故障收口（BUG-532..556）

Status: implemented
Archived: 2026-12-07

## Problem

在完成侧栏薄壳、Hub 与终稿简报重构后，跨端端到端与结构自查集中暴露出四组共性设计漏洞（逐卡详情见 [总结项卡](../../../_backlog/_archived/settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)）：

1. **快捷键离页护栏、工作区路由与预设隔离断裂（`BUG-532 / 533 / 534 / 539 / 544 / 545 / 547 / 551 / 552`）**：
   - `observeFixedInput` 放行了 Hub 激活期间的 `session.new` / `session.fork`，且先于 `panelActive` / 非 blank 目标校验消费 `session.rename` / `session.archive`，在 `ui-workspace` `session.archive` 不查面板态的情况下引发后台误归档风险与空白会话误吞键；
   - `selectedWorkspacePath` 困在 `ResearchSidebarBrowser` 组件局部，导致 `ResearchSidebarShell`、`ResearchHeaderLeading`、`ResearchHubPanel` 与 `session.new` 全部退回首工作区；`buildStartResearchOptions` 无 `prompt` 时省略 `{ agentPreset: 'lead' }`，导致 `ui-workspace` 复用非 `lead` 角色空白会话；`promoteSession` 未检查会话 `agentPreset` 就向 `scout` 等子役会话发送 Lead 指令；`ResearchHubPanel` 未优先按 `retainedBy.mainView > 0` 锁定当前主会话；
   - 参谋台 `role="treeitem"` 缺乏 `role="tree"` 父容器、改名输入框缺 `aria-label`、回退显示名（如 `drt_<slug>`）与 `persistedTitle` 混同导致不改字保存被跳过、以及单工作区仅命中已归档条目时搜索开关消失且已归档抽屉不自动展开。

2. **终稿与简报双渲染器偏移、视图状态与窄栏响应失配（`BUG-535 / 538 / 541 / 542 / 543 / 546 / 548 / 555`）**：
   - `BriefView` 与 `deck-html` 各自渲染比较矩阵时缺少共享表头/单元格列宽对齐，且 `deck-html` 硬编码英文表头、`Breakdown` 与 `010` 页码且缺少 `@media print` 末页分页抑制；
   - `linkifyEvidenceCitations` 在未配对 `[` 处切断纯文本片段丢弃前置反斜杠，`\[` 被错误改写成证据链接；
   - `ResearchFinalTab` 在全屏无左侧目录时向三列 Grid 填入空 `<div>` 留白、`brief-vN.json` 损坏/清空时既无 `role="alert"` 告警也不退出失效简报视图，且切页重入时不核对 `briefName` 联合版本；`ClaimsAuditView` 依赖 `summary.rows` 引用而非稳定 `docKey` 导致后台轮询冲刷风险筛选；`FinalToolbar` 导出按钮在窄右栏折成双行。

3. **状态归类、轨道顺序、协议覆盖、本地化覆写与重复条目碰撞（`BUG-540 / 549 / 550 / 553 / 554 / 556`）**：
   - `scanRunsCatalog` 先判 `delivered` / 审查结果后判 `location === 'archive'` 掩盖归档态；`TrackRail` 将扩展锚点 append 到 `交付` 之后；`ProtocolCard` 丢弃 `band === null` 时的 `nodesMax` 及 `output` / `deviations`；
   - Host `/research-defaults` 使用混写描述，客户侧 `CommandUiRuntime` 未对斜杠候选列表做动态本地化覆写；`session-title-fallback` 泄漏 `<system_notice>` 与 Markdown `# ` 并遗漏通用占位标题；`MethodLibraryView` 我的库以 `entry.name` 做 React key 和选中比较致使同名条目冲突。

4. **UX 改版与自动弹终稿后的真机冒烟脱节（`BUG-536 / 537`）**：
   - `product-boot.entry.mjs` 停留在旧版首屏徽标和模板数断言；`cockpit-locale.entry.mjs` `openGuide` 在终稿自动打开场景命中已开 `[data-sidebar-right-tab]` 未先点开 Guide。

## Decision

按同机制归一、先红后绿、不改 `vendor/dsh/` 与共享组件 <= 500 行原则收口：

1. **侧栏快捷键、工作区挑选与角色预设安全边界**：
   - 在 [research-sidebar-wiring.ts](../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts) 提升 `selectedWorkspacePath` 为共享 Observable 并经 [index.ts](../../../packages/deep-research-pack/src/client/index.ts) 透传 `startResearch`；`observeFixedInput` 按 `layout.activePanelId` 与真实 `sessions.list` 主视图非 blank 行分诊 `session.new` / `session.fork` / `session.rename` / `session.archive`（Hub 态显式发 `actionNotices` 阻断后台归档，非适用态不消费按键）；`promoteSession` 对 `agentPreset !== 'lead'` 改为在源 `cwd` 重开预填上下文的 `lead` 会话；
   - [startup.ts](../../../packages/deep-research-pack/src/client/startup.ts) 中 `buildStartResearchOptions` 恒定带 `{ agentPreset: 'lead' }`；[ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/ResearchHubPanel.tsx) 优先锁定 `retainedBy.mainView > 0`；[SidebarBrowserSections.tsx](../../../packages/deep-research-pack/src/client/SidebarBrowserSections.tsx)、[SidebarRowMenu.tsx](../../../packages/deep-research-pack/src/client/SidebarRowMenu.tsx)、[useSidebarSessionActions.ts](../../../packages/deep-research-pack/src/client/useSidebarSessionActions.ts) 与 [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx) 补齐 `role="tree"`/`group`/输入 `aria-label`、`persistedTitle` 与 `title` 分离，以及单工作区搜已归档自动展开与搜索开关保底。

2. **终稿精读台、简报双渲染器与引用转换共享收口**：
   - [deck-html.ts](../../../packages/deep-research-pack/src/lib/run/deck-html.ts) 导出共享 `alignComparisonTable` 与 `slideNumber` 并全量本地化标签、补齐 `@media print` 末页 rule，[BriefView.tsx](../../../packages/deep-research-pack/src/client/research-final/BriefView.tsx) 直接消费同款对齐函数与字典键；
   - [citation-linkify.ts](../../../packages/deep-research-pack/src/lib/run/citation-linkify.ts) 用 `isEscapedAt` 仅围绕真实 Markdown 外链区间切块；
   - 新增 [brief-status.ts](../../../packages/deep-research-pack/src/client/research-final/brief-status.ts) 承接完备 `briefNoticeKeyOf`、`shouldShowStudioToc`、`resolveLoadedView`、`fetchWatchVersion` 与 `buildFinalBars`，确保 [ResearchFinalTab.tsx](../../../packages/deep-research-pack/src/client/ResearchFinalTab.tsx) 保持在单文件行数预算内并支持失效告警、退出 stale brief 与切回重检；[ClaimsAuditView.tsx](../../../packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx) 改按 `docKey` 重置筛选；[FinalToolbar.tsx](../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx) 与 [ResearchFinalTab.module.css](../../../packages/deep-research-pack/src/client/ResearchFinalTab.module.css) 收敛窄右栏单行导出图标态。

3. **目录归类、研究状态、默认斜杠菜单、标题派生与方法库实例键**：
   - 分别修正 [runs-catalog.ts](../../../packages/deep-research-pack/src/lib/workspace/runs-catalog.ts)、[TrackRail.tsx](../../../packages/deep-research-pack/src/client/research-status/TrackRail.tsx)、[ProtocolCard.tsx](../../../packages/deep-research-pack/src/client/research-status/ProtocolCard.tsx)、[defaults/index.ts](../../../packages/deep-research-pack/src/defaults/index.ts) + [research-commands.ts](../../../packages/deep-research-pack/src/client/research-commands.ts)、[session-title-fallback.ts](../../../packages/deep-research-pack/src/session-title-fallback.ts)，以及 [model.ts](../../../packages/deep-research-pack/src/client/method-library/model.ts) + [useLibraryData.ts](../../../packages/deep-research-pack/src/client/method-library/useLibraryData.ts) + [MethodLibraryView.tsx](../../../packages/deep-research-pack/src/client/MethodLibraryView.tsx)（保持内置区严格遵守 `BUG-069` canonical 守卫，我的库用 `mineEntryKeys` 区分同名条目）。

4. **双端冒烟门禁契约对齐**：
   - 更新 [product-boot.entry.mjs](../../../checks/smoke/product-boot.entry.mjs) 与 [cockpit-locale.entry.mjs](../../../checks/smoke/cockpit-locale.entry.mjs) 使首屏新契约与右栏 `dockkit addTab` + `[data-research-face]` 选择器精确闭环。

## Alternatives considered

- 修改 `vendor/dsh` `ui-workspace` 或 `ui-commands` 源码来补面板检查或自定义命令描述译文：违反 `vendor/dsh` 只读铁律，改在 `research-sidebar-wiring.ts` 与 `research-commands.ts` 经合规 `effect` 边界收口。
- 为 `ResearchFinalTab.tsx` 申请提升 `client-file-size` 例外线数：拆出无状态辅助模块 `brief-status.ts` 更干净且符合现有债务零新增约束。

## Verification

- 构建与静态：`pnpm --filter dsh-deep-research-pack build`、`pnpm typecheck`、`pnpm lint`、`pnpm verify`、`pnpm docs:check` 全绿。
- 回归套件：`pnpm test`（覆盖所有新增红→绿用例及 `tests/checks/*` 台账/CJK/语义守卫/单文件预算）全绿。
- 真浏览器冒烟：`product-boot.entry.mjs` 与 `cockpit-locale.entry.mjs` 全绿（`client-load.entry.mjs` 在当前宿主并发桌面高负载条件下触发健康保护退出）。

## Related

- 归档总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../_backlog/_archived/settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 现行契约：[client-ui](../../../docs/contracts/client-ui.md)
- 守卫台账：[ledger.json](../../../tests/fixtures/guard-ledger/ledger.json)

## Consequences

- 后续为 `sidebar` / `commands` 增加插件快捷键与斜杠菜单定制时，均须复用 `observeFixedInput` 的激活面板 + 非空会话守卫以及 `scoped.effect` 可撤销装饰模式；
- `BriefView` 与 `deck-html` 的比较表格对齐统一从 `alignComparisonTable` 演化，避免双份逻辑重新漂移。
