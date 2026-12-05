---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-677：多工作区切换点击一次连续弹出两次 `window.confirm`，且外部删工作区 `useEffect` 自发弹确认并造成选中路径分裂

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在多工作区（≥2 个工作区）场景下，当「研究工作台 → 方法库」存在未保存草稿（`dirty === true`）时：
1. 在侧栏工作区下拉菜单点选另一个工作区，点击「确定」放弃草稿后，界面**立即再弹出第二个一模一样的 `window.confirm` 确认框**（点一下切工作区问两次）；若第一次点「确定」而第二次点「取消」，`localWorkspacePath` 切到新路径而 `sharedWorkspacePath` 仍留在旧路径，状态分裂；
2. 若在方法库有脏草稿时从外部删除当前选中的工作区，`ResearchSidebarBrowser` 的 `useEffect` 会被动调用 `onSelectWorkspacePath(null)`，导致毫无操作时**突然自发弹出放弃草稿确认框**；若用户点取消或保存阻塞，全局 `selectedWorkspacePath` 会永久卡在已删除的死路径上（即使 `effectiveWorkspaceCwd` 已回落为 `null`）。

## 分诊与授权
- 严重级：P1 — 正常确认切工作区被连问两次、状态可撕裂；外部删工作区触发非预期弹窗或重新锁死死路径。
- 表面 / 边界：client（`ResearchSidebarBrowser.tsx` + `research-sidebar-wiring.ts`）/ ② 行为（重复门控与副作用清理）
- DSH 不变量：Identity, initial state & disposal（状态和解清理 `useEffect` 不应被交互确认门控阻塞）
- 触及面：none — 消除双重 `canLeave()` 并拆分用户切换 vs 被动死路径清理
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码逻辑必现（`ResearchSidebarBrowser.tsx:107-112, 197-203` + `research-sidebar-wiring.ts:357-361`）
边界：② 行为（`selectWorkspacePath` 与 `onSelectWorkspacePath` 双层守卫）
1. 注册 ≥2 个工作区，打开「研究工作台 → 方法库」并改脏草稿；
2. 在侧栏 `SidebarWorkspaceBar` 点选另一个工作区；
3. `selectWorkspacePath`（`ResearchSidebarBrowser.tsx:109`）先调 `guardLeave()`（即 `canLeave()` → 第一次 `window.confirm`）；通过后调 `onSelectWorkspacePath?.(next)`；
4. `research-sidebar-wiring.ts:358-361` 的 `onSelectWorkspacePath` 内部再次调用 `if (!canLeave()) return`（第二次 `window.confirm`！）；
5. 另：第 197-203 行当 `selectedWorkspacePath !== null && effectiveWorkspaceCwd === null` 时直接调 `onSelectWorkspacePath?.(null)`，同样触发 `canLeave()`。

## 根因（假设 → 已证）
`BUG-649` 同时在 `ResearchSidebarBrowser.tsx:109`（`guardLeave`）和 `research-sidebar-wiring.ts:359`（`onSelectWorkspacePath` 内嵌 `canLeave()`）两层都加了离场守卫，且 `ResearchSidebarBrowser` 第 201 行的被动死路径清理 `useEffect` 复用了带交互守卫的 `onSelectWorkspacePath` 通道，而非无条件状态同步通道。

根因证据：`ResearchSidebarBrowser.tsx:107-112, 197-203` + `research-sidebar-wiring.ts:356-361` + `ResearchHubPanel.tsx:156`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 2 次（`BUG-649` 双层叠加守卫导致的重复确认与副作用死路径回归 `BUG-614`）｜处置：类修（单一责任边界：用户交互触发 `guardLeave` 一次，死路径状态和解直接复位观测源不过用户确认）

## 修法
1. 把离场守卫只保留在一处（例如 `selectWorkspacePath` 内调 `guardLeave()` 一次，或仅在 `onSelectWorkspacePath` 内检查——若 `ResearchSidebarBrowser` 自管 `guardLeave`，则 `onSelectWorkspacePath` 为纯写入，或由 `selectWorkspacePath` 直接接收 `onSelectWorkspacePath` 返回 boolean）；
2. 将 `ResearchSidebarBrowser.tsx:197-203` 的外部工作区删除清理改为调用不带确认框的纯和解重置（`reconcileWorkspacePath(null)`），使已删除工作区路径无条件清零。

## 修复判据
1. 方法库有脏草稿时从侧栏切换工作区，`window.confirm` 只弹出一次；确认则两边状态同步切换，取消则两边均不动；
2. 外部删除已选中的工作区时，不弹出放弃草稿确认框且 `selectedWorkspacePath` 同步清零为 `null`；
3. 负控：保留双层 `canLeave()` 时单次切换必调用 `confirm` 两次。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-677\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "点选切换工作区调用两次 guardLeave 连弹两次 confirm（2 !== 1）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-677\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
