---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-618：`MethodLibraryView` 在 `watchCoach` 流断开报错后未复位 `sending` 与 `coachReady`，导致所有写按钮卡死 120 秒

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — MethodLibraryView 在 watchCoach 断流报错立即清理 queued/inFlight pending 与复位状态，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `MethodLibraryView` 发起写操作（已送达 `sendCoach`，操作位于 `pendingOperationRef.current`）期间，若底层 `watchCoach` 流断开抛出异常（如 SSE 连接中断），`MethodLibraryView.tsx:320-326` 的 `.catch` 仅清理了尚未发送的 `queuedOperationRef`，并且仅在 `if (hadQueued)` 时才调用 `setSending(false)`。结果：界面一边显示操作失败回执，一边将 `Save`、`New` 等全部写按钮保持禁用（`Waiting for Method Editor…`）长达 120 秒 `pendingOperation` 超时；同时 `coachReadyRef` 也未置回 `false`，后续重连失效。

## 分诊与授权
- 严重级：P1 — `watchCoach` 断流时明明已报错却把全部编辑保存按钮锁死 2 分钟不可操作
- 表面 / 边界：`packages/deep-research-pack/src/client/MethodLibraryView.tsx`（320–326 行） / JSDOM 客户端组件边界
- DSH 不变量：fail-loud — 监听通道异常退出后必须立刻清理或结算在途 `pendingOperation` 并解除 `sending` 锁定
- 触及面：none — 客户端方法库 `watchCoach` 异常收口遗漏
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染 `MethodLibraryView`，进入 `edit` 模式点击 Save 后使 `watchCoach` Promise reject。
边界：`client` / JSDOM 组件边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --input-type=module --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs -e '
import { installClientDom } from "./tests/cockpit/client-dom-helpers.mjs"
installClientDom()
import React, { act } from "react"
import { createRoot } from "react-dom/client"
import { MethodLibraryView } from "./packages/deep-research-pack/src/client/MethodLibraryView.tsx"
import { en } from "./packages/deep-research-pack/src/client/locales.ts"

const t = (k) => en[k] ?? k
let rejectWatch = null
const c = document.createElement("div"); document.body.appendChild(c); const r = createRoot(c)
await act(async () => {
  r.render(React.createElement(MethodLibraryView, {
    sessionId: "sess-1", t,
    readLibrary: async () => ({ kind: "ok", text: "## Alpha\n- 找来源: s1\n- 怎么核实: v1\n- 报告怎么写: r1\n- 不承诺: l1\n" }),
    ensureCoach: async (_sid, dk) => ({ id: `mc-${dk}`, reference: { release() {}, ready: Promise.resolve(), binding: { session: { getSnapshot: () => ({ openState: "open" }) } } } }),
    sendCoach: async () => ({ ok: true }),
    watchCoach: async (_cid, _sig, _onEvent, onReady) => { onReady(); await new Promise((_res, rej) => { rejectWatch = rej }) },
    listDir: async () => [], readPreview: async () => ({ kind: "absent" }),
  }))
})
await act(async () => { await new Promise((res) => setTimeout(res, 20)) })
const editBtn = [...c.querySelectorAll("button")].find((b) => b.textContent === t("continueInterview"))
await act(async () => { editBtn.click(); await new Promise((res) => setTimeout(res, 20)) })
const getSaveBtn = () => [...c.querySelectorAll("button")].find((b) => b.textContent === t("save") || b.textContent === t("saving"))
await act(async () => { getSaveBtn().click(); await new Promise((res) => setTimeout(res, 20)) })
await act(async () => { rejectWatch(new Error("SSE stream disconnected")); await new Promise((res) => setTimeout(res, 20)) })
console.log("B-R2-2:", { receipt: c.querySelector("[role=status]")?.textContent, saveDisabled: getSaveBtn()?.disabled, saveText: getSaveBtn()?.textContent, newDisabled: c.querySelector("[data-method-new]")?.disabled })
r.unmount(); c.remove()
'
```

实测输出：
```
B-R2-2: {
  receipt: '✕ Method Editor could not complete this operation: {detail}',
  saveDisabled: true,
  saveText: 'Waiting for Method Editor…',
  newDisabled: true
}
```

## 根因（假设 → 已证）
已证：`MethodLibraryView.tsx:320-326` 的 `watchCoach` `.catch` 分支只处理 `queuedOperationRef`（`if (hadQueued) setSending(false)`），漏处理已进入 `pendingOperationRef` 的操作、未复位 `sending` 与 `coachReady`。

## 牵出的失败类
流监听 `.catch` 仅清理队列首部待发项而遗漏已发出待回执的在途状态与就绪标记。

## 修法

MethodLibraryView.tsx watchCoach catch 分支清空队列与 inFlight pending、置 coachRetryRef 与发送/教练就绪态，可立即重连且不无限 remount。

## 修复判据

tests/cockpit/client/method-library/method-library-queue.spec.mjs BUG-618 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/MethodLibraryView.tsx",
    "tests/cockpit/client/method-library/method-library-queue.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/method-library/method-library-queue.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-618 MethodLibraryView：在途 pending 期间 watchCoach 断流报错必须立即解锁按钮并允许重连重试"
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
