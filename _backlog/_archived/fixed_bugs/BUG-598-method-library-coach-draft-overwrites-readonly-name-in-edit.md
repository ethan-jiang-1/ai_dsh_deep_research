---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-598：`mergeCoachDraft` 在 `edit` 模式下覆盖 `readOnly` 的方法名，导致用户被困在无法保存且无法改回的状态

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — edit 模式设 lockName=true，阻止 coach method-draft 覆盖只读方法名，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
用户从已有方法进入 `edit`（继续访谈）模式后，表单里的「方法名」输入框被设为 `readOnly`（禁止在编辑模式改名）。但访谈过程中只要 Coach 模型返回的 ```` ```method-draft ```` 块把二级标题微调为别的名字（例如 `## Alpha v2`），客户端就会把 `draft.name` 静默覆盖为 `Alpha v2`（而 `draft.currentName` 仍为 `Alpha`）。此时「保存到方法库」按钮仍保持可点击状态，但用户既无法编辑只读的名称输入框改回原名，点击保存又必定被拦截并提示 `The name is fixed while editing; use “New” to save a copy under another name`，只能撤销整轮 Coach 更新。

## 分诊与授权
- 严重级：P1 — 编辑模式下模型只要输出略有不同的方法名，就会把用户锁进只读改不回、保存不让过、编辑成果难落盘的死胡同
- 表面 / 边界：`packages/deep-research-pack/src/client/MethodLibraryView.tsx`、`packages/deep-research-pack/src/lib/method-library/method-draft.ts`、`packages/deep-research-pack/src/client/method-library/views.tsx`、`useOperationQueue.ts` / JSDOM 客户端组件边界
- DSH 不变量：UI `readOnly` 不变量不得被后台草稿合并绕过破坏
- 触及面：none — 客户端方法库草稿合并逻辑缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染 `MethodLibraryView`，进入 `edit` 模式，派发带新标题 `## Alpha v2` 的 `method-draft` 文本。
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
let emitCoachEvent = null, sendCalls = 0
const props = {
  sessionId: "sess-1", t,
  readLibrary: async () => ({ kind: "ok", text: libraryText }),
  ensureCoach: async (_sid, draftKey) => ({ id: `mc-${draftKey}`, reference: { release() {}, ready: Promise.resolve(), binding: { session: { getSnapshot: () => ({ openState: "open" }) } } } }),
  sendCoach: async () => { sendCalls += 1; return { ok: true } },
  watchCoach: async (_cid, signal, onEvent, onReady) => { emitCoachEvent = onEvent; onReady(); await new Promise((r) => signal.addEventListener("abort", r, { once: true })) },
  listDir: async () => [], readPreview: async () => ({ kind: "absent" }),
}
const c = document.createElement("div"); document.body.appendChild(c); const r = createRoot(c)
await act(async () => { r.render(React.createElement(MethodLibraryView, props)) })
await act(async () => { await new Promise((res) => setTimeout(res, 20)) })
const editBtn = [...c.querySelectorAll("button")].find((b) => b.textContent === t("continueInterview"))
await act(async () => { editBtn.click(); await new Promise((res) => setTimeout(res, 20)) })
await act(async () => {
  emitCoachEvent({ kind: "turn-start", turn: 1 })
  emitCoachEvent({ kind: "assistant-text", seq: 1, turn: 1, text: "```method-draft\n## Alpha v2\n- 找来源: s1-improved\n- 怎么核实: v1\n- 报告怎么写: r1\n- 不承诺: l1\n```" })
  emitCoachEvent({ kind: "turn-end", turn: 1 })
})
const formTab = [...c.querySelectorAll("[role=tab]")].find((b) => b.textContent === t("formCheck"))
await act(async () => { formTab.click() })
const nameInput = c.querySelector("[data-field=name] input")
const saveBtn = [...c.querySelectorAll("button")].find((b) => b.textContent === t("save"))
console.log("BUG4 state:", { val: nameInput?.value, readOnly: nameInput?.readOnly, disabled: saveBtn?.disabled })
await act(async () => { saveBtn.click(); await new Promise((res) => setTimeout(res, 20)) })
console.log("BUG4 receipt:", c.querySelector("[role=status]")?.textContent, "sendCalls:", sendCalls)
r.unmount()
'
```

实测输出：
```
BUG4 state: { val: 'Alpha v2', readOnly: true, disabled: false }
BUG4 receipt: ✕ The name is fixed while editing; use “New” to save a copy under another name sendCalls: 0
```

## 根因（假设 → 已证）
已证：`views.tsx:445` 在 `mode === 'edit'` 下将名称框设为 `readOnly`，但 `method-draft.ts:86-104` 的 `mergeCoachDraft` 只检查 `!state.manual.has('name')`，未检查 `mode === 'edit'`（或 `currentName` 锁定），直接把模型草案中的 `name` 覆写进 `draft.name`；随后 `useOperationQueue.ts:423-426` 发现 `draft.name !== draft.currentName` 后拒绝提交保存。

## 牵出的失败类
AI 草案合并未遵循编辑器字段的只读不变量，放任远端模型文本突破前端锁定的标识字段。

## 修法

method-draft.ts 与 MethodLibraryView.tsx 传入 lockName: modeRef.current === "edit"，在编辑态忽略 coach 新名称并保持原名可保存。

## 修复判据

tests/cockpit/client/method-library/method-library-queue.spec.mjs & method-draft.spec.mjs BUG-598 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/method-draft.ts",
    "packages/deep-research-pack/src/client/MethodLibraryView.tsx",
    "tests/cockpit/client/method-library/method-library-queue.spec.mjs",
    "tests/cockpit/lib/method-library/method-draft.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/method-library/method-library-queue.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-598 MethodLibraryView：edit 模式下 coach 输出改名 method-draft 不得覆盖只读方法名并阻断保存"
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
