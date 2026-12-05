---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-676：`workspace.add` 快捷键与侧栏「添加研究目录…」绕过 Hub 离场守卫，强关工作台并销毁方法库脏草稿

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在全局「研究工作台 → 方法库」正在编辑方法且存在未保存脏草稿（`dirty === true`）或写盘在途时，用户通过快捷键触发 `workspace.add` 或点击侧栏工作区下拉菜单中的「添加研究目录…」并选定目录后，系统不会经过 Hub 离场守卫确认/拦截：`chooseWorkspace()` 直接调用 `uiWorkspace.startSession(workspaceId, { agentPreset: 'lead' })` → `replaceMain(..., 'reveal')` → `layout.selectPanel(null)` 强行关闭研究工作台，方法库未保存草稿当场丢失。

## 分诊与授权
- 严重级：P1 — 侧栏显式「添加研究目录」或快捷键新增工作区会静默丢失方法库未保存编辑，违背离场守卫闭环。
- 表面 / 边界：client（`research-sidebar-wiring.ts` + `ResearchSidebarBrowser.tsx` + `workspace-boot.ts` × `vendor/dsh` `ui-workspace`）/ ② 行为（离场守卫）
- DSH 不变量：plugins not loop changes（新增工作区通道同样须受 Hub 离场守卫约束）
- 触及面：none — `workspace.add` 与 `onAdd` 补齐 `canLeave()` 门控
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码逻辑必现（`research-sidebar-wiring.ts:220-226` + `ResearchSidebarBrowser.tsx:314-316` + `workspace-boot.ts:79-85` + `vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts:529`）
边界：② 行为（侧栏添加工作区 × Hub 离场守卫）
1. 打开「研究工作台 → 方法库」，修改任意字段使草稿为脏（`dirty === true`）；
2. 按 `workspace.add` 快捷键，或在多工作区下拉框点击「添加研究目录…」并选定一个目录；
3. `research-sidebar-wiring.ts:222` 与 `ResearchSidebarBrowser.tsx:315` 均未检查 `canLeave()` / `guardLeave()`，`chooseWorkspace()` 随后执行 `uiWorkspace.startSession(workspaceId, { agentPreset: 'lead' })`；
4. `UiWorkspaceService.replaceMain(..., 'reveal')` 直接执行 `layout.selectPanel(null)` 关掉 Hub，方法库草稿零提示销毁。

## 根因（假设 → 已证）
1. `research-sidebar-wiring.ts:220-226` 消费 `workspace.add` 快捷键时未调用 `canLeave()`（对比同文件第 205 行 `session.new` 先检查 `deps.backToChat()`）；
2. `ResearchSidebarBrowser.tsx:315` 把 `SidebarWorkspaceBar` 的 `onAdd` 设为 `() => { actions.runSafe(chooseWorkspace) }`，同样漏调 `guardLeave()`（尽管上一行 `onSelect={selectWorkspacePath}` 已过 `guardLeave`）；
3. `workspace-boot.ts:84` 注册目录后直接 `uiWorkspace.startSession(...)` 切换主视图，强制关闭处于激活状态的 Hub 面板。

根因证据：`research-sidebar-wiring.ts:220-226` + `ResearchSidebarBrowser.tsx:314-316` + `workspace-boot.ts:79-85` + `navigation.ts:529`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 4 次（继 `BUG-649` 切工作区、`BUG-650` 切面板/队员、`BUG-660` 侧栏归档之后，「添加工作区」同族漏口）｜处置：类修（确保 `workspace.add` 快捷键与 `SidebarWorkspaceBar.onAdd` 在发起前均先通过 `canLeave()`）

## 修法
在 `research-sidebar-wiring.ts:220-226` 的 `workspace.add` 分支和 `ResearchSidebarBrowser.tsx:315` 的 `onAdd` 回调中前置检查 `canLeave()` / `guardLeave()`；仅当返回 `true` 时才打开目录选择并新建会话，或在选完目录 `startSession` 之前（无副作用前）通过门控拦截。

## 修复判据
1. Hub → 方法库持有脏草稿或正在保存时，按 `workspace.add` 快捷键或点侧栏「添加研究目录…」均先触发离场守卫（确认取消或 saving blocked 时不关闭 Hub、不新建会话、草稿保留）；
2. Hub 无脏草稿或未打开时，添加研究目录流程保持完全正常；
3. 负控：未检查 `canLeave()` 时 `chooseWorkspace()` 直接关闭 Hub。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-676\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "Hub 守卫拒绝时 workspace.add 快捷键仍调用 chooseWorkspace（1 !== 0）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-676\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
