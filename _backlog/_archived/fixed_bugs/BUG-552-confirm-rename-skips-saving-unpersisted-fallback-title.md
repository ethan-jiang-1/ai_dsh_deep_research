---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-552：`useSidebarSessionActions.confirmRename` 在底层无显式标题时确认回退标题直接静默跳过保存

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — BrowserSessionRow 分离 persistedTitle 与展示标题，用户确认未持久化的回退标题时照常调用 renameSession 写盘，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当一条会话底层尚未写入持久化标题（`rawTitle === undefined`，界面显示由 slug/首句派生的回退标题如 `drt_my-slug`），用户按 `⌥⌘G` 打开改名框认可当前的派生名字并直接点确认保存时，`confirmRename()` 因比较 `trimmed === renameTarget.title`（把派生显示名误当成已持久化标题）而直接跳过 `renameSession()` 调用，导致底层依然没有写入正式标题。

## 分诊与授权
- 严重级：P2（用户显式在改名对话框点“确认”认可回退标题，但未落盘保存，后续规则变更/冷对账可能再被改写）
- 表面 / 边界：`packages/deep-research-pack/src/client/useSidebarSessionActions.ts`
- DSH 不变量：显式用户确认行为应忠实落盘
- 触及面：`packages/deep-research-pack/src/client/useSidebarSessionActions.ts:175-207`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — RTL hook 实测（`explore-rtl-probe-2.mjs` `renameFallbackSkipped`）
边界：keyless，构造 `{ id: 's1', title: 'drt_my-slug', rawTitle: undefined }` 调用 `startRename` 后执行 `confirmRename`

实测输出（`explore-rtl-probe-2.mjs`）：
```json
"renameFallbackSkipped": {
  "renameCalls": [],
  "renameTargetAfterConfirm": null
}
```
期望：当 `rawTitle === undefined`（或 `rawTitle !== trimmed`）时，确认动作应调用 `renameSession('s1', 'drt_my-slug')` 固化标题；实际 `renameCalls` 为空。

## 根因（假设 → 已证）
已证：`confirmRename` 将输入框去空格结果与展示标题 `renameTarget.title` 比较（`trimmed === renameTarget.title`）提前返回，而未检查 `renameTarget.rawTitle` 是否为空/缺席。

## 牵出的失败类
- 同机制第 1 次｜处置：同步检查 `SidebarRenameModal` 未在打开/聚焦时全选标题文本与缺少 `aria-label`（`BUG-534`）

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：对比 `(renameTarget.rawTitle ?? '').trim()` 而非派生显示 `title`，仅当持久化标题已等于 `trimmed` 时跳过 RPC。

## 修复判据
1. `rawTitle === undefined` 时确认改名框当前值，会真实调用 `renameSession` 固化标题。
2. 已有持久化 `rawTitle` 且未修改时仍保持幂等不发多余 RPC。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/SidebarBrowserSections.tsx",
    "packages/deep-research-pack/src/client/useSidebarSessionActions.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-552：回退标题 drt_alpha 尚未持久化，不改字保存必须调用 renameSession"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
