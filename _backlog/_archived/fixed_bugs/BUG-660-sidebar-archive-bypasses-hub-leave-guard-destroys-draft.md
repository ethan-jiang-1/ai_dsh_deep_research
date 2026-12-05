---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-660：在侧栏归档当前主会话会绕过方法库离场守卫，直接关闭研究工作台并丢弃脏草稿

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
用户打开「研究工作台 → 方法库」正在编辑方法（持有未保存脏草稿或正在保存）时，在左侧栏通过行菜单「归档」当前主视图锚定的会话（或工作台 `activeSessionId` 指向的会话），系统不会弹出离场确认、也不会阻断在途保存：归档会直接执行 `clearMain()` → `layout.selectPanel(null)` 强行关掉研究工作台，未保存的方法草稿当场静默丢失；若归档的是 `activeSessionId` 指向的另一条工作区会话，方法库会在不提示的情况下因 `activeSessionId` 切换而清空草稿。

## 分诊与授权
- 严重级：P1 — 导致用户正在编辑的方法草稿静默丢失，或在途写盘跟踪被强行卸载，绕过 `BUG-649`/`BUG-650` 刚建立的离场守卫。
- 表面 / 边界：client（`research-sidebar-wiring.ts` / `useSidebarSessionActions.ts` / `ResearchHubPanel.tsx` × `vendor/dsh` `ui-workspace` `navigation.ts`）/ ② 行为 + DSH 真实服务交互
- DSH 不变量：plugins not loop changes（替换/接管侧栏操作面时须与 Hub 离场守卫闭环）
- 触及面：none — 侧栏归档动作前置离场守卫
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码与 DSH `UiWorkspaceService.archiveSession` 契约必现（`research-sidebar-wiring.ts:313-314` + `vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts:368-371, 492-498`）
边界：② 行为（侧栏归档 × Hub 离场守卫）
1. 在某会话下打开「研究工作台 → 方法库」，新建或修改一条方法使草稿进入脏状态（`dirty === true`）；此时 `ResearchSidebarBrowser.tsx:154` 在 `panelActive` 时隐藏了选中行高亮；
2. 在左侧栏找到任意会话（尤其是原主视图会话）点 `...` →「归档」；
3. 归档调用 `uiWorkspaceActions.archiveSession(sessionId)`，若为 `mainReference.sessionId`，`UiWorkspaceService.clearMain()` 直接调用 `layout.selectPanel(null)` 关闭研究工作台，脏草稿零确认直接销毁。

## 根因（假设 → 已证）
1. `packages/deep-research-pack/src/client/research-sidebar-wiring.ts:313-314` 将 `archiveSession` 直接透传给 `uiWorkspaceActions.archiveSession`，未像 `selectPanel`、`openMember`、`onSelectWorkspacePath`、`startResearch` 那样先调用 `canLeave()`；
2. `vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts:368-371, 492-498` 中，`archiveSession` 若命中 `this.mainReference?.sessionId === sessionId`，会调用 `this.clearMain()`，无条件执行 `this.ctx.layout.selectPanel(null)` 把正在打开的 Hub 面板关掉；
3. 此外，若归档的是被 `ResearchHubPanel.tsx:104-130` 选作 `activeSessionId` 的另一条会话，`workspacesState.archivedSessionIds` 更新后 `activeSessionId` 立即切换，`MethodLibraryView` 的 `useEffect([sessionId])`（`MethodLibraryView.tsx:191-215`）随之清空草稿。

根因证据：`research-sidebar-wiring.ts:313-314` + `ResearchHubPanel.tsx:104-130` + `MethodLibraryView.tsx:191-215` + `vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts:368-371, 492-498`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 3 次（继 `BUG-649` 切工作区、`BUG-650` 切面板/队员之后，侧栏归档动作的同一离场守卫漏口）｜处置：类修（检查侧栏全部突变动作 `archiveSession` / `sweep` 是否在 Hub 激活或 `activeSessionId` 受影响时走 `canLeave`）

## 修法
在 `research-sidebar-wiring.ts` 的 `archiveSession`（以及批量整理 `executeSweepStaleOther` 或前置确认中）：当 Hub 处于激活态且（当前面板 `isPanelActive()` 或被归档会话是 `mainView` 会话/Hub 当前锚点会话）时，先调用 `canLeave()`（或提示先退出/确认放弃方法库未保存草稿），拒绝时中止归档并显性提示（或抛出被 `runSafe` 捕获的可读错误/不触发静默丢失）。

## 修复判据
1. Hub → 方法库持有脏草稿或正在保存时，从侧栏菜单点击归档当前主会话或发起批量归档，必须先经 Hub 离场守卫拦截/确认，确认取消时不归档、不关闭 Hub、草稿保留；
2. Hub 未激活或方法库无脏草稿时，侧栏归档与撤销流程保持完全正常；
3. 负控：未过 `canLeave()` 直接归档会再现 Hub 被 `selectPanel(null)` 强关。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "packages/deep-research-pack/src/client/useSidebarSessionActions.ts",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-660\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "守卫拒绝时注入层 archiveSession 仍透传触发并弹假成功已归档 Toast"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-660\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
