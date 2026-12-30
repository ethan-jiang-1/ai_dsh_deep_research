# Agent Note: Sousa 品牌更名与侧栏/全局工作台导航腾挪（方案 A）

Status: implemented

## Problem

1. **品牌重名冲突**：原展示品牌 `Orca` 与多款既有知名软件重名，用户拍板统一更名为 **`Sousa`**（中华白海豚属，中 `Sousa 深度研究` / 英 `Sousa Deep Research`）。
2. **导航层级与空间浪费**：在 V7 界面中，「研究档案」被藏在全局「方法与档案」的第一个二级 Tab 里（点击多一跳，且 3 列大卡片与左栏「进行中 / 研究报告」高度重复）；与此同时，左栏顶部「新研究」下方的黄金一级导航区仅挂单一「方法与档案」入口，迫使主区顶部常驻大 Header + 3-Tab `SegmentedTabs` 栏，压低了双栏方法库与开题默认的直达效率。

## Decision

按用户拍板的 **`Sousa` + 方案 A**，在严守 `vendor/dsh/` 只读、三层客户端单向依赖、`client-vocab` 锁定词表、day-one 双语与零审批 UX 红线前提下完成全量腾挪（设计推敲与原型见归档研究题 `_backlog/_archived/research/sidebar-hub-navigation-reorg/` 与归档卡 [2026-12-30-sousa-rebrand-and-sidebar-hub-reorg](../../../_backlog/_archived/settled_issues/2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md)）：

1. **纯核与单源收敛**：
   - [runs-catalog.ts](../../../packages/deep-research-pack/src/lib/workspace/runs-catalog.ts) 新增纯函数 `partitionSidebarArchives`，按 4 条补位铁律（`location !== 'active'`、`unreadable`/`reviewed_fail`/`reviewed_conflict` 异常强露头、无归属孤儿、或归属会话不在上方「进行中 / 研究报告」可见集）确定性折算 `delta` 与 `all`，并按紧急度排序及支持搜索全量过滤；
   - [cross-panel-state.ts](../../../packages/deep-research-pack/src/client/contract/cross-panel-state.ts) 抽提 `pickWorkspaceAnchorSession` 统一 `apply.ts`、`useSidebarArchives.ts` 与 `ResearchHubPanel.tsx` 三处锚点会话挑选（一致排除已归档、队员子会话、`side` 与内部 `method-coach`/`method-editor`）；
   - [defaults-contract.ts](../../../packages/deep-research-pack/src/client/contract/defaults-contract.ts) 扩展 `DefaultsModalScope = 'kickoff-capsule' | 'workspace-global'`、`SidebarDefaultsIndicator` 与 `isDefaultsSnapshotInvalid`（与 `DefaultsButton` 同源）；
   - [rightbar-nav.ts](../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts) 与 [hub-types.ts](../../../packages/deep-research-pack/src/client/contract/hub-types.ts) 退役 `HubTab`、`requestedHubTab`、`openHubTab` 与 `openMethodLibrary`。
2. **绿框 · 左栏底部「研究档案」抽屉**：
   - 新增 [useSidebarArchives.ts](../../../packages/deep-research-pack/src/client/sidebar/useSidebarArchives.ts)（多工作区锚点并发扫盘上限 3、低频研究态势指纹 150ms 防抖、切工作区即刻清旧目录、`AbortController` 取消清理与无会话工作区 `unscannedWorkspaces` 诚实提示）与 [SidebarArchiveSection.tsx](../../../packages/deep-research-pack/src/client/sidebar/internal/SidebarArchiveSection.tsx)（紧凑单行目录项、`补位 / 全部` 切换、DSH 原生 `HoverCard` + `HoverCardGroup` 在行菜单展开或窄屏 `<768px` 自动禁用、行菜单与点击直达终稿/会话/孤儿预填续跑/复制路径）；
   - 接入 [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/sidebar/internal/ResearchSidebarBrowser.tsx)（空工作区隐藏、干净工作区默认折叠并在展开时自动切「全部」、搜索自动全量展开、移除「研究报告」旁 `全部档案 ›`），并暴露 `focusArchives()` 承接首屏 `StartCard` 磁盘档案链接。
3. **红框 · 左栏一级直达 + 全幅方法库 + 统一开题默认弹窗**：
   - [ResearchSidebarShell.tsx](../../../packages/deep-research-pack/src/client/sidebar/internal/ResearchSidebarShell.tsx) 在「新研究」下方平铺「方法库」+「开题默认」（带简洁计数/异常尾标，纯自动静默，兼容窄栏 Rail 与 Windows 标题栏）；[apply.ts](../../../packages/deep-research-pack/src/client/apply.ts) 订阅 `defaultsStore`、`defaultsModal`、`sessions.list`、`selectedWorkspacePath`、`sidebarRight.mounted` 与 `workspaces.list` 保持尾标实时同步；
   - [ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/research-hub/internal/ResearchHubPanel.tsx) 瘦身为紧凑单行顶栏 + 全幅双栏方法库面板（保留右上角只读「8 种内置分析视角」弹窗与离场守卫），移除主区 3-Tab `SegmentedTabs` 并删除 `RunsView.tsx`；
   - [DefaultsModal.tsx](../../../packages/deep-research-pack/src/client/defaults/internal/DefaultsModal.tsx) 成为全产品唯一开题默认编辑面：`kickoff-capsule` 保持协议锁定自动退场，`workspace-global` 在协议已锁态显性提示「仅作用于本工作区后续新研究」、零会话态诚实给出「新研究」引导。
