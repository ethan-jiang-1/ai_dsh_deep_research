---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-557：`MethodLibraryView` 编辑脏草稿点「我的库」它项并取消确认后，左栏高亮与 `selectedKey` 仍切到目标条目

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — selectMine 回传布尔并在 confirmDiscard 拒绝时阻断 setSelectedKey，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在方法库工作台编辑条目的脏草稿期间，点击左侧「我的库」另一条目并在浏览器的放弃确认框（`window.confirm`）中点击「取消」：
1. 编辑区仍留在原条目（例如 `Alpha Method`）的脏草稿上；
2. 但左栏选中高亮（`aria-current="true"`）与内部 `selectedKey` 已无条件切到刚点击的目标条目（例如 `Beta Method`），造成左栏高亮条目与右栏实际编辑对象失同步。

## 分诊与授权
- 严重级：P1（高频放弃确认交互产生视觉与底层选态分裂；若随后触发读取或取消编辑，选中状态错位）
- 表面 / 边界：`packages/deep-research-pack/src/client/MethodLibraryView.tsx`
- DSH 不变量：取消导航确认（`confirmDiscard() === false`）不得部分提交状态突变
- 触及面：`packages/deep-research-pack/src/client/MethodLibraryView.tsx`（`LibraryRow.onSelect` 回调）
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — RTL 挂载 `MethodLibraryView`（`r2-rtl-probe.mjs` / `r2-lib-and-rtl-2.mjs`）。
前置：加载含两条条目 `Alpha Method`、`Beta Method` 的库，进入 `Alpha Method` 的 `edit` 态并修改 `source` 文本框使其脏，随后让 `window.confirm` 返回 `false` 并点击第二行 `Beta Method`。

实测输出：
```json
{
  "confirmCalls": 1,
  "selectedRowAfterSelectMineCancel": "Beta Method",
  "nameInputValueAfterSelectMineCancel": "Alpha Method",
  "stillInEditorAfterCancelConfirm": true
}
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/MethodLibraryView.tsx` 中 `LibraryRow` 的 `onSelect` 回调先调用 `selectMine(entry)`，随后**无条件**紧接执行 `setSelectedKey(entryKeys.get(entry) ?? null)`；当 `selectMine(entry)` 内部因 `confirmDiscard()` 返回 `false` 而提前返回时，`setSelectedKey` 依然把焦点键切向了新行。

## 牵出的失败类
事件处理器把「带确认门控的状态迁移」拆成 `useDraftState` 回调与父组件 `setSelectedKey` 两步且未回传布尔/阻止继续执行，导致取消确认时副作用泄漏。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：仅在 `selectMine(entry)` 确认切换成功（返回 `true`）时更新 `selectedKey`，或把 `selectedKey` 同步逻辑收口到 `selectMine` 内部。

## 修复判据
1. RTL 用例覆盖「编辑态有未保存修改 → 点我的库另一行 → `window.confirm` 返回 `false`」，断言 `aria-current="true"` 行名与编辑器条目名均保持原条目；
2. 补齐同名条目下的相同取消路径回归断言。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/useDraftState.ts",
    "packages/deep-research-pack/src/client/MethodLibraryView.tsx",
    "tests/cockpit/client/method-library/method-library-views.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/method-library/method-library-views.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-557：取消切换确认时 aria-current 与 selectedKey 被误切到 Beta Method"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/method-library/method-library-views.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/method-library-views.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
