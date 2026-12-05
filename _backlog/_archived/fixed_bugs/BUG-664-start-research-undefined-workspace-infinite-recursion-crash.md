---
status: 已修
severity: P0
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-664：`startResearch` 解析不到目标工作区时落回 `uiWs.startSession(undefined)` 触发无限递归栈溢出崩溃

> 严重级别：P0｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `BUG-646` 安装 `installSessionNewOwnership` 接管裸 `uiWorkspace.startSession(undefined)` 后，只要 `pickStartWorkspaceId(...)` 返回 `undefined`（例如归档当前唯一会话触发 `clearMain()` 后，当前无活跃会话且工作区不由 `Deep Research — ` 前缀命名、或 `workspaces.list` 为空/尚未就绪、或存在多个 `Deep Research — ` 工作区但 `localStorage` 未匹配），用户点击侧栏「新研究」、Hub「新研究」、透镜「用此视角起草」或按 `session.new` 快捷键，会立即触发无限同步递归并抛 `RangeError: Maximum call stack size exceeded` 崩溃。

## 分诊与授权
- 严重级：P0 — 主入口「新研究」直接同步无限递归崩溃渲染器，主路径完全阻断。
- 表面 / 边界：client（`index.ts` + `session-start-ownership.ts` + `startup.ts` × `vendor/dsh` `ui-workspace` `navigation.ts`）/ ② 行为（主入口调用闭环）
- DSH 不变量：plugins not loop changes（服务方法 monkey-patch 重入递归）
- 触及面：入口链 — `startResearch` × `installSessionNewOwnership` 新建研究主路径（若需改契约须 `等人拍板`）
- 授权：人类显式直派整批清零（P0 授权到位）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码必现（`index.ts:228-241, 265-267` + `session-start-ownership.ts:29-46` + `startup.ts:52-86`）
边界：② 行为（`startResearch` + `installSessionNewOwnership` 组合）
1. 使 `pickStartWorkspaceId(snap.items, currentWsId, savedId)` 返回 `undefined`（如：仅通过 Hero `WorkspacePicker` 添加无 `Deep Research — ` 前缀的普通工作区并归档当前会话，或冷启空工作区列表时）；
2. 点击「新研究」或触发 `session.new`；
3. `startResearch()` 第 240 行调用 `uiWs.startSession(undefined, buildStartResearchOptions(prompt))`；
4. `patchedStartSession`（`session-start-ownership.ts:35`）判定 `workspaceId === undefined`，丢弃 `options` 并再次调用 `onBareStart()` → `startResearch(undefined, undefined)` → `uiWs.startSession(undefined, ...)`，无限递归直至 `RangeError: Maximum call stack size exceeded`。

## 根因（假设 → 已证）
1. `packages/deep-research-pack/src/client/index.ts:265-267` 用 `installSessionNewOwnership` 覆写 `uiWorkspace.startSession`：凡 `workspaceId === undefined` 一律转回 `onBareStart()`（即调用 `startResearch(...)`）。
2. 而 `startResearch`（`index.ts:240`）自身又通过同一个已被覆写的 `uiWs.startSession(pickStartWorkspaceId(...), ...)` 发起建会话。
3. `startup.ts:77-86` 的 `pickStartWorkspaceId` 在 `currentWorkspaceId === undefined` 且 `pickProductWorkspace` 返回 `null` 时合法返回 `undefined`（原本用于走 `vendor/dsh` `UiWorkspaceService.startSession(undefined)` 的 `clearMain()` / 请选工作区提示逻辑，`navigation.ts:338-345`）。
4. 两者自引用形成死环，一旦返回 `undefined` 立刻栈溢出。(`BUG-646` 单测 `research-bugs-640-656.spec.mjs:804-830` 仅拿独立 mock `{ startSession }` 测 `installSessionNewOwnership`，未把 `startResearch` 接上真闭环。)

根因证据：`index.ts:228-241, 264-267` + `session-start-ownership.ts:29-46` + `startup.ts:52-86` + `navigation.ts:323-354`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（`startResearch` 必须直接调用未包装的原始 `startSession`，或 `patchedStartSession` 显式用重入守卫 / 私有调用通道透传到 `original`）

## 修法
1. 在 `installSessionNewOwnership` 内部为来自 `startResearch` 的受控调用保留直接调用 `original.call(uiWorkspace, workspaceId, startOptions)` 的透传能力（或加可重入守卫 `inBareStart`：重入时直接透传 `original`，绝不再跳回 `onBareStart()`）；
2. 并补充 `index.ts` / `startResearch` × `installSessionNewOwnership` 当 `pickStartWorkspaceId === undefined` 时的集成回归测试（断言不抛栈溢出且参数透传给 `original`）。

## 修复判据
1. 当 `pickStartWorkspaceId` 返回 `undefined` 时，触发 `startResearch()` 或原生 `session.new`（`uiWorkspace.startSession(undefined)`）只执行一次 `startResearch` 解析，最终直达原始 `startSession(undefined, buildStartResearchOptions(prompt))`，零栈溢出且不丢 `prompt`；
2. 负控：移除重入保护 / 原始直通时，同输入必现 `RangeError: Maximum call stack size exceeded`。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/session-start-ownership.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-664\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "RangeError: Maximum call stack size exceeded（startResearch 调 patched uiWs.startSession）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-664\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
