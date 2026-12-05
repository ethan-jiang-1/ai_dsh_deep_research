---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-656：`ResearchFinalTab` 切换全屏时卸载重建 `BriefView`，丢失 16:9 幻灯片模式与当前页码

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当用户在右栏「终稿」页签（`ResearchFinalTab`）打开「简报总览」并切换到 `16:9 演示` 幻灯片模式且翻至第 3 页（`上一页3 / 5下一页`）后，点击右上角全屏切换按钮（`[data-testid="final-fullscreen-toggle"]`）进入全屏以大屏演示（或在全屏模式下翻到第 2 页后退出全屏继续对照对话）：
- `BriefView` 组件被整体卸载并重新挂载；
- 用户的 `16:9 演示` 幻灯片模式与当前页码被直接清空，被强制踢回普通滚动模式的「简报总览」顶部，必须重新切换模式并手动逐页翻回刚才阅读的位置。

## 分诊与授权
- 严重级：P1 — 全屏本来就是 `16:9 演示` 模式最核心的使用场景，切全屏/退全屏直接销毁演示状态并把用户踢回滚动视图顶部，导致主演示交互连续性中断
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx`（464–481 行）、`packages/deep-research-pack/src/client/research-final/BriefView.tsx`（127–128 行） / 真实 Chromium 全屏切换边界
- DSH 不变量：无（布局容器切换不应破坏子视图的用户态阅读进度）
- 触及面：none — 客户端 JSX 分支 `key` 与状态提升作用域问题
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium 打开带 `brief` 的终稿，进入 `16:9 演示` 翻页后点击 `[data-testid="final-fullscreen-toggle"]` 进入全屏，以及在全屏下再次进入 `16:9 演示` 翻页后退出全屏。
边界：`client` / `ResearchFinalTab` + `BriefView` 真浏览器全屏边界 —
命令：`node --import tsx/esm runtime/smoke-workspace/exp-s2/final-wave.mjs`

实测输出：
```text
Before fullscreen: {"layout":"sidebar","slideModeActive":true,"slideNavText":"上一页3 / 5下一页","activeSlideHead":"03 · 口径对齐与对比矩阵Comparison Slide 3A90"}
After entering fullscreen: {"layout":"studio","slideModeActive":false,"slideNavText":null,"scrollSlidesCount":5,"modeBtnPressed":"_pill_1bqmh_1 _interactive_1bqmh_16"}
After re-entering 16:9 slide 2 and exiting fullscreen: {"layout":"sidebar","slideModeActive":false,"slideNavText":null}
```

## 根因（假设 → 已证）
已证：
1. `packages/deep-research-pack/src/client/ResearchFinalTab.tsx:464-481` 根据 `studioActive && view !== 'claims'` 在 `<div key="studio-shell">`（第 465 行）与 `<div key="sidebar-body">`（第 473 行）之间切换外层容器；由于两个分支使用**不同的 `key`**（且子节点层级不同），每次进入或退出全屏切换 `studioActive` 时，React 会销毁旧子树并重新挂载其中的 `proseContent`（`<BriefView>`）。
2. `packages/deep-research-pack/src/client/research-final/BriefView.tsx:127-128` 将 `slideMode`（`useState(false)`）与 `slideIndex`（`useState(0)`）保存在 `BriefView` 局部 state 中（同时也会丢失组件内其他局部阅读态），导致全屏切换触发 `BriefView` 重建时状态瞬间归零（且用户从窄边栏切到全屏或从全屏切回窄边栏都会重演）。

## 牵出的失败类
- 同机制第 1 次｜处置：将 `BriefView` 的 `slideMode` / `slideIndex` 提升至 `ResearchFinalTab`（或按 `docKey` 持久化到面板 state），并核对非 `key` 切换下其它终稿视图（`audit` / `draft` 滚动位置、展开状态）在全屏切换时是否同样被 `studio-shell` ↔ `sidebar-body` 卸载重置。

## 修法

新增 `useBriefSlides(scopeKey)`：演示模式与页码提升到页签体，按「会话 + 目录 + 文件」作用域复位；`BriefView` 接受受控 props（不传则自持局部状态，既有调用点不变），受控时不再自我复位。

## 修复判据

- `16:9 演示` 翻到第 2 页后进入/退出全屏（studio ↔ sidebar 重挂）：仍停留在演示模式且页码不变。
- 负控：换文档（会话/目录/文件变化）时回到滚动模式第 1 页；非受控用法行为不变。
- 守卫 = BUG-656 例（真实 `ResearchFinalTab` + 简报 JSON + 两次重挂）。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/research-final/BriefView.tsx",
    "packages/deep-research-pack/src/client/research-final/panel-state.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-656\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "进入全屏后必须仍停留在 16:9 演示模式（不得被踢回滚动模式）'scroll' !== 'slides'"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-656\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