4. **Sousa 品牌全量更名**：
   - [BrandMark.tsx](../../../packages/deep-research-pack/src/client/contract/BrandMark.tsx) 重命名为 `SousaMark`、`SousaName`、`SousaHeroBrand`；同步 `packages/deep-research-pack/icon.svg`、`locale/{zh,en}.json`、`src/client/locales/{zh,en}*.ts`、`cordis.patch.yml`、`README.md`、`docs/assets/hero-{light,dark}.svg`、`docs/contracts/client-ui.md`、`docs/guides/dsh-showcase.md`、`tools/channel/demo-showcase.ts`、`tools/release/product-manual.md` 与 `_dist/` 安装包/手册。

## Alternatives considered

- **方案 B（左栏三平铺：方法库 + 开题默认 + 研究档案弹屉）**：相比方案 A 的左栏底部原生抽屉，多占一行顶部黄金入口且研究档案仍需二次点击打开浮层，未采用。
- **方案 C（保留全局 Hub 二级 Tab 仅做视觉减薄）**：未解决用户「绿框别藏在 Tab 里、红框重新利用」的根本导航层级痛点，未采用。
- **保留 `RunsView.tsx` 影子兼容层**：违背单事实源与零影子层原则，直接删除并全量重路由 12 处旧入口。

## Verification

- **双轴隔离审查（Spec 轴 + Standards 轴 Fresh-Context 只读子代理）**：捕获并全部修复 14 项实证发现（Spec 6 项含 `gates-cases.ts` `client-vocab-banned-zh` 负控模板失配、`tools/`/`README.md` 残留文案、`SidebarArchiveSection` 无终稿停放项点击兜底复制路径；Standards 8 项含重复离场确认弹窗、`syncDefaultsSummary` 缺失 `mounted`/`workspaces.list` 订阅、三处锚点选择器与异常判定单源化、多工作区 `data-row-key` 防碰撞、对称守卫与 `BUG-446/461/516/575/UI-08/UI-31` 回归补齐）。
- **L0 静态 / 类型 / 测试 / 门禁**：`pnpm typecheck`、`pnpm build`、`pnpm docs:gen && pnpm docs:check`、`pnpm lint`、`pnpm lint:type-aware`、`pnpm dup`（0 clones）、`pnpm test`（全量 keyless 单测 100% PASS）、`pnpm verify`（全量门禁含 `client-vocab`、`client-tokens`、`md-links`、`dist-tarball` 100% PASS）、`pnpm release:check` 全绿；`node checks/smoke/gates.e2e.ts --gate=client-vocab` 负控与对照全绿。
- **L1/L2 真 Chromium 浏览器冒烟**：`client-load.entry.ts --seed tests/fixtures/client-load-home` ALL PASS（Sousa 品牌、390/350 窄屏、Electron 拖拽 5 点透射几何、方法库 1280/1024/480 三视口几何、红框开题默认真写盘 + unset、WebSocket 1012 断连恢复、零 pageerror/console.error/非预期 4xx-5xx）、`cockpit-locale.entry.ts` 9/9 PASS、`product-boot.entry.ts` GREEN。
- **实机运行态**：`run-driver.ts up --force-probe` 重启通道并截屏目视确认 Sousa 品牌、红框双入口与绿框底部研究档案抽屉全部生效。

## Consequences

- **所得**：导航心智收拢为「顶部高频工具（新研究 / 方法库 / 开题默认）+ 中部活队列（进行中 / 研究报告 / 其他对话 / 已归档）+ 底部补位研究档案抽屉」；主区方法库释放全部垂直高度，不再被冗余 Header 与 3-Tab 切割；品牌名彻底告别 `Orca` 冲突并完成中英文全量同步。
- **代价与维护面**：新增 `useSidebarArchives.ts`、`SidebarArchiveSection.tsx` 与 `partitionSidebarArchives` 三个常驻单元；左栏档案扫盘引入 150ms 防抖与并发上限 3，后续新增工作区或调整会话投影字段时需通过 `pickWorkspaceAnchorSession` 与 `partitionSidebarArchives` 单源演进。

## Related

- 现行合同：[client-ui.md](../../../docs/contracts/client-ui.md) · [dsh-showcase.md](../../../docs/guides/dsh-showcase.md)
- 部分取代与承接：[v7-final-ux-architecture-closure](./2026-12-15-v7-final-ux-architecture-closure.md) · [manager-research-sidebar-ux](./2026-12-04-manager-research-sidebar-ux.md) · [cockpit-ui-ux-remediation](../bug-fix/2026-12-30-cockpit-ui-ux-remediation.md)
- 归档卡与研究题：[Sousa 品牌更名与侧栏/全局工作台导航腾挪（方案 A）](../../../_backlog/_archived/settled_issues/2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md) · `_backlog/_archived/research/sidebar-hub-navigation-reorg/`
