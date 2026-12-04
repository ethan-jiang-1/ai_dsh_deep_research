---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-595：`MethodLibraryView` 在 `tool-result` 后紧随 `turn-end` 时二次 `settleOperation` 中止第一次 `readLibrary`，永久锁死方法库写入

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — useOperationQueue 设 settlingRef 延后置空 pendingOperation 并隔离内部 abort 释放 UI，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在方法库 UI 中触发任何写操作（如 `Set Default`、`Save`、`Delete`）时，方法编辑助手按指令在 `tool-result` 后立即输出并结束回合（`turn-end`）。客户端在收到 `tool-result` 后发起异步 `readLibrary` 回读，但在 IPC 未返回前 `turn-end` 到达；`turn-end` 分支再次调用 `settleOperation` 并调用 `nextQueueSignal()` 中止前一次回读请求，导致 `readLibrary` 返回 `read cancelled`，触发 `markOperationUnknown()` 将 `operationUnknown` 置为 `true`。此后即使点击 **Refresh**（`settleOperation(operation, { kind: 'refresh' })`），状态机仍返回 `'unknown'`，导致 `New` / `Save` / `Continue Interview` / `Set Default` / `Clear Default` / `Delete` 全部永久禁用锁死。

## 分诊与授权
- 严重级：P1 — 正常流程（模型遵从 `"写后停止"` 指令在 `tool-result` 后紧接 `turn-end`）即可触发方法库全写按钮永久锁死，刷新按钮亦无法恢复
- 表面 / 边界：`packages/deep-research-pack/src/client/MethodLibraryView.tsx`、`packages/deep-research-pack/src/client/method-library/useOperationQueue.ts`、`packages/deep-research-pack/src/client/workspace-files.ts`、`packages/deep-research-pack/src/lib/method-library/method-library-operation-state.ts` / JSDOM 客户端组件回归边界
- DSH 不变量：fail-loud — 客户端内部竞态中止不应伪装成服务端写状态未知并永久锁死用户入口
- 触及面：none — 客户端队列状态机局部缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染 `MethodLibraryView`，在 `readLibrary` 挂起期间连续派发 `tool-result` 与 `turn-end`。
边界：`client` / JSDOM 组件边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --input-type=module --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs -e '
import { installClientDom } from "./tests/cockpit/client-dom-helpers.mjs"
installClientDom()
import React, { act } from "react"
import { createRoot } from "react-dom/client"
import { MethodLibraryView } from "./packages/deep-research-pack/src/client/MethodLibraryView.tsx"
import { en } from "./packages/deep-research-pack/src/client/locales.ts"

const t = (key, params) => {
  let s = en[key] ?? key
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v))
  return s
}

let libraryText = "## Alpha\n- 找来源: s1\n- 怎么核实: v1\n- 报告怎么写: r1\n- 不承诺: l1\n"
let emitCoachEvent = null
let sentCmd = null
let sentReqId = null
let readCount = 0
const deferredReads = []

const props = {
  sessionId: "sess-1",
  t,
  readLibrary: async (_sid, _path, signal) => {
    readCount += 1
    if (readCount <= 2) return { kind: "ok", text: libraryText }
    return new Promise((resolve) => {
      const onAbort = () => resolve({ kind: "error", detail: "read cancelled" })
      if (signal.aborted) return onAbort()
      signal.addEventListener("abort", onAbort, { once: true })
      deferredReads.push(() => { if (!signal.aborted) resolve({ kind: "ok", text: libraryText }) })
    })
  },
  ensureCoach: async (_sid, draftKey) => ({
    id: `method-coach-${draftKey}`,
    reference: { release() {}, ready: Promise.resolve(), binding: { session: { getSnapshot: () => ({ openState: "open" }) } } },
  }),
  sendCoach: async (_cid, text, reqId) => {
    sentReqId = reqId
    sentCmd = JSON.parse(text.split("\n")[0].slice("【方法库操作】".length))
    return { ok: true }
  },
  watchCoach: async (_cid, signal, onEvent, onReady) => {
    emitCoachEvent = onEvent
    onReady()
    await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }))
  },
  listDir: async () => [],
  readPreview: async () => ({ kind: "absent" }),
}

const container = document.createElement("div")
document.body.appendChild(container)
const root = createRoot(container)
await act(async () => { root.render(React.createElement(MethodLibraryView, props)) })
await act(async () => { await new Promise((r) => setTimeout(r, 20)) })

