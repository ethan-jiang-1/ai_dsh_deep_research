---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-519：侧栏重命名弹窗在中文输入法组合态按 Enter 直接误提交，报错藏在遮罩后且与快捷键弹窗分裂

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — SidebarRenameModal 与同类 DefaultsPanel 受众输入补齐 IME 组合态守卫，重命名失败内显 Modal alert 并经 observeFixedInput 接管快捷键，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

左侧栏新实现的重命名弹窗（`SidebarRenameModal`）存在三处交互缺陷（均已在实机浏览器复现）：

1. **中文/CJK IME 输入法按 Enter 选词/上屏英文时直接误提交并关窗**：在重命名输入框中处于输入法组合态（`isComposing === true`）按 `Enter`，弹窗立即提交未上屏草稿并关闭（实测 `dialogClosedOnComposingEnter: true`，会话直接被改成未完成的草稿名）。
2. **重命名 RPC 失败时错误信息显示在弹窗遮罩背后的侧栏中**：`confirmRename` 在 `.catch()` 中调用 `setNotice(errorDetailOf(error))`，错误渲染在左侧栏主体的 `noticeBar`（被 Modal 遮罩压在后面），弹窗本身停留在打开状态却没有任何失败提示。
3. **同一套界面存在两套不一致的重命名弹窗**：从行菜单点「重命名」弹出 `SidebarRenameModal`（标题「重命名课题」、按钮「保存」），按原生快捷键 `Alt+Meta+G`（`session.rename`）却弹出上游 `ui-workspace` 的 `SessionRenameDialog`（标题「重命名会话」、按钮「重命名」），文案、行为与状态来源完全割裂。

## 分诊与授权

- 严重级：P1 — 中文是默认产品语言（D49），IME 组合态按 Enter 误提交直接影响每一位中文用户的正常重命名操作，且失败时弹窗内无反馈。
- 表面 / 边界：`packages/deep-research-pack/src/client/SidebarRowMenu.tsx`、`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx` / client + 浏览器
- DSH 不变量：fail-loud — 重命名失败时弹窗内静默无报错；未复用上游 `keyboard-composition` / `SessionRenameDialog` 能力
- 触及面：pack 公共行为 — 侧栏重命名交互
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083` 真浏览器复现
边界：client + 浏览器

1. 在左侧栏任意会话行点 `…` →「重命名」，打开「重命名课题」弹窗。
2. 在输入框键入文本并在 `isComposing: true` 状态下触发 `Enter`（中文拼音输入法常见按键）：
   - 观测：弹窗立即关闭并发送 `session/rename`，会话标题被直接覆盖。
3. 打开任意会话后按 `Alt+Meta+G`：
   - 观测：弹出上游「重命名会话」弹窗，与菜单「重命名课题」弹窗外观及按钮文案不一致。

## 根因（假设 → 已证）

已证：
1. [SidebarRowMenu.tsx](../../../packages/deep-research-pack/src/client/SidebarRowMenu.tsx)（L149-151）直接写 `if (event.key === 'Enter') onConfirm()`，缺少 `event.nativeEvent.isComposing || event.keyCode === 229` 守卫（上游 `ui-primitives` 已提供 `keyboard-composition.ts`）。
2. [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)（L224-234）在 `confirmRename` 失败分支只写侧栏级别的 `setNotice(...)`，未把错误状态传入 `SidebarRenameModal` 内部渲染。
3. 上游 `ui-workspace` 保持启用并注册了 `session.rename` 快捷键 + `SessionRenameDialog`，新侧栏另造了一套 `SidebarRenameModal` 而未统一入口。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（排查本包所有输入框 `Enter` 快捷键的 IME 组合态守卫，并优先对齐原生重命名弹窗/错误内显）

## 修法

待定（本轮不改代码）。在 `SidebarRenameModal` 的 `onKeyDown` 守卫 IME `isComposing`（或复用上游 `SessionRenameDialog` 通道）；将重命名错误直接渲染在弹窗内并支持重试/关闭。

## 修复判据

1. 在重命名输入框处于 IME 组合态（`isComposing: true`）按 `Enter` 不触发提交、不关闭弹窗；非组合态按 `Enter` 正常提交。
2. `renameSession` 失败时，弹窗内可见明确 `role="alert"` 错误信息且不留后台孤儿告警。
3. 菜单触发与快捷键触发的重命名行为与文案一致。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/SidebarRowMenu.tsx",
    "packages/deep-research-pack/src/client/useSidebarSessionActions.ts",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-519：IME composition 态按 Enter 误关弹窗，且 RPC 失败未在 dialog alert 呈现"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-sidebar-cockpit-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md)
- 批总卡：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
