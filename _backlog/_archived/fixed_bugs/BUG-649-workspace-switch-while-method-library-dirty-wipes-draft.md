---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-649：在 Hub 方法库有未保存草稿或写盘在途时切换侧栏工作区，绕过离开守卫静默清空草稿

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
用户正在 `研究工作台 → 方法库` 编辑方法（已有未保存改动 `dirty === true`，或正在保存 `sending === true`）时，点击左侧栏多工作区切换条（`research-sidebar-ws-picker`）切换到另一工作区：
1. 不触发任何「放弃未保存的修改？」确认对话框，也不在保存期阻止离开；
2. `MethodLibraryView` 立刻被重置回 `read` 只读态，未保存草稿被静默销毁，`pendingOperationRef` / `queuedOperationRef` 在途写盘跟踪状态被清零。

## 分诊与授权
- 严重级：P1 — 静默丢失用户编辑中的方法库草稿并中断在途写操作监控
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchHubPanel.tsx`（82–86, 101–125, 281–284 行）、`MethodLibraryView.tsx`（191–215 行） / 真实 Chromium + JSDOM 客户端交互边界
- DSH 不变量：离开守卫全通道覆盖（所有能销毁/重置 `MethodLibraryView` 活动草稿的导航/筛选切换都必须经过 `canLeaveMethods`）
- 触及面：none — 跨组件共享工作区状态联动缺少离开守卫校验
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium 多工作区下在 Hub 方法库输入未保存内容后切换 `research-sidebar-ws-picker`；JSDOM 同源复现。
边界：`client` / `ResearchHubPanel` + `ResearchSidebarBrowser` 真浏览器与 JSDOM 边界 —
1. 真浏览器：`node --import tsx/esm runtime/smoke-workspace/exp-s3/explore.mjs`：
   - `[T1b] switched wsPicker="research-workspace" dialogDelta=0 draftVis=false draftVal="UNMOUNTED"`
2. JSDOM：`TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.tsx.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs runtime/smoke-workspace/exp-s3/repro-jsdom.mjs`：
   - `[REPRO-2] After workspace switch: confirmCalls = 0 inputExists = false`

## 根因（假设 → 已证）
已证：`ResearchHubPanel.tsx:82-86,101-125` 订阅共享 `selectedWorkspacePath` 并据此计算 `activeSessionId` 传给 `<MethodLibraryView sessionId={activeSessionId} />`；侧栏 `SidebarWorkspaceBar` 调用 `selectWorkspacePath` 时完全不经 `canLeaveActivePanel` / `canLeaveMethods`，`sessionId` 变更后触发 `MethodLibraryView.tsx:191-215` 的 `useEffect([sessionId])` 无条件执行 `setMode('read'); setDraft(null); pendingOperationRef.current = null; queuedOperationRef.current = null; setSending(false)`。

## 牵出的失败类
- 同机制第 2 次（与 `BUG-650` 同属 `hubLeaveGuard` 旁路绕过簇）｜处置：建议同批闭环全部 `hubLeaveGuard` 出口。

## 修法

`RegisterResearchSidebarDeps.canLeaveActivePanel` 注入→ `sidebar.workspaces` 的 `guardLeave` 与 `onSelectWorkspacePath` 双侧门控（浏览器侧不再先改本地状态）；入口把 `canLeaveActivePanel` 传进 wiring。


## 修复判据

- 方法库脏草稿 / 写盘在途（`canLeaveActivePanel()` 为 false）时切换侧栏工作区：不发生切换、不弹确认也不清草稿；守卫放行后正常切换。
- 负控：非 Hub 面板激活时守卫恒真，切换不受阻。
- 守卫 = BUG-649 例（真实 LayoutController + wiring 装配）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/index.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-649\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "守卫拒绝时不得切工作区（BUG-649）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-649\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