const setDefaultBtn = [...container.querySelectorAll("button")].find((b) => b.textContent === t("setDefault"))
await act(async () => { setDefaultBtn.click(); await new Promise((r) => setTimeout(r, 20)) })

libraryText = "## Alpha〔默认偏好〕\n- 找来源: s1\n- 怎么核实: v1\n- 报告怎么写: r1\n- 不承诺: l1\n"

await act(async () => {
  emitCoachEvent({ kind: "turn-start", turn: 1 })
  emitCoachEvent({ kind: "user-rpc", requestId: sentReqId })
  emitCoachEvent({ kind: "tool-call", callId: "call-1", turn: 1, name: "method_library_set_default", args: { operationId: sentCmd.operationId, action: "set", name: "Alpha" } })
  emitCoachEvent({ kind: "tool-result", callId: "call-1", failed: false, result: { operationId: sentCmd.operationId, action: "set", name: "Alpha", changed: true, defaults: ["Alpha"] } })
  emitCoachEvent({ kind: "turn-end", turn: 1 })
})

await act(async () => {
  while (deferredReads.length > 0) deferredReads.shift()()
  await new Promise((r) => setTimeout(r, 20))
})

console.log("BUG1 receipt1:", container.querySelector("[role=status]")?.textContent)
console.log("BUG1 newBtn1.disabled:", container.querySelector("[data-method-new]")?.disabled)

const refreshBtn = [...container.querySelectorAll("button")].find((b) => b.textContent === t("refresh"))
await act(async () => {
  refreshBtn.click()
  await new Promise((r) => setTimeout(r, 10))
  while (deferredReads.length > 0) deferredReads.shift()()
  await new Promise((r) => setTimeout(r, 20))
})

console.log("BUG1 receipt2:", container.querySelector("[role=status]")?.textContent)
console.log("BUG1 newBtn2.disabled:", container.querySelector("[data-method-new]")?.disabled)
root.unmount()
'
```

实测输出：
```
BUG1 receipt1: ✕ The current library matches the target, but the original operation cannot be identified; writes remain locked.
BUG1 newBtn1.disabled: true
BUG1 receipt2: ✕ The current library matches the target, but the original operation cannot be identified; writes remain locked.
BUG1 newBtn2.disabled: true
```

## 根因（假设 → 已证）
已证：
1. `MethodLibraryView.tsx`（264–278 行）在收到 `tool-result` 时以 `void settleOperation(pending, { kind: 'tool-result', ... })` 触发异步 `readLibrary`，此时 `pendingOperationRef.current` 仍未清空。
2. 紧随其后的 `turn-end`（模型按 `operation-prompts.ts` 写后停止）在 `MethodLibraryView.tsx:276` 再次调用 `void settleOperation(pending, { kind: 'turn-end' })`。
3. `useOperationQueue.ts:166-203` 中 `settleOperation` 开头无条件调用 `nextQueueSignal()`（执行 `queueControllerRef.current?.abort()`），直接中止第一次 `readLibrary`，使其返回 `read cancelled` 并触发 `markOperationUnknown()`；同时第二次 `turn-end` 在 `callIdObserved: true` 时被 `methodLibrarySettlement`（`method-library-operation-state.ts:76-90`）判为 `'unknown'`。
4. 用户点击 Refresh（`useOperationQueue.ts:486-488`）调用 `settleOperation(operation, { kind: 'refresh' })`，而 `method-library-operation-state.ts:83` 对所有 `refresh` + `callIdObserved: true` 一律返回 `'unknown'`，导致 `operationUnknown` 永久死锁。

## 牵出的失败类
异步 `settleOperation` 对同一次 `operationId` 未做在途去重/合并，`nextQueueSignal()` 粗暴中止前一次未完成回读并将取消错误误判为操作不确定。

## 修法

MethodLibraryView.tsx 与 useOperationQueue.ts 对 in-flight settle 设 settlingRef，避免 turn-end 二次 settle 中止 tool-result 回读且内部 abort 正常解锁按钮。

## 修复判据

tests/cockpit/client/method-library/method-library-queue.spec.mjs BUG-595 红→绿，11/11 PASS。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/MethodLibraryView.tsx",
    "packages/deep-research-pack/src/client/method-library/useOperationQueue.ts",
    "tests/cockpit/client/method-library/method-library-queue.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/method-library/method-library-queue.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-595 MethodLibraryView：tool-result 回读在途期间到达 turn-end 不得中止回读或锁死 UI"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/method-library/method-library-queue.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/method-library-queue.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
