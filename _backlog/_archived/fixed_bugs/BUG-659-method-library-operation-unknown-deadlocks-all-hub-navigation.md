---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-659：方法库写入进入 `operationUnknown` 后永久锁死全部离场门控（无法切页签、返回对话或切工作区）

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当方法库的任意写操作（保存/删除/设默认/取消默认）进入 `operationUnknown` 状态（例如 Method Editor 回合结束未调用工具、120s 超时或 RPC 返回 `uncertain`），即使此时 `sending === false` 且用户点击「刷新」核实了磁盘结果，用户仍被永久锁死在「研究工作台 → 方法库」页签内：点击 Runs/Lenses 页签、「返回对话」、「新研究」、侧栏任意会话、切工作区或切主面板全部被离场守卫以「方法保存仍在进行中」拒绝，且无法点击取消/新建，只能关掉浏览器标签页。

## 分诊与授权
- 严重级：P1 — 单个方法库写回执不确定导致整个客户端主导航彻底死锁，只能强刷/重开页面逃生。
- 表面 / 边界：client（`MethodLibraryView.tsx` + `useOperationQueue.ts` + `ResearchHubPanel.tsx`）/ ② 行为（状态机与离场守卫）
- DSH 不变量：fail-loud（状态不确定应提示确认而非假冒「仍在保存中」永久禁闭）
- 触及面：none — 客户端方法库操作态与离场守卫解耦
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码状态机必现（`MethodLibraryView.tsx:180-189` + `useOperationQueue.ts:158-214, 467-477` + `method-library-operation-state.ts:83`）
边界：② 行为（方法库操作队列 + Hub 离场守卫）
1. 在「方法库」触发保存/删除/设默认，使教练回合结束未落 tool-result（或发送返回 `uncertain` / 120s 超时）；
2. `markOperationUnknown` 或 `settlement === 'unknown'` 执行：`sending` 置为 `false`，`operationUnknown` 置为 `true`，回执显示未知警告，但 **`pendingOperationRef.current` 保持非空**；
3. 点击「刷新」：`methodLibrarySettlement({ outcome: 'refresh', ... })` 仍固定返回 `'unknown'`，不清空 `pendingOperationRef.current`；
4. 尝试切换 Runs / Lenses 页签、点「返回对话」、点「新研究」或侧栏任意会话/工作区，全部被 `hubMethodSavingBlocked` 永久阻断。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/MethodLibraryView.tsx:181-184` 的离场守卫实现为：
```ts
leaveStatusRef.current = () => {
  if (sending || pendingOperationRef.current !== null || queuedOperationRef.current !== null) return 'blocked-saving'
  return dirty ? 'confirm-discard' : 'allow'
}
```
在 `useOperationQueue.ts:158-165`（`markOperationUnknown`）与 `205-213`（`settlement === 'unknown'`）中，`sending` 已变为 `false`，操作已不再等待响应，只保留 `pendingOperationRef.current` 供后续「刷新」比对目标状态。但由于 `leaveStatusRef.current` 直接检查 `pendingOperationRef.current !== null` 而未排除 `operationUnknownRef.current === true`，`operationUnknown` 被等价成「仍在保存中（`blocked-saving`）」，永久阻断一切离开 Hub 方法库的路径。

根因证据：`MethodLibraryView.tsx:181-184` + `useOperationQueue.ts:158-214, 467-477` + `method-library-operation-state.ts:83`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（把「真正在途发送/排队」与「结果未知待用户确认」从 `pendingOperationRef !== null` 单字段中明确分离，并检查 `MethodLibraryView` 内 `Cancel` / `Esc` / 切条目的阻断是否也误将 `operationUnknown` 当成在途锁死）

## 修法
1. 在 `leaveStatusRef.current` 中区分在途写盘与未知态：`sending || queuedOperationRef.current !== null || (pendingOperationRef.current !== null && !operationUnknownRef.current)` 才返回 `'blocked-saving'`；
2. 当 `operationUnknownRef.current` 为 `true` 时，离开返回 `'confirm-discard'`（或专用确认，提示尚未确认落盘是否继续离开），确认离开后由卸载逻辑安全放弃未决跟踪，不再永久锁死整个工作台导航；并在库内提供显式解除/重置动作或在刷新确认已达目标态时允许解锁继续编辑。

## 修复判据
1. `operationUnknown` 触发后（即使未清空 `operationUnknown`），用户点击「返回对话」/ 切换 Runs / 切换工作区时不再被永久 `blocked-saving` 死锁，可通过确认离开；
2. 真正的 `sending === true` 或 `queuedOperationRef.current !== null`（写盘在途）仍严格返回 `'blocked-saving'` 并拦截离场；
3. 点击「刷新」核实结果后行为保持预期。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/MethodLibraryView.tsx",
    "packages/deep-research-pack/src/client/method-library/useDraftState.ts",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-659\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "operationUnknown 时离开 Methods 页签被 blocked-saving 永久锁死且缺显式解锁按钮"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-659\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
