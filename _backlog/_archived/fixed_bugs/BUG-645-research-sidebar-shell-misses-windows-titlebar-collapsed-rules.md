---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-645：`ResearchSidebarShell` 遗漏 `[data-windows-titlebar]` 样式规则，Windows 桌面端收起侧栏后展开钮与「新研究」彻底消失不可点

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 Windows 桌面端（`html[data-windows-titlebar]`）下点击收起侧栏后：
1. `AppFrame` 将 `.sidebarCol` 设为 `width: 0; overflow: hidden`，且 `leadingMounted` 为 `darwin && sidebarCollapsed`（Windows 下为 `false`，不挂载 `shell.leading`）；
2. `ResearchSidebarShell.module.css` 完全缺少上游 `SidebarRoot.module.css` 里的 `:global([data-windows-titlebar])` 固定定位规则（`position: fixed; top: ...; left: 12px / 48px; z-index: 30`）；
3. 结果侧栏切换按钮与「新研究」按钮被锁死在 `0px` 宽的 `overflow: hidden` 列内不可见、不可点击，用户无法用鼠标重新展开侧栏或发起新研究。

## 分诊与授权
- 严重级：P1 — Windows 桌面端收起侧栏后失去展开恢复入口与主 CTA「新研究」
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarShell.module.css`（1–434 行）、`ResearchSidebarShell.tsx`（197–200, 241–334 行） / 真实 Chromium + `data-windows-titlebar` 布局边界
- DSH 不变量：表面替换对等性（替换 `ui-sidebar` 时须完整继承 `SidebarRoot.module.css` 的跨平台桌面窗口标题栏收起态布局）
- 触及面：none — 客户端 CSS 规则迁移遗漏
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium + DSH Web 在 `html` 挂上 `data-windows-titlebar` 后收起侧栏，检查 `.sidebarCol`、toggle 按钮几何与 `elementFromPoint`。
边界：`client` / `ResearchSidebarShell` 真浏览器 Windows 桌面标题栏边界 —
命令：`node --import tsx/esm runtime/smoke-workspace/exp-s4/probe2.mjs`

实测输出：
```json
{
  "sidebarColRect": { "x": 0, "y": 40, "width": 0, "height": 800 },
  "sidebarColOverflow": "hidden",
  "toggleVisibleInViewport": false,
  "hitAtToggleCoords": "HEADER.-VjE5a_header -VjE5a_headerBlank",
  "hitAtTitlebarCoords": "DIV.FGIY2q_frame"
}
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/cordis.patch.yml:34-35` 禁用了 `ui-sidebar` 并由 `ResearchSidebarShell` 替代；`vendor/dsh/packages/client/ui-layout/src/client/AppFrame.tsx:169-170,256` 与 `AppFrame.module.css:58-63` 在 `data-windows-titlebar` 收起态将 `.sidebarCol` 缩为 `width: 0; overflow: hidden` 且不挂载 `shell.leading`，完全依赖 `vendor/dsh/packages/client/ui-sidebar/src/client/SidebarRoot.module.css:45-101` 的 `:global([data-windows-titlebar])` 规则把 `.toggle` 与 `.collapsed .newSession` 固定浮出到标题栏左侧；而 `packages/deep-research-pack/src/client/ResearchSidebarShell.module.css` 未迁入任何 `[data-windows-titlebar]` 规则。

## 牵出的失败类
- 同机制第 1 次｜处置：按 `dev-loop.md` 原生表面替换 Parity 核对 `ui-sidebar` 全量样式与平台规则。

## 修法

把 `ui-sidebar` `SidebarRoot.module.css` 的 `[data-windows-titlebar]` 规则族逐条镜像进 `ResearchSidebarShell.module.css`（`.toggle` / `.collapsed .newResearch` 固定定位到标题栏、`.root.collapsed` 归零、面板区/区域内/页脚隐藏、`--dsh-windows-menu-start`、rail 动画关闭、28px 收起尺寸与面板图标恢复）。


## 修复判据

- `html[data-windows-titlebar]` + 收起侧栏：展开钮与「新研究」在标题栏左上角可见、可点击并能展开侧栏（`elementFromPoint` 命中自身）。
- 负控：非 Windows（无该属性）时规则不命中，几何与现状一致。
- 守卫 = 源码契约（BUG-645 例，逐条规则在场）；真机几何复测欠（批 Note §4）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarShell.module.css",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-645\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "ResearchSidebarShell 缺少 Windows 标题栏对等规则"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-645\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
