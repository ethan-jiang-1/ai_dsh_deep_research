---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-596：`releaseCoachIfIdle()` 在 `edit`/`new` 模式保留 `MethodCoachPanel` 挂载时清空 `coachId`/`coachReady`，导致保存失败后重试永久卡死 30 秒超时

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — releaseCoachIfIdle(force=false) 在 edit/new 失败仍停留编辑页时保活已挂载教练，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在方法库工作台进入 `edit` 或 `new` 模式（右侧 `MethodCoachPanel` 处于挂载状态）后，若一次「保存到方法库」遇到任何可恢复失败（如 `sendCoach` 临时失败、`failOperation` 或模型拒绝执行返回 `rejected`），UI 虽仍显示可点的 `Save to method library` 按钮，但再次点击保存会立即卡在 `Waiting for Method Editor…` 禁用态长达 30 秒，最终必定报错 `The Method Editor session is not ready.`；用户编辑中的草稿无法再保存。

## 分诊与授权
- 严重级：P1 — 访谈编辑/新建过程中任意一次偶发保存失败都会把当前编辑器会话的保存通道彻底弄坏，后续重试 100% 超时失败
- 表面 / 边界：`packages/deep-research-pack/src/client/method-library/useDraftState.ts`、`useOperationQueue.ts`、`MethodLibraryView.tsx` / JSDOM 客户端组件边界
- DSH 不变量：fail-loud / 状态同步 — 释放或失效 `coachId` 时必须同步驱动 `MethodCoachPanel` 重建/重连，禁止持有已清空句柄却不触发重初始化
- 触及面：none — 客户端方法库草稿与队列状态同步缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染 `MethodLibraryView`，进入 `edit` 模式，首次 `sendCoach` 返回 `{ ok: false }` 后再次点击 Save。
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

const libraryText = "## Alpha\n- 找来源: s1\n- 怎么核实: v1\n- 报告怎么写: r1\n- 不承诺: l1\n"
let ensureCalls = 0, sendCalls = 0, failFirstSend = true
const origSetTimeout = globalThis.setTimeout
const captured30sTimers = []
globalThis.setTimeout = (fn, ms, ...args) => {
  if (ms === 30000) { captured30sTimers.push(fn); return 999999 }
  return origSetTimeout(fn, ms, ...args)
}
const props = {
  sessionId: "sess-1", t,
  readLibrary: async () => ({ kind: "ok", text: libraryText }),
  ensureCoach: async (_sid, draftKey) => { ensureCalls += 1; return { id: `mc-${draftKey}`, reference: { release() {}, ready: Promise.resolve(), binding: { session: { getSnapshot: () => ({ openState: "open" }) } } } } },
  sendCoach: async () => { sendCalls += 1; if (failFirstSend) { failFirstSend = false; return { ok: false, detail: "transient" } } return { ok: true } },
  watchCoach: async (_cid, signal, _onEvent, onReady) => { onReady(); await new Promise((r) => signal.addEventListener("abort", r, { once: true })) },
  listDir: async () => [], readPreview: async () => ({ kind: "absent" }),
}
const c = document.createElement("div"); document.body.appendChild(c); const r = createRoot(c)
await act(async () => { r.render(React.createElement(MethodLibraryView, props)) })
await act(async () => { await new Promise((res) => origSetTimeout(res, 20)) })
const editBtn = [...c.querySelectorAll("button")].find((b) => b.textContent === t("continueInterview"))
await act(async () => { editBtn.click(); await new Promise((res) => origSetTimeout(res, 20)) })
const getSaveBtn = () => [...c.querySelectorAll("button")].find((b) => b.textContent === t("save") || b.textContent === t("saving"))
await act(async () => { getSaveBtn().click(); await new Promise((res) => origSetTimeout(res, 20)) })
await act(async () => { getSaveBtn().click(); await new Promise((res) => origSetTimeout(res, 20)) })
console.log("BUG2 retry:", { ensureCalls, sendCalls, disabled: getSaveBtn()?.disabled, text: getSaveBtn()?.textContent, timers: captured30sTimers.length })
await act(async () => { captured30sTimers[0]?.(); await new Promise((res) => origSetTimeout(res, 20)) })
console.log("BUG2 timeout:", c.querySelector("[role=status]")?.textContent)
globalThis.setTimeout = origSetTimeout
r.unmount()
'
```

实测输出：
```
BUG2 retry: {
  ensureCalls: 1,
  sendCalls: 1,
  disabled: true,
  text: 'Waiting for Method Editor…',
  timers: 1
}
BUG2 timeout: ✕ The Method Editor session is not ready.
```

## 根因（假设 → 已证）
已证：`useOperationQueue.ts` 在 `failOperation`（151–155）、`rejected`（237–247）及 `sent.ok === false`（393–397）路径调用 `releaseCoachIfIdle()`。`useDraftState.ts:145-153` 的 `releaseCoachIfIdle()` 清空了 `coachIdRef.current` / `coachId` 与 `coachReadyRef.current` / `coachReady`，但未改变 `activeDraftKey`、未递增 `coachEpoch`、也未触发重建。`MethodLibraryView.tsx:481-482` 中的 `<MethodCoachPanel key={`${sessionId}:${coachEpoch}:${activeDraftKey}`} />` 维持挂载不动，不会再次执行 `ensureCoach` 或调用 `onCoachReady`；下次点击 Save 时 `runOperation`（262–294 行）看到 `activeCoachId === null` 且 `shouldStartFreshDraftContext` 为 `false`，于是把操作挂进 30 秒等待队列直至超时。

## 牵出的失败类
只清父组件 ref/state、不联动子组件 `key`/epoch 的半吊子重置导致父子生命周期脱节。

## 修法

useDraftState.ts 区分仅切出编辑页的 force 释放与保存失败重试时的保活，不再把已就绪 coachId 置空卡死 30s。

## 修复判据

tests/cockpit/client/method-library/method-library-queue.spec.mjs BUG-596 红→绿，失败后重试保存一次通过。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/useDraftState.ts",
    "packages/deep-research-pack/src/client/method-library/useOperationQueue.ts",
    "tests/cockpit/client/method-library/method-library-queue.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/method-library/method-library-queue.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-596 MethodLibraryView：edit 态保存失败后立即重试 Save 不得卡死在 Waiting for Method Editor"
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
