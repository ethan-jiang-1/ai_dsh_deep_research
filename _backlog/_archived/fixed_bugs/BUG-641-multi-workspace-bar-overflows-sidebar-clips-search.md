---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-641：多工作区下 `SidebarWorkspaceBar` 撑破 280px 侧栏并把搜索按钮与下拉箭头裁出视口

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在多工作区（`workspaces.length > 1`）场景下，只要当前选中的工作区名称超过约 30 个字符（如普通项目目录名 `project-alpha-market-research-2026`），`SidebarWorkspaceBar` 的 `.wsPickerBtn` 会把整行撑出 280px 侧栏右边界（实测 `pickerRight: 286.89px`），将下拉箭头部分裁掉，并把右侧的「搜索研究与对话」按钮（`research-sidebar-search-toggle`）完全挤到 `[0, 280]` 之外（`left: 290.89px, right: 312.89px`）。由于 `ResearchSidebarShell.module.css` 设置 `overflow-x: hidden`，搜索按钮视觉上彻底消失且鼠标点击命中中栏对话容器而非搜索钮。

## 分诊与授权
- 严重级：P1 — 多工作区模式下核心工作区切换器与侧栏唯一搜索入口被裁出屏幕不可见、不可点
- 表面 / 边界：`packages/deep-research-pack/src/client/SidebarRowMenu.tsx`（301–337 行）、`packages/deep-research-pack/src/client/ResearchSidebarBrowser.module.css`（35–68 行） / 真实 Chromium 客户端交互边界
- DSH 不变量：布局防溢出（侧栏内部 flex 容器必须收缩截断而非把兄弟操作钮挤出 `overflow-x: hidden` 裁切区）
- 触及面：none — 客户端样式与 `Menu` 包装层约束缺失
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium + DSH Web 启动 2 个工作区（其中一个目录名为 `project-alpha-market-research-2026`），1440×900 视口检查 `research-sidebar-ws-picker`、`research-sidebar-search-toggle` 几何坐标与 `document.elementFromPoint`。
边界：`client` / `SidebarWorkspaceBar` 真浏览器边界 —
命令：`node --import tsx/esm runtime/smoke-workspace/exp-s1/explore6.mjs`

实测输出：
```json
{
  "shellRight": 280,
  "pickerRight": 286.890625,
  "searchRect": { "left": 290.890625, "right": 312.890625, "top": 160.5, "bottom": 182.5 },
  "hitAtSearchCenter": { "tag": "DIV", "testid": null, "insideSearchBtn": false }
}
```

## 根因（假设 → 已证）
已证：
1. `packages/deep-research-pack/src/client/SidebarRowMenu.tsx:303-334` 的 `<Menu>` 在 `vendor/dsh/packages/client/ui-primitives/src/Menu.tsx:564` 外层包裹了 `<span className={css.root}>`，调用方未传入约束 `min-width: 0; flex: 1; overflow: hidden` 的 `className`，且 `.wsPickerBtn` 内的文件夹与下拉图标缺少 `flex: none`；
2. `packages/deep-research-pack/src/client/ResearchSidebarBrowser.module.css:35-68` 中 `.wsBar` 缺少 `min-width: 0; max-width: 100%`，`.wsPickerBtn` 缺少 `max-width: 100%; width: 100%`，导致 `.wsName` 的 `text-overflow: ellipsis` 在溢出 280px 侧栏前无法触发收缩。

## 牵出的失败类
- 同机制第 1 次｜处置：检查侧栏其余包含长标题 + 兄弟图标按钮的 flex 行在 `280px` 宽度下的收缩截断。

## 修法

给 `Menu` 的包裹 `<span>` 一个真正的收缩类（`.wsPickerRoot`: `flex:1 1 auto; min-width:0; display:flex`），`.wsPickerBtn` 补 `width:100%; max-width:100%`，`.wsName` 补 `min-width:0`，图标 `flex:none`；`.wsBar` 补 `min-width:0; max-width:100%`。


## 修复判据

- ≥2 工作区、含超长中英文目录名时，工作区名走省略号截断，搜索钮几何仍在 `[0, 280]` 内且可点击（发现期实测 `pickerRight` / `searchRect` 见「复现」节）。
- 负控：单工作区不渲染切换条时不得引入布局回归。
- 守卫 = 源码契约（`tests/cockpit/client/research-bugs-640-656.spec.mjs` 的 BUG-641 例）；真机几何复测欠（见批 Note §4）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.module.css",
    "packages/deep-research-pack/src/client/SidebarRowMenu.tsx",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-641\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "缺少 .wsPickerRoot：Menu 的 <span> 包裹层必须承担收缩约束"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-641\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
