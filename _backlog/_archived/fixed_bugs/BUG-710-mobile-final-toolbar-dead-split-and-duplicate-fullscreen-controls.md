---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-710：移动端（`<768px`）终稿工具栏误显死按钮「双栏对照」、重复全屏图标及误导性「返回对话分屏」文案

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `ResearchFinalTab` 与 `FinalToolbar` 新增 `isCompactViewport` 窄视口判别，隐藏死按钮「双栏对照」与重复全屏图标并切换诚实「← 返回对话」文案，单测与 375px Chromium 复测通过。

## 症状

在移动端窄视口（`<768px`，例如 `375x812`）下，DSH 0.2.2 右栏进入自动全屏覆层模式（`autoFullscreen = viewportWidth < 768`，点击退出即收起右栏回到对话）。但 `ResearchFinalTab` 与 `FinalToolbar` 未区分移动端自动全屏与桌面手动全屏，导致 375px 移动端工具栏同时出现三处 UX 缺陷：
1. 依然渲染「双栏对照（`finalSplitReview`）」按钮，而 `<768px` 下分屏在宿主几何上完全不可用，点击无预期双栏效果；
2. 按钮文案写成「← 返回对话分屏（`← Back to split chat`）」，但移动端根本没有对话分屏；
3. 在「← 返回对话分屏」按钮旁边又并排渲染了一个功能完全重复的「退出全屏」图标按钮（`final-fullscreen-toggle`），挤压宝贵的移动端工具栏空间。

## 分诊与授权

- 严重级：P1 — 移动端核心阅读工具栏存在失效控件、重复按钮与失实文案，挤占窄屏宽度
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx`、`research-final/FinalToolbar.tsx`、`locales/` / ② 客户端单测 + ④ 真实 Chromium（375px）
- DSH 不变量：honest controls（不在无法分屏的视口渲染分屏按钮；对齐 DSH 0.2.2 `SidebarRight` `<768px` 自动全屏语义）
- 授权：用户 2026-12-07 显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第三轮探索性测试修复批（BUG-703…713）

## 复现

复现状态：稳定 — `explore-part2.mjs` 在 `375x812` 视口实测 + `vendor/dsh` `SidebarRight.tsx:398` & `service.ts:752-755` 核对
边界：② 客户端单测 + ④ 真实 Chromium

1. 将视口设为 `375x812` 并打开任意已交付研究报告的终稿页签；
2. 检查 `[data-testid="final-toolbar"]` 按钮列表：同时出现「双栏对照」、「← 返回对话分屏」与「退出全屏」图标按钮。

## 根因（已证）

- `vendor/dsh/packages/client/ui-sidebar-right/src/client/shell/SidebarRight.tsx:398-399` 在 `viewportWidth < 768` 时自动置 `autoFullscreen = true` 且 `fullscreen = true`，`service.ts:752-755` 的 `toggleFullscreen` 在 `autoFullscreen` 下收起右栏返回对话；
- `ResearchFinalTab.tsx` 与 `FinalToolbar.tsx` 未向工具栏传递窄屏/移动端标志（`isCompactViewport`），无条件渲染 `finalSplitReview`、`final-fullscreen-toggle` 与固定文案 `finalBackToSplitChat`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `ResearchFinalTab` 计算窄屏标志（`rootWidth !== null ? rootWidth < 768 : (typeof window !== 'undefined' && window.innerWidth < 768)`）并传入 `FinalToolbar`：`isCompactViewport` 时隐藏无效的「双栏对照」与重复的「全屏图标切换」，并将 `final-back-to-chat` 文案切为诚实的双语「← 返回对话 / ← Back to chat」（`finalBackToChat`）。

## 修法

1. `locales/zh-cockpit.ts` & `locales/en-cockpit.ts`：新增双语键 `finalBackToChat`（「← 返回对话」 / 「← Back to chat」）；
2. `research-final/FinalToolbar.tsx`：新增可选 prop `readonly isCompactViewport?: boolean`：
   - `!isCompactViewport` 时渲染 `finalSplitReview`（双栏对照）；
   - `isFullscreen && onToggleFullscreen !== undefined` 时渲染 `final-back-to-chat`，文案在 `isCompactViewport` 下用 `t('finalBackToChat')`，桌面端用 `t('finalBackToSplitChat')`；
   - `onToggleFullscreen !== undefined && !(isCompactViewport && isFullscreen)` 时才渲染 `final-fullscreen-toggle`，消除移动端重复按钮；
3. `ResearchFinalTab.tsx`：基于容器/视口 `< 768` 传入 `isCompactViewport`；
4. 增补先红后绿单测与 375px Chromium 复测。

## 修复判据

1. 新增 `BUG-710` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium `375x812` 下终稿工具栏不再出现死按钮「双栏对照」和重复全屏图标，返回按钮诚实显示「← 返回对话」且点击可收起右栏回到对话；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`locales/zh-v55.ts`、`locales/en-v55.ts` 新增 `finalBackToChat`；`ResearchFinalTab.tsx` 计算 `isCompactViewport` 传入 `FinalToolbar.tsx` 收起移动端死按钮与重复图标并切换诚实返回文案；`tests/cockpit/client/research-final/final-studio-sub.spec.mjs` 增补先红后绿永久守卫；真实 375px Chromium 复测通过。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx",
    "packages/deep-research-pack/src/client/locales/zh-v55.ts",
    "packages/deep-research-pack/src/client/locales/en-v55.ts",
    "tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-710\" tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-710：移动端自动全屏已有返回对话按钮，不得并排重复渲染全屏切换图标 (false !== true)"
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
