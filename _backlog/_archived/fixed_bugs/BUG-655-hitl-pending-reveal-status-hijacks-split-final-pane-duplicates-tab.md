---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-655：终稿分屏/全屏阅读期间 `hitl.pending` 触发 `revealStatusTab()` 劫持终稿面板并在另一分栏重复打开第二个「状态 · 待拍板」页签

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当用户在右栏分屏或全屏精读终稿（`Pane 1: 终稿`，`Pane 2: 研究状态`）期间，如果当前会话触发新的实时 `ask_user_question`（`hitl.pending` 从 `false` 跃迁为 `true`）：
1. `useStatusFeed.ts:122` 再次调用无参数的 `revealStatusTab()`；
2. 正在阅读的 `Pane 1` 被强行切离「终稿」（`finalVisible: false`），同时在 `Pane 1` 内新建出**第二个重复的「状态 · 待拍板」页签**（与 `Pane 2` 已有的「状态 · 待拍板」并存）；
3. 若处于全屏状态，右栏仍锁在 `fullscreen` 中遮住主对话区的 `QuestionCard` 问卡，用户既被打断读稿也看不到问卡。

## 分诊与授权
- 严重级：P1 — 分屏/全屏阅读终稿期间强行劫持用户焦点页签并产生重复状态页签且全屏遮挡待答问卡
- 表面 / 边界：`packages/deep-research-pack/src/client/research-status/useStatusFeed.ts`（122 行）、`rightbar-nav.ts`（119–125 行） / 真实 Chromium + 分屏全屏 + 实时 `ask_user_question` 边界
- DSH 不变量：跨分屏单例与不打断阅读焦点（`ui-sidebar-right/src/client/service.ts:445-446` 仅在当前 `activeDockPaneId` 内去重 `pageAddress`，不跨分屏查重）
- 触及面：none — 客户端状态自动显性化未感知兄弟分屏与全屏态
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium 打开 `ResearchFinalTab` 全屏且点击「分屏看状态」（`Pane 1: 终稿`，`Pane 2: 研究状态`），随后推入实时 `ask_user_question` 工具调用事件触发 `hitl.pending: false -> true`。
边界：`client` / `useStatusFeed` + `rightbar-nav` 真浏览器边界 —
命令：`node --import tsx/esm runtime/smoke-workspace/exp-s1/explore16.mjs`（Case B）

实测输出：
```text
Case B fullscreen BEFORE HITL: {"fsAttr":"fullscreen","studioActive":true,"tabs":[{"text":"终稿","sel":"true"},{"text":"读者版","sel":"true"},{"text":"审计版","sel":"false"},{"text":"核查清单 (6)","sel":"false"},{"text":"研究状态","sel":"true"}],"paneWidths":[800,800]}
Case B fullscreen AFTER HITL: {"fsAttr":"fullscreen","tabs":[{"text":"状态 · 待拍板","sel":"true"},{"text":"终稿","sel":"false"},{"text":"状态 · 待拍板","sel":"true"}],"focusedPane":null,"activeElementTag":"BODY","finalVisible":false,"statusVisible":true,"qCardVisible":true}
```

## 根因（假设 → 已证）
已证：`vendor/dsh/packages/client/ui-sidebar-right/src/client/service.ts:445-446` 对单例页面页签仅在 `placement.paneId ?? activeDockPaneId(layout)` 内查重，不会复用已在兄弟分屏（`Pane 2`）打开的 `research-status`；而 `packages/deep-research-pack/src/client/research-status/useStatusFeed.ts:122` 在 `next.pending && !prevPending.current` 时无条件调用 `revealStatusTab()`（`rightbar-nav.ts:119-125` 未传 `paneId` 且未检测当前页面是否已在兄弟分屏可见或右栏处于全屏终稿态）。

## 牵出的失败类
- 同机制第 1 次｜处置：排查 `openTabWhenMounted` 与 `revealGraphTab` 在双分屏下的查重/跳转行为。

## 修法

`revealStatusTab` 先查 `sidebarRight.tabsIn(session)` 的既有 `research-status`：**仅当目标会话已挂载**时命中即 `focus(tabId)` 并在右栏收起时展开；未挂载（Hub 运行卡片 `openSession` 后立刻 `openStatus`）仍走原有 `openTabWhenMounted` 等待挂载后新开。`SidebarRightResourceHost` 补 `tabsIn` / `focus` 的结构面。


## 修复判据

- `Pane 1: 终稿` + `Pane 2: 研究状态` 双分屏下 `hitl.pending: false → true`：不产生第二个 `research-status` 页签，终稿分屏不被劫持。
- 负控：没有既有状态页签时仍正常新开并展开右栏；目标会话未挂载时不得 focus 旧布局页签（必须等挂载后新开）。
- 残余：全屏读稿期不强制退全屏，问卡仍可能被遮住（UX 决定留后）。
- 守卫 = BUG-655 例（`tabsIn` / `focus` / `openTab` 三面计数）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/rightbar-nav.ts",
    "packages/deep-research-pack/src/client/startup.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-655\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "必须聚焦兄弟分屏里已有的研究状态页签 + [] - [tab-status-sibling]"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-655\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
