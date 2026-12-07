---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-706：左侧栏会话行缺失右键上下文菜单与「复制会话 ID」（DSH 0.2.2 统一右键菜单退化）

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 会话行接入 `onContextMenu` 打开受控 `SidebarRowMenu` 并新增「复制会话 ID」双语操作与诚实提示，单测与真实 Chromium 复测通过。

## 症状

在左侧栏「进行中」「研究报告」「其他对话」任一会话行上点击鼠标右键，不会弹出研究会话操作菜单，而是弹出浏览器默认右键菜单（`menus=0`）；且行操作菜单（`SidebarRowMenu`）也缺少 DSH 0.2.2 原生提供的「复制会话 ID（Copy Session ID）」操作项。

## 分诊与授权

- 严重级：P1 — 桌面端与 Web 端用户习惯直接右键会话行执行重命名/置顶/归档/复制 ID，必须费力悬停找极小的 `…` 按钮，且与 DSH 0.2.2 统一右键菜单体验割裂
- 表面 / 边界：`packages/deep-research-pack/src/client/SidebarBrowserSections.tsx`、`SidebarRowMenu.tsx`、`ResearchSidebarBrowser.tsx`、`locales/` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：对齐 DSH 0.2.2 侧栏会话行右键上下文菜单与会话 ID 复制闭环
- 授权：用户 2026-12-07 显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第三轮探索性测试修复批（BUG-703…713）

## 复现

复现状态：稳定 — `explore-all.mjs` 对会话行执行右键点击 100% 复现 `menus=0`
边界：② 客户端单测 + ④ 真实 Chromium

1. 在左侧栏任一活跃/已交付/其他对话会话行上右键点击；
2. 观察未出现 `[role="menu"]`，浏览器弹出原生右键菜单；
3. 打开行末 `…` 菜单，菜单项中也不包含「复制会话 ID」。

## 根因（已证）

- `SidebarRowMenu.tsx` 将菜单 `open` 状态私有封闭在 `…` 触发器按钮内部，外部会话行无法在 `onContextMenu` 时打开该菜单；
- `SidebarBrowserSections.tsx` 的会话行容器未绑定 `onContextMenu`；
- `SidebarRowMenu.tsx` 的操作项列表未提供 `copy-id` 操作。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 为 `SidebarRowMenu` 支持受控/右键打开（或由行容器统一受控 `menuOpen` 状态并在 `onContextMenu` 拦截 `preventDefault()` 打开同一份 `Menu`），并新增「复制会话 ID」双语操作项（配合 `navigator.clipboard.writeText` 诚实反馈成功/失败 Toast）。

## 修法

1. `SidebarRowMenu.tsx`：
   - 新增可选受控属性 `open?: boolean`、`onOpenChange?: (open: boolean) => void`（兼容无受控调用方）与 `onCopySessionId?: () => void`；
   - 在菜单中添加「复制会话 ID / Copy session ID」项；
2. `SidebarBrowserSections.tsx` & `ResearchSidebarBrowser.tsx`：
   - 维护单个 `contextMenuSessionId: SessionId | null` 状态；
   - 在「进行中」「研究报告」「其他对话」三类会话行绑定 `onContextMenu`（`event.preventDefault(); openContextMenu(item.id)`），点击任一菜单项或关闭时清空；
   - 实现 `copySessionId(id)`，成功/失败均通过 `pushUiNotice` 给出诚实双语提示；
3. 增补中英文文案（`sidebarActionCopyId`、`sidebarCopiedId`、`sidebarCopyIdFailed`）与先红后绿单测。

## 修复判据

1. 新增 `BUG-706` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中右键点击会话行立即弹出 `[role="menu"]` 且包含「复制会话 ID」；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`SidebarRowMenu.tsx` 支持受控 `open`/`onOpenChange` 与 `onCopySessionId` 菜单项；`SidebarBrowserSections.tsx` 为进行中/研究报告/其他对话会话行绑定 `onContextMenu`；`ResearchSidebarBrowser.tsx` 统一管理菜单开关与剪贴板诚实 Toast；补齐双语键与 `tests/cockpit/client/research-sidebar.spec.mjs` 永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/SidebarRowMenu.tsx",
    "packages/deep-research-pack/src/client/SidebarBrowserSections.tsx",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-706\" tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-706：右键会话行必须拦截浏览器原生右键菜单 (false !== true)"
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
