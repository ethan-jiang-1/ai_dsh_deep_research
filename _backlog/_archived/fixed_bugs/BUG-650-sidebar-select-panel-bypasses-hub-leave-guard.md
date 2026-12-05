---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-650：侧栏 `selectPanel` 与右栏 `openMember` 绕过 `hubLeaveGuard`，切换面板或打开队员会话静默丢弃方法库草稿

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `研究工作台 → 方法库` 存在未保存修改或保存锁（`blocked-saving`）时，虽然「返回对话」「新研究」、侧栏打开会话与 Hub 内切页签都会触发 `canLeaveActivePanel()` / `canLeaveMethods()` 确认，但存在两处未受守卫的导航出口：
1. 点击侧栏面板区（`PanelRow` 或 `PanelMoreMenu`）切换到其他主面板（如 `schedules`、`plugins` 等）时，`selectPanel` 直接调用 `layout.selectPanel(id)`，**完全绕过 `hubLeaveGuard`**，直接卸载 `ResearchHubPanel` 与 `MethodLibraryView`，未保存草稿被静默销毁；
2. 右栏状态/图谱/工具卡注入的 `openMember` 直接调用 `uiWorkspace.openSession(buildMemberSessionTarget(...))`，既未过 `canLeaveActivePanel()` 也未调 `backToChat()`，在 Hub 脏草稿期可绕过守卫强行切会话。

## 分诊与授权
- 严重级：P1 — 侧栏面板切换与队员跳转绕过离开守卫导致方法库草稿静默丢失与保存锁失效
- 表面 / 边界：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts`（258 行）、`ResearchSidebarShell.tsx`（102, 345, 357 行）、`rightbar-nav.ts`（116–118 行）、`client/index.ts`（328, 336, 420 行） / DSH `ui-layout` + `createHubNavControl` 装配边界
- DSH 不变量：离开守卫一致性（与 `backToChat`、`startResearch`、`openSession`、`openSessionFinal` 同受 `canLeaveActivePanel` 保护）
- 触及面：none — 客户端导航接线遗漏守卫
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — JSDOM + `createHubNavControl` 装配 `ResearchSidebarShell` 与 `createRightbarNav` 后注册返回 `false` 的 `hubLeaveGuard`，分别调用 `selectPanel('schedules')` 与 `openMember('ses_lead', 'ses_scout')`。
边界：`client` / `research-sidebar-wiring` & `rightbar-nav` JSDOM 装配边界 —
1. `TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.tsx.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs runtime/smoke-workspace/exp-s3/repro-jsdom.mjs`：
   - `[REPRO-4] After sidebar selectPanel("schedules"): activePanel = schedules guardCalls = 1 (BUG: guard bypassed, activePanel switched away from Hub!)`
2. `TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.tsx.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs runtime/smoke-workspace/exp-s4/bench-leave-guard.ts`：
   - `After sidebarInjected.selectPanel(OTHER_PANEL_ID): { leaveGuardCalls: 0, activePanelId: 'other-panel', bypassed: true }`
   - `After rightbarNav.openMember while dirty: { leaveGuardCalls: 0, openedSessions: [ { parentSessionId: 'ses_lead', childSessionId: 'ses_scout', mode: 'continuable' } ] }`

## 根因（假设 → 已证）
已证：
1. `packages/deep-research-pack/src/client/research-sidebar-wiring.ts:258` 直接写 `selectPanel: (id: MainPanelId) => { layout.selectPanel(id) }`，未经 `canLeaveActivePanel()` 门控；
2. `packages/deep-research-pack/src/client/index.ts:216-222,328,336,420` 仅对 `openSession` 与 `openSessionFinal` 包裹 `if (canLeaveActivePanel())`，却把裸 `openMember`（`rightbar-nav.ts:116-118`）直接注入右栏页签与工具卡。

## 牵出的失败类
- 同机制第 3 次（同 `BUG-649` 属 `hubLeaveGuard` 旁路绕过簇）｜处置：需对所有 `layout.selectPanel(...)` 调用点做全仓审计。

## 修法

`selectPanel` 经 `canLeave()`（Hub 离场守卫）门控；`createRightbarNav` 增加 `canLeaveActivePanel` 参数并在 `openMember` 内门控，入口注入同一闭包。


## 修复判据

- 守卫返回 false 时：经 `PanelRow` / `PanelMoreMenu` 的 `selectPanel(otherPanel)` 被拦截且 `activePanelId` 停留在 Hub；右栏 `openMember` 不切会话；守卫放行后两者正常生效。
- 负控：非 Hub 面板激活时守卫恒真，切面板/开队员会话不受阻。
- 守卫 = BUG-650 例（真实 `LayoutController` + `createRightbarNav`）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "packages/deep-research-pack/src/client/rightbar-nav.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-650\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "守卫拒绝时不得切主面板（BUG-650）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-650\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
