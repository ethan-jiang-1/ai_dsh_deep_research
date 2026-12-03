---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-517：左侧栏会话行 `onKeyDown` 劫持子按钮与 Portal 菜单的 Enter/Space，导致键盘无法打开行菜单且按 Enter 误切会话

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — 四类会话行改用 role=treeitem + aria-selected 且 onKeyActivate 守卫 event.target === event.currentTarget 阻断子按钮键击冒泡，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

在新的左侧栏参谋台（`ResearchSidebarBrowser`）中，用键盘操作行内子控件完全失效：

1. 将焦点移到任意会话行的 `…`（「更多操作」）按钮上按 `Enter` 或 `Space`：**菜单不会打开**（`menuOpened: 0`），反而直接切换并打开了该会话（`unexpectedlyOpenedSession: true`）。
2. 鼠标点开行菜单 `…` 后，用 `ArrowDown` 选中任意菜单项（如「置顶」「重命名」「归档」「阅读简报」「查看原始对话」「发起深度研究」）并按 `Enter`：**菜单项不会执行、菜单保持悬空未关闭**（`renameDialogOpened: 0`），反而切换并打开了该会话（`unexpectedlyOpenedSession: true`）。
3. 「其他对话」行内的「深挖」快捷按钮（`quickChip`）存在同源键盘冒泡问题：聚焦后按 `Enter`/`Space` 被父级行拦截并打开对话而非触发 `promoteSession`。

## 分诊与授权

- 严重级：P1 — 破坏整个侧栏行菜单与快捷操作的键盘无障碍与标准 `Enter`/`Space` 激活流，且造成「按 Enter 选菜单项却静默切换会话、菜单卡住不关」的严重误操作。
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx`、`packages/deep-research-pack/src/client/SidebarRowMenu.tsx` / client + 浏览器
- DSH 不变量：fail-loud — 菜单项收到 Enter 后被父节点静默取消默认 click 且错误执行行切换
- 触及面：pack 公共行为 — 侧栏行及行菜单键盘交互
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083` 真浏览器复现
边界：client + 浏览器

1. 打开「新研究」空白页，悬停「进行中」第 2 行，将焦点移到该行的 `button[aria-label="更多操作"]` 后按 `Enter`：
   - 观测：`[role="menu"]` 数量为 `0`，页面离开空白首屏并打开了该会话。
2. 回到「新研究」空白页，鼠标点击该行 `…` 打开菜单，按两次 `ArrowDown` 聚焦到「重命名」后按 `Enter`：
   - 观测：重命名弹窗未打开（`renameDialogOpened: 0`），菜单未关闭，主区反而切换到了该会话。

## 根因（假设 → 已证）

已证：
- [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx) 的 4 类会话行容器（`hitlCard` / `runningRow` / `delivered itemRow` / `other itemRow`）均为 `<div role="button" tabIndex={0} onKeyDown={(e) => { onKeyActivate(e, ...) }}>`，其中 `onKeyActivate`（L207-209）直接判断 `if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); fn() }`，**既未校验 `event.target === event.currentTarget`，子按钮与 Portal 菜单也未阻断 `onKeyDown` 冒泡**。
- 在 React 中，即使 `<Menu portal>` 通过 `createPortal` 渲染在 `document.body` 下，合成 `onKeyDown` 事件仍沿 React 组件树冒泡至父级 `<div role="button">`；父级调用 `event.preventDefault()` 取消了原生 `<button>` 在 `Enter`/`Space` 下的合成 `click`，导致 `SidebarRowMenu` 的 `onSelect` 与 `…` 按钮的 `onClick` 均被彻底吞掉，而父级 `openChat` / `openReport` 却被错误触发。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（全文件 4 处 `div[role="button"]` 统一守卫 `event.target === event.currentTarget` 或将行主区与右侧操作区拆为兄弟节点，杜绝可交互元素嵌套）

## 修法

待定（本轮不改代码）。将 `onKeyActivate` 限定为仅响应 `event.target === event.currentTarget`（或把行标题主按钮与右侧操作区改为同级兄弟节点，遵循 ARIA 非嵌套交互控件规范）。

## 修复判据

1. 聚焦任意行的 `…` 按钮按 `Enter` / `Space` 正确打开菜单且不切换当前会话。
2. 打开行菜单后用 `ArrowDown` + `Enter` / `Space` 可正常执行「置顶」「重命名」「归档」等全部菜单项且菜单关闭、不误切会话。
3. 聚焦「其他对话」的「深挖」按钮按 `Enter` / `Space` 触发 `promoteSession` 而不被行容器吞掉。
4. 聚焦行本体按 `Enter` / `Space` 仍正常打开对应会话或简报。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/SidebarBrowserSections.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-517：子按钮按下 Enter/Space 冒泡触发父行 openChat 且缺少 aria-selected"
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
