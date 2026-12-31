# Agent Note: 空白首屏彻底减法与左栏收起态 HITL 全局感知（方案 3A）

Status: implemented

## Problem

2026-12-30 专用研究侧栏（`ResearchSidebarBrowser` + `SidebarArchiveSection`）成型后，常驻左栏已完整承接「进行中（HITL 置顶琥珀卡）/ 研究报告（单行直达简报）/ 研究档案（孤儿与归档自动展开）」。此时空白首屏输入框正上方（`conversation.input.dock`）仍堆叠两层历史遗留入口：

1. **V6.0 S2 首屏收件台 `ResearchInboxCard`**（「你不在的这几天」）：本地已读标记 `localStorage('drp.inbox.seen.v1')` 只在点击收件台自身卡片时写入，从左栏点开报告永不消未读，老报告长期冒充“新报告”；且每次挂载对全部 `fresh` 报告发 N 倍读盘 RPC 拉 `brief*.json`，渲染层却只展示 `fresh[0]`。
2. **`StartCard` 底部的 `recentStrip` 与 `diskRunCount` 兜底条**：与左栏「研究报告 / 进行中」三倍重复、对已完成报告挂着「继续最近研究」错位标签、夹在 4 张起题模板卡与主输入框之间割裂起题动线；且 `recentRuns > 0 ? ... : diskRunCount > 0 ? ...` 三元分支意味着若仅删 `recentStrip`，回访用户会立刻冒出「本工作区已有 N 份研究档案」。

同时，红蓝对抗暴露出一个真实边界：视口 `< 1024px` 自动收起、`< 768px` 抽屉态或 macOS Desktop 收起左栏时，左栏收起轨只剩搜索图标、`shell.leading` 重开钮无状态点，而顶栏胶囊只观测当前会话，导致后台卡在 `hitl_pending` 等拍板的研究全站致盲。

## Decision

经红蓝对抗并获用户确认，确立 **「左栏管已有，主列管新建」** 单一职责，落地 **方案 3A + 起题卡顺手瘦身**：

1. **完整退役 `ResearchInboxCard`（取代 V6.0 S2）**：删除 `ResearchInboxCard.tsx`、`ResearchInboxCard.module.css`、`inbox-model.ts`、`v60-inbox-contracts.spec.ts` 与 `apply.ts` 的 `deep-research-inbox` 槽位注册（`conversation.input.dock` 收敛为单槽位 `deep-research-start`），清除 `drp.inbox.seen.v1` 与冗余 `brief*.json` 读盘 RPC。
2. **彻底瘦身 `StartCard` 与 4 张起题卡**：移除 `recentStrip`、`diskRunCount`、`listDir('.')` 探测 RPC、`excludeInboxShown`、`selectRecentRuns`、死字段 `workspaceTitle`/`entries` 与重复 `finalAvailability` 探测（`StartCard.tsx` `553 → 349` 行，复用共享 `normalizeWorkspacePath`），移除无消费的 `countWorkspaceRuns`；去掉 4 张起题卡右上角与标题字面重复的 `<Tag>` 并将 `intentPreview` 压为单行省略，保留 `deep-research-start-template-*`、`start-card-outcome-*`、副标题与无工作区引导条；修复 `StartCard.module.css` 560px 媒体查询级联顺序并补齐 `@media (hover: hover)` 守卫，将 `CSS_LEGACY_RATCHET` 中该文件条目归零移除。
3. **补齐左栏收起态与隐藏态全局 HITL 感知（零改 `vendor/dsh/`，不抢 `sidebar.toggle.badge`）**：
   - Layer 0 `src/client/contract/cross-panel-state.ts` 新增纯函数 `summarizePendingHitl(sessions, archivedIds)`，与 `partitionSidebarSessions`「进行中」完全同源（排除已归档、空白草稿、`subagent` / `side` 与内部 `method-editor` / `method-coach-*` 会话，防御空 `slug` 与非有限 `updatedAt`，保留重溯后自有 HITL 会话）；
   - `apply.ts` 派生 `hitlSummary` `HostObservable`（随 `sessions.list` 与 `workspaces.list` 同步，`dispose` 时归零并清空监听）经 `registerResearchSidebar` 注入 `ResearchSidebarShell` 与 `ResearchHeaderLeading`；
   - 左栏收起（`!wide`）的 `data-sidebar-toggle` 按钮与 `shell.leading` 的 `data-sidebar-opener` 按钮右下角（`bottom: 2px; inset-inline-end: 2px`，与右上角上游 `DesktopUpdateBadge` 物理分离）渲染 7px 琥珀 `StateDot` 与中英双语悬停/无障碍提示；左栏展开或待确认归零时不渲染。
4. **双语文案与合同同步**：`zh-cockpit.ts` / `en-cockpit.ts` 新增 `sidebarToggleOpenHitlOne` / `sidebarToggleOpenHitlCountOne` / `sidebarToggleOpenHitlCountOther`，对称清理废弃的 `inbox*` / `startRecent*` / `startWorkspaceRuns*` / 死 `startBadge*` 键；同步 `docs/contracts/client-ui.md`、`docs/guides/dsh-showcase.md`、`docs/reference/cockpit-registry.generated.md` 及历史 Note 取代关系。

