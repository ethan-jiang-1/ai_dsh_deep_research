---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-673：窄视口（<768px）或全屏态下 HITL 触发 `revealStatusTab()` 把 `100vw` 右栏直接盖在问答卡之上，导致用户看不见也点不到问卡

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当用户把浏览器缩窄到 `< 768px`（DSH 右栏自动进入 `autoFullscreen` `100vw` 态）或用户正处于右栏全屏态（例如全屏精读终稿/查看图谱，或者曾全屏收起右栏）时，一旦 Lead 触发 HITL1/HITL2（`ask_user_question`），`useStatusFeed` 自动调用 `revealStatusTab()` 展开并聚焦「研究状态 · 待拍板」页签。该页签以 `100vw`、`z-index: 40` 直接覆盖在主对话区的 `QuestionComposer` 问卡正上方，而状态页只提示「请在下方对话卡片中点击选项」，却没有任何「返回对话 / 退出全屏」按钮，用户被遮挡的问卡困住。

## 分诊与授权
- 严重级：P1 — 在 `< 768px` 视口或全屏读稿态触发 HITL 时，必答问卡被全屏右栏完全遮挡，用户不知道问卡在底下且状态页没有一键返回问卡的操作。
- 表面 / 边界：client（`useStatusFeed.ts` + `rightbar-nav.ts` + `ResearchStatusTab.tsx` × `vendor/dsh` `ui-sidebar-right` `SidebarRight.tsx`）/ ② 行为 + 浏览器全屏几何
- DSH 不变量：plugins not loop changes（利用原生 `toggleFullscreen` / 收起右栏能力解除遮挡）
- 触及面：none — 局部全屏态显性化策略与状态页返回入口修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码与 DSH `SidebarRight` 布局契约必现（`useStatusFeed.ts:126` + `rightbar-nav.ts:129-150` + `ResearchStatusTab.tsx:200-207` + `vendor/dsh/packages/client/ui-sidebar-right/src/client/shell/SidebarRight.tsx:9, 310, 360-361`）
边界：② 行为 + 浏览器（`< 768px` 或 `fullscreen === true` 下触发 HITL）
1. 将视口设宽 `< 768px` 并保持对话主区可见（或将右栏设为全屏状态）；
2. Lead 发起 `ask_user_question` 产生 HITL 挂起；
3. `useStatusFeed.ts:126` 检测到 `next.pending && !prevPending.current`，调用 `revealStatusTab()`；
4. `revealStatusTab()` 展开/聚焦 `research-status`，在 `SidebarRight.tsx:310, 360-361` 下右栏占据 `100vw`（`--dsh-dockkit-dock-layer: 40`），完全盖住对话区底部的 `QuestionComposer` 卡片；状态页仅提示去对话点击选项，无退出全屏/前往回答按钮。

## 根因（假设 → 已证）
1. `vendor/dsh/packages/client/ui-sidebar-right/src/client/shell/SidebarRight.tsx:310, 360-361` 中 `fullscreen = autoFullscreen || surface?.layout.mode === 'fullscreen'`，宽度为 `100vw`（`z-index: 40`），会完全遮盖主区 `QuestionComposer`；
2. `useStatusFeed.ts:126` 在 HITL 到来时无条件调 `revealStatusTab()` 展开右栏，而 `rightbar-nav.ts:129-150` 既不检查/退出 `fullscreen` 模式，也不在 `< 768px` 下避免用 `100vw` 右栏盖住对话问卡；
3. `ResearchStatusTab.tsx` 未注入 `toggleFullscreen`（`client/index.ts:335` 未传入），HITL 横幅也没有提供「前往对话作答 / 退出全屏」按钮。

根因证据：`useStatusFeed.ts:124-127` + `rightbar-nav.ts:129-150` + `ResearchStatusTab.tsx:200-207, 269` + `client/index.ts:335` + `SidebarRight.tsx:9, 310, 360-361`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 2 次（承接 `BUG-655` 批 Note 第 48 行遗留记录：「全屏读稿期问卡仍可能被遮住」）｜处置：类修（全屏/窄屏下 HITL 显性化不得把不可交互态右栏压在可交互的 `QuestionComposer` 上）

## 修法
1. 在 `ResearchStatusTab` 注入 `toggleFullscreen` 与收起右栏能力，当处于全屏或窄屏遮挡态且 HITL 待拍板时，在 `ProtocolCard` / HITL 置顶横幅提供显式「前往对话回答」（退出全屏并聚焦主对话/收起窄屏遮罩）主动作按钮；
2. 当 `sidebarRight` 处于显式全屏或 `< 768px` `autoFullscreen` 时，HITL 到来不应把全屏右栏强行展开盖住本来可见的对话问卡（若本来就是全屏读稿态，可退出全屏回到分栏态让状态页与问卡同时可见，或展示非遮挡提示）。

## 修复判据
1. 在右栏全屏模式下触发 HITL，`QuestionComposer` 不被全屏状态页盲盖（自动退回常规分栏态或状态页横幅带一键退出全屏直达问答卡）；
2. 在 `< 768px` 窄视口触发 HITL，用户不会被无出口的 `100vw` 状态页挡在问卡之外；
3. 负控：常规宽屏分栏下 HITL 到来仍正常自动展开并聚焦「研究状态 · 待拍板」页签。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/startup.ts",
    "packages/deep-research-pack/src/client/rightbar-nav.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "packages/deep-research-pack/src/client/research-status/types.ts",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/src/client/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/research-status/status.module.css",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-673\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "<768px 原已收起时 HITL 到来仍强行调用 toggleExpanded 压盖 QuestionComposer"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-673\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
