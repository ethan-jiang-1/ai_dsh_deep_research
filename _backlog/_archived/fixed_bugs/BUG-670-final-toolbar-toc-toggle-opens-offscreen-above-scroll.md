---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-670：窄侧栏向下滚动后点击工具栏「目录」按钮在 `scrollTop=0` 视口外展开，用户完全看不到目录

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在常规右侧栏（非全屏三栏态）打开较长的「终稿」读者版或审计版并向下滚动阅读正文后，点击固定在顶部的工具栏按钮「切换章节目录（`final-toc-toggle`）」，页面上没有任何目录出现（实际是在滚动容器最顶端 `scrollTop = 0` 处默默展开了一个 `<details>`，把当前正在读的正文往下顶移而目录本身仍在视口上方不可见）。

## 分诊与授权
- 严重级：P1 — 阅读长报告时目录快捷键/按钮的唯一场景就是中途查看并跳转章节，点完无可见反应还会让阅读位置跳动。
- 表面 / 边界：client（`ResearchFinalTab.tsx` + `FinalToc.tsx`）/ 浏览器（滚动容器与工具栏交互）
- DSH 不变量：不适用
- 触及面：none — 目录展示锚点或滚动协同修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码结构必现（`ResearchFinalTab.tsx:418-421, 449-465, 481-487` + `FinalToc.tsx:123-147`）
边界：浏览器（常规侧栏 `ResearchFinalTab`）
1. 在常规右栏打开包含多节长报告的终稿（读者版或审计版）；
2. 将 `.body` 向下滚动数百像素至中下部；
3. 点击固定工具栏中的目录按钮 `[data-testid="final-toc-toggle"]`；
4. `tocOpen` 变为 `true`，但 `<FinalToc mode="collapsible">` 渲染在 `.body` 内部最顶部（`y = 0`），视口内看不到目录。

## 根因（假设 → 已证）
`FinalToolbar` 处于固定不滚动的 Flex 头部（`flex-shrink: 0`），而 `ResearchFinalTab.tsx:418-420` 将 `<FinalToc mode="collapsible">` 渲染在可滚动 `.body` 内部的 `MarkdownText` 之前。当 `onToggleToc` 将 `tocOpen` 置为 `true` 时，既没有把目录作为工具栏下方的固定折叠面板/浮层渲染，也没有滚动到顶部使其可见。

根因证据：`ResearchFinalTab.tsx:418-421, 449-465, 481-487` + `FinalToc.tsx:123-147`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（将非全屏可折叠目录放到 `.body` 之外、工具栏正下方作为有最大高度可滚抽屉/面板，或打开时滚入视口）

## 修法
在 `!studioActive` 且 `tocOpen` 为真时，将目录抽屉（带 `max-height` 与内部 `overflow-y: auto`）锚定在 `FinalToolbar` 正下方、`.body` 之上（或提供随工具栏展开的浮层），点击章节跳转到对应标题后自动滚入视口并可按需收起，不影响原本滚动阅读位置。

## 修复判据
1. 在 `.body` 滚动至 `scrollTop > 300` 后点击 `[data-testid="final-toc-toggle"]`，目录面板立即在当前视口顶部可见区域内展开（`getBoundingClientRect()` 在视口内），无需手工滚回顶部；
2. 点击目录任一项可正确将 `.body` 滚动到目标章节；
3. 负控：目录仍嵌在 `.body` 顶部时 `scrollTop=400` 展开后目录 `rect.bottom <= bodyRect.top`。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/ResearchFinalTab.module.css",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-670\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "可折叠 TOC 不得位于可滚动 .body 正文容器内部（true !== false）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-670\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
