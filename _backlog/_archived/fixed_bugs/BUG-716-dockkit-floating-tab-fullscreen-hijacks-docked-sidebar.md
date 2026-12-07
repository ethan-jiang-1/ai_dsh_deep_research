---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-716：DSH 0.2.2 DockKit 浮动窗内右栏页签误把 `tab.sidebar.fullscreen` 当自身全屏态，点击全屏按钮直接劫持并全屏化底层停靠侧栏

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 核对 `vendor/dsh` `SidebarRightTabInfo.panel.isFloating` 真签，收口 `isFloatingTabInfo` / `isDockedFullscreenTabInfo` 至四个右栏页签与 `FinalToolbar`。

## 症状

DSH 0.2.2 支持通过 DockKit 将右栏页签拖出为独立浮动窗（`tab.pane.floating === true`）。在浮动窗内打开「终稿」时：
1. 工具栏依然渲染「进入/退出全屏」和「分屏看状态」按钮；
2. 点击浮动窗内的全屏切换按钮（`final-fullscreen-toggle`），不仅无法全屏浮动窗，反而把**背后的底层停靠右栏**直接强行展开/切换成全屏 Studio（覆满整个窗口并盖住用户视野）；
3. 当底层停靠侧栏处于全屏而浮动窗在上层时，`ResearchFinalTab` / `ResearchStatusTab` / `ResearchGraphTab` / `ResearchEvidenceTab` 会把 `tab.sidebar.fullscreen` 误判为自身正在全屏，在浮动窗内错显示「← 返回对话分屏」并在插入草稿后误触发 `toggleFullscreen()` 关闭底层侧栏全屏。

## 分诊与授权

- 严重级：P1 — DSH 0.2.2 DockKit 浮动窗新增核心边界失效，控件跨宿主错位劫持底层侧栏
- 表面 / 边界：`packages/deep-research-pack/src/client/{rightbar-nav.ts,ResearchFinalTab.tsx,research-final/FinalToolbar.tsx,ResearchStatusTab.tsx,ResearchGraphTab.tsx,ResearchEvidenceTab.tsx}` / ② 客户端单测 + ④ 真实 Chromium DockKit 浮动窗
- DSH 不变量：对齐 `vendor/dsh/packages/client/ui-sidebar-right/src/client/service.ts:750` 浮动窗不可切换全屏契约，且 `toggleRightFullscreen` 用 `commandTarget(null)` 仅作用于停靠侧栏
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — Tour 2C `C3_DOCKKIT_FLOAT_FINAL` & `C3_AFTER_CLICKING_FULLSCREEN_IN_FLOAT` 实测复现
边界：② 客户端单测 + ④ 真实 Chromium

1. 将「终稿」页签浮动为 DockKit 浮窗（`floated: true`, `dockedFullscreenBefore: false`）；
2. 在浮动窗内发现仍渲染了 `final-fullscreen-toggle`；
3. 点击该按钮，实测结果：`dockedFullscreenAfter: true, backToChatCount: 1`——底层停靠栏被误切换进全屏 Studio。

## 根因（已证）

- DSH 0.2.2 在 `useTabInfo()` 提供 `tab.pane?.floating` 布尔标记，而 4 个右栏页签体（`ResearchFinalTab.tsx:56`、`ResearchStatusTab.tsx:46`、`ResearchGraphTab.tsx:63`、`ResearchEvidenceTab.tsx:159`）均直接读 `tab.sidebar?.fullscreen === true`，未先排除 `tab.pane?.floating === true`；
- `ResearchFinalTab` 与 `FinalToolbar` 未接收 `isFloating`，浮动窗下依然暴露全屏与分屏控制钮并通过 `toggleRightFullscreen`（传 `null` 调 `commandTarget(null)`，落在 `activeDockPaneId` 上）误操作停靠栏。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `rightbar-nav.ts` 收口单一真值谓词 `isFloatingTabInfo(tabInfo)` 与 `isDockedFullscreenTabInfo(tabInfo)`，4 个右栏页签统一复用它判断是否处于停靠全屏；浮动窗内诚实收起不适用浮窗的「全屏/返回分屏/分屏看状态」控件，且草稿预填不误触 `toggleFullscreen`。

## 修法

1. `packages/deep-research-pack/src/client/rightbar-nav.ts`：导出 `isFloatingTabInfo` 与 `isDockedFullscreenTabInfo` 纯函数；
2. `ResearchFinalTab.tsx`：以 `isFloating = isFloatingTabInfo(tab)` 与 `isFullscreen = isDockedFullscreenTabInfo(tab)` 替代裸读 `tab.sidebar?.fullscreen`，浮动态下传入 `isFloating={isFloating}` 到 `FinalToolbar`，且不透传 `onToggleFullscreen` / `useDraftPrefill.toggleFullscreen`；
3. `FinalToolbar.tsx`：新增 `isFloating?: boolean`，`isFloating` 为 `true` 时隐藏 `finalSplitReview`、`final-back-to-chat` 与 `final-fullscreen-toggle`；
4. `ResearchStatusTab.tsx`、`ResearchGraphTab.tsx`、`ResearchEvidenceTab.tsx`：统一使用 `isDockedFullscreenTabInfo` 计算 `isFullscreen`；
5. `tests/cockpit/client/research-final/final-studio-sub.spec.mjs`：增补 `BUG-716` 先红后绿单测覆盖 4 个页签的浮动态，并在真实 Chromium 浮窗复测通过。

## 修复判据

1. 新增 `BUG-716` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中 DockKit 浮动终稿窗不再渲染 `final-fullscreen-toggle`、`final-back-to-chat` 或 `finalSplitReview`，且底层停靠栏全屏态保持不变；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/rightbar-nav.ts` 导出读取 `panel?.isFloating` 的 `isFloatingTabInfo` 与 `isDockedFullscreenTabInfo`；`ResearchFinalTab.tsx`、`FinalToolbar.tsx`、`ResearchStatusTab.tsx`、`ResearchGraphTab.tsx` 与 `ResearchEvidenceTab.tsx` 统一排除浮动态全屏并收起浮窗禁用钮；`tests/cockpit/client/research-final/final-studio-sub.spec.mjs` 增补先红后绿永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/rightbar-nav.ts",
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx",
    "packages/deep-research-pack/src/client/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/ResearchGraphTab.tsx",
    "packages/deep-research-pack/src/client/ResearchEvidenceTab.tsx",
    "tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-716\" tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-716：浮动窗不得进入 studio 布局 ('studio' !== 'sidebar')"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/final-studio-sub.spec.mjs"
  }
}
```
