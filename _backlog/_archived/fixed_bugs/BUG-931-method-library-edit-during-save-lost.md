---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-931：保存 pending 期间表单仍可编辑——verified 结算时 `setDraft(null)` 静默吞掉这段编辑

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `client/method-library/views.tsx:490-537`（name/meta/section 的 input/textarea 都没有 `disabled={sending}` /
`readOnly`；只有 `:557-559` 的按钮按 `sending` 禁用）、`useDraftState.ts:340-353`（updateMeta/updateSection 不看
pending/unknown）、`useOperationQueue.ts:238-249`（verified 的 save 分支无条件 `setMode('read'); setDraft(null)`）。
PoC：`pnpm exec vitest run --config runtime/classics-round3/method-lib/vitest.config.ts -t "C2:"`。

## 症状

编辑 Alpha → 保存（pending，`pendingOperationRef` 已设、sending=true）→ textarea 仍 `disabled===false` → 改成
`EDITED-WHILE-PENDING` → 同轮 tool-call/tool-result 携带匹配 `{operationId,name,action,isDefault,defaults}` →
settle verified → `setMode('read')` + `setDraft(null)` → 编辑器卸载、read 视图显示旧内容。

```text
C2 observed: {"readCalls":3,"textareaGone":true,"editedValuePresent":false,
  "readViewShowsOldSource":true,"readViewShowsOldSummary":true}
```

用户保存后继续打的字既没保存也没提示，直接消失（无回执/无 confirm）。

## 分诊与授权

- 严重级：P2 — 数据丢失，窗口 = 用户点保存后继续输入（无回执）。
- 表面 / 边界：client（method-library/views + useDraftState + useOperationQueue） / ② 行为
- DSH 不变量：fail-loud — 操作期间编辑不得被静默吞掉
- 触及面：pack 公共行为 — 方法库编辑/保存
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `pnpm exec vitest run --config runtime/classics-round3/method-lib/vitest.config.ts -t "C2:"`

边界：② 行为（真实渲染 + 事件流驱动到 verified）

```text
textarea.disabled === false during pending; after settle: textareaGone true; editedValuePresent false
```

## 根因（假设 → 已证）

已证：`sending` 只被拿来禁按钮，没禁输入；`settleOperation` 的 verified 分支不比较发起时 draft/revision 与当前值，
直接清 draft 并切 read。

## 牵出的失败类

- 同机制第 1 次（忙态表单未冻结 + 结算无条件清草稿）｜处置：类修 — pending 期间输入只读；verified 分支比较
  `draftRevision`/`activeDraftKeyRef`，已变则只落「已保存，但当前草稿另有修改」回执，不清 draft。

## 修法

EditorView 输入 `disabled={sending}` 或 `readOnly`；`settleOperation` verified 分支在 draft 已变时不 `setDraft(null)`。

## 修复判据

- pending 期间 textarea.disabled === true（或 readOnly）。
- 若仍可编辑：verified 结算不得丢编辑（提示冲突）。
- 无编辑时正常保存后回 read 视图（负控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/client/method-library/method-library-queue.spec.ts` BUG-931 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/useOperationQueue.ts",
    "packages/deep-research-pack/src/client/method-library/views.tsx",
    "packages/deep-research-pack/src/client/locales/en.ts",
    "packages/deep-research-pack/src/client/locales/zh.ts",
    "tests/cockpit/client/method-library/method-library-queue.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/method-library/method-library-queue.spec.ts -t BUG-931",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/method-library/method-library-queue.spec.ts -t BUG-931",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/method-library-queue.spec.ts"
  }
}
```
