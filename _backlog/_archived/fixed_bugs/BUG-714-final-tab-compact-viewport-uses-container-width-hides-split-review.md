---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-714：`ResearchFinalTab` 以容器宽 `rootWidth < 768` 冒充视口移动端判定，导致 1440×900 桌面分屏工具栏漏显「分屏看状态」

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 新增 `useViewportWidth()` 并接管 `ResearchFinalTab` `isCompactViewport` 判定，1440×900 桌面分屏工具栏正常渲染「分屏看状态」。

## 症状

在 `1440×900` 或 `1280×720` 常规桌面分屏对话模式下打开已交付报告的「终稿」右栏页签时，`ResearchFinalTab` 工具栏上的「分屏看状态（`finalSplitReview`）」按钮完全消失，用户必须先点全屏才能看到原本为右栏分屏对照设计的按钮。

## 分诊与授权

- 严重级：P1 — 桌面端常规分屏精读场景核心多窗格对比入口静默消失，直接破坏 V5.5 分屏工作流
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx`、`useContainerWidth.ts` / ② 客户端单测 + ④ 真实 Chromium（`1440×900` 分屏 & `390×844` 移动端）
- DSH 不变量：`SidebarRight` 以真实视口宽度 `viewportWidth < 768` 作为 `autoFullscreen`（移动端）唯一判据，容器分屏窄栏（~647px）不是移动端
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — Tour 2B `C3_SPLIT_CHAT_1440_TOOLBAR` 在真实 Chromium `1440×900` 实测
边界：② 客户端单测 + ④ 真实 Chromium

1. 在 `1440×900` 视口打开非全屏分屏态右栏 `ResearchFinalTab`；
2. 右栏实测容器宽 `finalRootWidth = 647 < 768`，`isCompactViewport` 被误判为 `true`，实测 `hasSplitReviewBtn: false`。

## 根因（已证）

- `BUG-710` 修复时在 `packages/deep-research-pack/src/client/ResearchFinalTab.tsx:88` 写成：
  `const isCompactViewport = rootWidth !== null ? rootWidth < 768 : (typeof window !== 'undefined' && window.innerWidth < 768)`
- 在 `1440×900` 桌面端右栏非全屏（push 模式）时，右栏容器宽仅 ~647px（`< 768`），`rootWidth < 768` 把桌面分屏面板误当成 `< 768px` 移动端自动全屏视口，误触发 `FinalToolbar` 的 `!isCompactViewport` 隐藏分支。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 容器宽度只应用于布局排版判断（如 `studioActive = isFullscreen && rootWidth >= 960`）；移动端自动全屏行为（`SidebarRight` `viewportWidth < 768`）必须统一以响应式 `window.innerWidth` 为准。在 `useContainerWidth.ts` 新增响应式 `useViewportWidth()` 并让 `ResearchFinalTab.tsx` 消费它计算 `isCompactViewport`。

## 修法

1. `packages/deep-research-pack/src/client/useContainerWidth.ts`：新增并导出 `useViewportWidth(): number | null`（初始化读取 `window.innerWidth` 并监听 `window` `'resize'` 事件，SSR 下返回 `null`）；
2. `packages/deep-research-pack/src/client/ResearchFinalTab.tsx`：将 `isCompactViewport` 改为 `const viewportWidth = useViewportWidth(); const isCompactViewport = viewportWidth !== null && viewportWidth < 768`，保留 `studioActive` 基于 `rootWidth >= 960` 的容器判据；
3. `tests/cockpit/client/research-final/final-studio-sub.spec.mjs`：新增先红后绿单测，验证 `innerWidth = 1440` + 容器宽 `647` 时渲染「分屏看状态」按钮，而 `resize` 至 `innerWidth = 390` 时自动隐藏；并在真实 Chromium `1440×900` 复测通过。

## 修复判据

1. 新增 `BUG-714` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium `1440×900` 非全屏右栏「终稿」工具栏可见并可点击「分屏看状态」，`390×844` 移动端保持隐藏；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/useContainerWidth.ts` 导出 `useViewportWidth()`；`ResearchFinalTab.tsx` 改用真实视口宽度判断 `isCompactViewport`（保留 `rootWidth >= 960` 控制 `studioActive`）；`tests/cockpit/client/research-final/final-studio-sub.spec.mjs` 增补先红后绿永久守卫；真实 Chromium `1440×900` 复测通过。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/useContainerWidth.ts",
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-714\" tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-714：1440px 桌面分屏右栏（容器宽 647px）必须渲染「分屏看状态」按钮"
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
