---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-648：`ResearchHubPanel` 回退选中的 `activeSessionId` 未排除方法编辑会话，新建或编辑方法立即自毁重置回只读态

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当工作区通过 `ResearchHubPanel` 的 `sessions.ids` 兜底循环选出 `activeSessionId`（例如多工作区用户切换到非当前 `mainView` 所在工作区，或 `storedId` 不匹配当前工作区时），打开「方法库」点击「+ 新方法 → 从零开始 / 内置参考 / 研究目录」或「在工作台继续」：
1. `MethodCoachPanel` 调用 `ensureCoachSession` 创建 `method-coach-<draftKey>` 会话；
2. DSH 将新创建的 `method-coach-*` 插入 `sessions.ids[0]` 头部；
3. `ResearchHubPanel` 重新计算 `activeSessionId` 并命中该 `method-coach-*` 会话，导致传给 `MethodLibraryView` 的 `sessionId` 瞬间跳变；
4. `MethodLibraryView` 的 `useEffect(..., [sessionId])` 立刻执行全量重置（`setMode('read'); setDraft(null); setCoachId(null)`），刚打开的工作台被当场销毁弹回只读态，并在盘上泄漏孤儿 `method-coach-*` 会话。

## 分诊与授权
- 严重级：P1 — 跨工作区或非当前挂载工作区下，方法库新建/编辑功能彻底不可用且泄漏孤儿会话
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchHubPanel.tsx`（101–124 行）、`coach-sessions.ts`（138–145 行）、`MethodLibraryView.tsx`（191–215 行） / 真实 Chromium + JSDOM 客户端交互边界
- DSH 不变量：内部方法编辑会话隔离（`method-coach-*` / `agentPreset === 'method-editor'` 不得作为研究工作台锚点会话）
- 触及面：none — 客户端会话过滤漏判内部会话
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium 多工作区（主会话在 `WS_B`，侧栏选中 `WS_A`）打开 Hub → 方法库点击新建或编辑；JSDOM 同源复现。
边界：`client` / `ResearchHubPanel` + `MethodLibraryView` 真浏览器与 JSDOM 边界 —
1. 真浏览器：`node --import tsx/esm runtime/smoke-workspace/exp-s3/explore.mjs` 与 `verify-all.mjs`：
   - `[T1c-BUG-CHECK] After startBlank on research-workspace: summaryVis=false`
   - `[V1] After clicking 在工作台继续 on Loop-3 workspace: summaryVis=false`
2. JSDOM：`TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.tsx.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs runtime/smoke-workspace/exp-s3/repro-jsdom.mjs`：
   - `[REPRO-1] summaryAfter rerender = false (BUG confirmed if false: MethodLibraryView reset to read!)`

## 根因（假设 → 已证）
已证：`ResearchHubPanel.tsx:101-124` 的 `activeSessionId` 仅过滤 `row.origin !== subagentKind`（`'subagent'`），第 118–122 行的第 3 轮兜底循环直接取 `sessions.ids` 中首个匹配 `targetWorkspaceCwd` 的会话，未排除 `method-coach-*` / `agentPreset === 'method-editor'`（而 `sidebar-partition.ts:77-81,124` 已做排除）；当 `coach-sessions.ts:138-145` 新建 `method-coach-<draftKey>` 进入 `sessions.ids[0]` 时，`activeSessionId` 立刻跳变并触发 `MethodLibraryView.tsx:191-215` 的 `useEffect([sessionId])` 强制复位。

## 牵出的失败类
- 同机制第 1 次｜处置：复用统一内部会话过滤谓词（`subagent` + `method-editor` / `method-coach-*`），同步排查 `ResearchHubPanel` 之外是否还有按 `sessions.ids` 兜底选会话的组件。

## 修法

`sidebar-partition.ts` 导出共享谓词 `isInternalMethodSession`（`agentPreset === "method-editor"` 或 id 前缀 `method-coach-`）；`ResearchHubPanel` 的 `mainMountedSessionId` 与 `activeSessionId` 三轮选择全部排除内部会话。


## 修复判据

- 非主挂载工作区选中、或 `storedId` 不匹配时，`ensureCoachSession` 新建的 `method-coach-*` 进入 `sessions.ids[0]` 后，方法库锚点会话保持稳定、工作台维持可编辑态、不泄漏孤儿 coach 会话。
- 负控：普通 Lead 会话（含投影 `agentPreset`）仍可被选为锚点。
- 守卫 = BUG-648 例（真实 Hub 渲染 + coach 创建后重渲染）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchHubPanel.tsx",
    "packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-648\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "方法库锚点会话必须是真实研究会话，不得是 method-coach-* 内部会话 + 'method-coach-draft-1' - 's-real'"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-648\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
