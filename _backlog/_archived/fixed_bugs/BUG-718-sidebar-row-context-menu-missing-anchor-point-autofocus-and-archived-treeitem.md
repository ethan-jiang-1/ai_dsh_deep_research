---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-718：左侧栏会话行右键上下文菜单缺少 DSH 0.2.2 `anchorPoint` / `autoFocus` 导致键盘导航失效、菜单飞移至行末，且已归档行缺 `treeitem` 语义

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 透传右键坐标给 `<Menu anchorPoint contextual autoFocus />`，已归档行补齐 `role="treeitem"`。

## 症状

在左侧栏参谋台对未悬停会话行点击鼠标右键弹出操作菜单时，同时出现两处 DSH 0.2.2 `Menu` 契约失配，外加已归档行可访问性缺失：
1. 菜单没有跟随鼠标点击坐标弹出，而是固定漂移到行右侧隐藏的「…」按钮边缘（如右键 `(46, 223)`，菜单弹出于 `(110, 230)`）；
2. 弹出菜单未自动聚焦首个菜单项（`focusInMenu: false`，焦点仍停在行 `treeitem` 上），随后按 `ArrowDown` 无法进入菜单移动高亮/焦点，纯键盘菜单操作完全瘫痪；
3. `SidebarBrowserSections.tsx:366` 渲染在 `role="tree"` 容器内的已归档行缺少 `role="treeitem"`、`aria-selected` 与 `tabIndex={0}`，破坏树控件结构一致性与键盘可达性。

## 分诊与授权

- 严重级：P1 — 左栏上下文菜单键盘无障碍/操作完全断裂，且指针定位偏离用户点击点
- 表面 / 边界：`packages/deep-research-pack/src/client/{SidebarBrowserSections.tsx,ResearchSidebarBrowser.tsx,SidebarRowMenu.tsx}` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：对齐 DSH 0.2.2 `Menu` 原语 `anchorPoint` + `contextual` + `autoFocus` 上下文菜单契约，以及 WAI-ARIA `role="tree"` 子项须为 `role="treeitem"` 规则
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — Tour 2B `B1_RIGHTCLICK_ROW0` & `B1_KBD_AND_SWITCH` 在真实 Chromium 实测复现
边界：② 客户端单测 + ④ 真实 Chromium

1. 在左侧栏参谋台找一条未悬停的会话行，在左侧坐标 `(46, 223)` 触发右键点击；
2. 检查弹出菜单位置：`rect.left = 110`（右移至「…」按钮处，且不带 `contextual`）；
3. 检查 `document.activeElement`：`focusInMenu: false, activeRole: "treeitem"`；
4. 按下 `ArrowDown` 键：`inMenu: false`，菜单未获焦响应。

## 根因（已证）

- `packages/deep-research-pack/src/client/SidebarBrowserSections.tsx:135-140` `handleContextMenu` 只传出了 `id`，丢弃了 `event.clientX` / `event.clientY`；
- `packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx:282` 只存 `openMenuSessionId` 布尔 id，没有记录右键坐标；
- `packages/deep-research-pack/src/client/SidebarRowMenu.tsx:94` 调用 DSH `<Menu>` 时未传 `autoFocus`，也未传 `anchorPoint` 与 `contextual`；
- `SidebarBrowserSections.tsx:366` 已归档行 `div` 未声明 `role="treeitem"` / `tabIndex={0}`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 透传右键点击坐标 `{ x: event.clientX, y: event.clientY }` 到状态机（点击行尾「…」按钮保持无坐标锚定按钮），并在 `SidebarRowMenu` 对原生 `<Menu>` 统一开启 `autoFocus`、在有右键坐标时传 `anchorPoint` + `contextual`，同时补齐已归档行 `role="treeitem"` 语义。

## 修法

1. `SidebarBrowserSections.tsx`：`onRowContextMenu` 回调签名增加可选 `{ x, y }` 坐标，在 `handleContextMenu` 传入 `{ x: event.clientX, y: event.clientY }`；为第 366 行已归档行补齐 `role="treeitem"`、`aria-selected={false}`、`tabIndex={0}`；
2. `ResearchSidebarBrowser.tsx`（严守 `<= 500` 行）：将 `openMenuSessionId` 升级为 `{ id, anchorPoint? }`，向 `SidebarRowMenu` 透传 `anchorPoint`（若由右键打开）并在关闭或点击「…」按钮时清掉旧坐标；
3. `SidebarRowMenu.tsx`：新增可选 `anchorPoint`，渲染 `<Menu autoFocus contextual={anchorPoint !== undefined} {...(anchorPoint ? { anchorPoint } : {})} ...>`；
4. `tests/cockpit/client/research-sidebar.spec.mjs`：增补 `BUG-718` 先红后绿单测，验证 `contextmenu` 坐标定位、键盘 `ArrowDown` 在菜单内移动与归档行 `role="treeitem"`；并在真实 Chromium 复测通过。

## 修复判据

1. 新增 `BUG-718` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 右键行后菜单就近坐标弹出、首项自动聚焦、`ArrowDown` 在 `menuitem` 间移动，且 `tree` 内归档行具 `role="treeitem"`；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`SidebarBrowserSections.tsx` 传出右键 `{ x, y }` 坐标并为已归档行补齐 `role="treeitem"`/`aria-selected`/`tabIndex={0}`；`ResearchSidebarBrowser.tsx` 状态记录 `openMenu: { id, point? }`；`SidebarRowMenu.tsx` 接入 `anchorPoint`、`contextual` 与 `autoFocus`；`tests/cockpit/client/research-sidebar.spec.mjs` 增补先红后绿永久守卫；真实 Chromium 右键光标就近弹出、自动聚焦及 `ArrowDown` 键盘移动复测通过。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/SidebarBrowserSections.tsx",
    "packages/deep-research-pack/src/client/SidebarRowMenu.tsx",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-718\" tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-718：role=\"tree\" 内的已归档行必须声明 role=\"treeitem\" (null !== 'treeitem')"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```