## Alternatives considered

- **裸方案 1（纯删收件台与最近研究，不补收起态感知）**：在 `< 1024px` 自动收起、`< 768px` 抽屉态或 macOS 收起侧栏时对后台 `hitl_pending` 研究全站致盲；否决。
- **方案 2（删最近研究，空白首屏保留 1 行 HITL 提示条）**：左栏展开时与左栏顶部琥珀 `.hitlCard` 重复且打断主动「新研究」意图，左栏收起且用户停留在报告页/方法库时又无法提示；否决。
- **保留 `ResearchInboxCard` 并加「全部已看」按钮 / 双向同步已读**：治标不治本——左栏就在旁边 100px，主列顶部仍然占据首屏黄金空间复读左栏「研究报告」；否决。
- **劫持上游 `sidebar.toggle.badge` 槽渲染 HITL 点**：该槽为 `kind: 'single'` 且已被上游 `ui-settings-general` 的 `DesktopUpdateBadge` 占用；否决，改在自持壳按钮右下角独立落位。
- **何时重新引入**：仅当未来出现「完全无常驻左栏」的产品形态（例如独立全屏单页模式）且缺乏全局待办通知中心时，才需重新评估主列跨会话收件台。

## Verification

- **双轴隔离审查（Fresh-Context Spec + Standards）**：发现 `0 Blocker / 3+3 Major / 3+2 Minor` 并全量修复闭环——`summarizePendingHitl` 补齐内部 `method-editor`/`method-coach-*`、`blank`、`row.archived` 排除与左栏「进行中」完全同源、防御空 `slug` 与 `NaN` 时间戳；`apply.ts` 补齐 `dispose` 复位与监听清空，在 `browser-plugin.spec.ts` 新增真实 `applyClient` 全链路响应式 + 归档 + `dispose` 回归测试；修复 `StartCard.module.css` 560px 媒体查询级联顺序、清零 `StartCardInjected.workspaceTitle` / `StartCardFacts.entries` / 重复 `normalizePath` 与过时注释/Note 引用，并补齐 Windows 标题栏、150ms 收折过渡与单数无标题分支单测。
- **L0 静态 / 测试 / 门禁**：`pnpm docs:gen && pnpm docs:check`、`pnpm build`、`node tools/release/export-dist.ts`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones）、`pnpm verify`（39/39 全绿）、`pnpm release:check`、`pnpm test`（381/381 文件全绿）与 `pnpm test:vendor`（14/14 文件 41/41 用例全绿）全绿。
- **L1/L2 真挂载与真浏览器冒烟**：`client-load.entry.ts --seed tests/fixtures/client-load-home` ALL PASS（含 390×844 / 350×844 活 DOM 断言 `research-inbox`、`deep-research-start-recent`、`deep-research-start-workspace-runs` 全零残留）、`cockpit-locale.entry.ts` 9/9 PASS、`preset.e2e.ts` ALL PASS、`release.entry.ts --install-only` ALL PASS、`snapshot-replay.entry.ts --read-only --layers a,b` 5/5 角色 ALL PASS、`run-driver.ts up --force-probe` 热载 `client.js` 后 GREEN。
- **显式未覆盖**：`client-load-home` 种子夹具当前不含 `hitl_pending` 会话，因此 `.hitlDot` 的像素级几何渲染由 JSDOM 行为测试 + 上游 `AppFrame`/`DesktopUpdateIndicator.module.css` 源码坐标核对（`bottom: 2px; inset-inline-end: 2px`）覆盖，未在 Chromium 真浏览器截图中断言 `.hitlDot`。

## Consequences

- **所得**：空白首屏垂直高度显著收紧、主输入框回归视线中心、4 张起题卡紧贴输入框且去除冗余描边标签；彻底消除三倍报告列表重复、`drp.inbox.seen.v1` 假未读、N 倍 `brief*.json` 读盘与冷启动 `listDir('.')` RPC；左栏收起/隐藏态在任意页面都能稳定感知后台 `hitl_pending` 待拍板研究。
- **代价与约束**：`sidebarWiring.focusArchives` / `useFocusArchivesRequests` 保留作侧栏档案聚焦能力钩子（当前由单测守卫，无生产调用方）；若后续需精简可另行退场。

## Related

- 现行合同：[client-ui.md](../../../docs/contracts/client-ui.md) · [dsh-showcase.md](../../../docs/guides/dsh-showcase.md)
- 部分取代：[2026-12-09-v60-calm-return-experience.md](./2026-12-09-v60-calm-return-experience.md)（仅取代 S2 首屏收件台；S1 / S3 / S4 原样保留）· [2026-12-30-cockpit-ui-ux-remediation.md](../bug-fix/2026-12-30-cockpit-ui-ux-remediation.md)（取代决策 #5 收件台去重）· [2026-12-31-non-dsh-ux-polish-wave1.md](./2026-12-31-non-dsh-ux-polish-wave1.md)（取代 Wave 2 收件台「全部已看」候选）
- 归档卡：[2026-12-31-blank-start-screen-subtraction-and-collapsed-hitl](../../../_backlog/_archived/settled_issues/2026-12-31-blank-start-screen-subtraction-and-collapsed-hitl.md)
