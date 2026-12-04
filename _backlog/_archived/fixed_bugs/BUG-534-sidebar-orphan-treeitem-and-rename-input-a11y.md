---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-534：左侧栏会话列表使用无 `role="tree"` 父容器的孤立 `role="treeitem"`，且改名弹窗输入框缺少 `aria-label`

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — 参谋台滚动区添加 role="tree" 祖先与分组 role="group"，补全重命名与搜索框 aria-label，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
- 左侧栏所有会话行节点均声明 `role="treeitem"`，但其外层分组 `<section>` 与列表容器均未声明 `role="tree"`，违反 WAI-ARIA TreeView 结构要求（`treeitem` 必须位于 `tree` 或 `group` within `tree` 内）。
- 通过 `⌥⌘G` 或行菜单打开的 `SidebarRenameModal` 中，文本 `<input>` 既无 `aria-label` 也未关联 `<label for>`（屏幕阅读器无法播报输入框用途）。

## 分诊与授权
- 严重级：P2（无障碍角色结构失效 + 弹窗表单控件缺少可访问名称）
- 表面 / 边界：侧栏会话浏览器（`SidebarBrowserSections.tsx`）与改名弹窗（`SidebarRowMenu.tsx`）
- DSH 不变量：ARIA 语义完整性（对照 vendor `RenameSession.tsx:107` 显式提供 `aria-label`）
- 触及面：`packages/deep-research-pack/src/client/SidebarBrowserSections.tsx:162, 190, 233, 291`、`packages/deep-research-pack/src/client/SidebarRowMenu.tsx:154-172`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 实时浏览器 DOM 检查 `explore-e2e.mjs`
边界：无密钥启动 Web UI，检查侧栏 DOM 并按 `Meta+Alt+KeyG` 打开改名弹窗

1. `SidebarBrowserSections.tsx` 在各会话行上放置 `role="treeitem"` 与 `aria-selected`，外层仅有 `<div data-testid="research-sidebar-browser">` 和 `<section>`，不存在任何 `[role="tree"]`。
2. `SidebarRowMenu.tsx` 的 `SidebarRenameModal` 直接渲染 `<input type="text" ... />`，未传 `aria-label` 或 `aria-labelledby`。
3. 实测日志（`task-185` 输出）：
   - `sidebarAriaAndGeom: { "hasBrowser": true, "treeitemCount": 1, "treeitemWithoutTree": 1, ... }`
   - `renameModalViaShortcut: { "dialogCount": 1, "hasInput": true, "inputAriaLabel": null, "inputValue": "联合国安理会五常国家" }`

## 根因（假设 → 已证）
已证：侧栏从扁平按钮改版为会话浏览器时保留了 `role="treeitem"` 属性而未给外层列表补齐 `role="tree"` / `role="group"`；自定义 `SidebarRenameModal` 未对齐 vendor `RenameSession.tsx` 的 `aria-label` 约束。

## 牵出的失败类
- 同机制第 1 次｜处置：顺手核查新 UI 改版引入的其他交互组件（搜索框、确认弹窗、折叠组）的 ARIA 角色配对

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：为列表容器补充 `role="tree"`（并给分组使用 `role="group"` + `aria-labelledby`，或统一切换为合法 `listbox`/`button` 语义）；为改名弹窗 `<input>` 补充 `aria-label={t(...)}`。

## 修复判据
1. DOM 中不存在 `el.closest('[role="tree"]') === null` 的孤立 `[role="treeitem"]` 节点。
2. 改名弹窗 `<input>` 具有非空可访问名称（`aria-label` 或显式关联 `<label>`）。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/SidebarBrowserSections.tsx",
    "packages/deep-research-pack/src/client/SidebarRowMenu.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-534：treeitem (session:s-fallback) 缺少 role=\"tree\" 祖先容器"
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
