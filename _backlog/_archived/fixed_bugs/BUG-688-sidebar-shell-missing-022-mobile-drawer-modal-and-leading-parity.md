---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-688：研究侧栏薄壳缺失 DSH 0.2.2 响应式抽屉模态、焦点管理与 Web `shell.leading` 对等实现

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 补齐 `ResearchSidebarShell` 0.2.2 `drawer` 模态/焦点还原、Web 单钮 `shell.leading`、关闭抽屉 `Mod+K` 展开、抽屉内快捷键放行与 macOS 玻璃令牌，去向：none — 0.2.2 侧栏对等修复，审查：agent（2026-12-07）

## 症状

升级至 DSH `0.2.2-rc.5` 后，`ui-layout`（`AppFrame`）在窄视口（`<768px` 且非 Windows 标题栏）启用模态抽屉侧栏，向 `sidebar` 槽位传入 `drawer: boolean`，并在 Web 端为 `shell.leading` 仅预留 `48px`（`--dsh-frame-leading-clearance: 48px`）。由于本包禁用原生 `ui-sidebar` 并以 `ResearchSidebarShell` + `ResearchHeaderLeading` 替代，在 `390×844` 真实 Chromium 中实测出现 5 项同源故障：
1. **抽屉模式无模态隔离、按 `Escape` 关不掉抽屉**：`ResearchSidebarShell` 完全忽略 `drawer` prop，未调用 `useModalLayer(column, drawer && !collapsed, toggleSidebar)`，缺少 `role="dialog"` / `aria-modal="true"` / `data-shortcut-modal="sidebar"` / `data-sidebar-toggle` / `data-modal-autofocus` 及关闭后的焦点还原（`focusWithoutRing` → `[data-sidebar-opener]`），导致 `Escape` 无法关闭抽屉、焦点掉回 `BODY`、背景快捷键穿透；
2. **关闭态错渲染 56px 窄轨并卸载列表**：`drawer && collapsed` 时 `wide` 变为 `false`，渲染了 `56px` collapsed rail 并卸载 `ResearchSidebarBrowser`（丢失搜索草稿且滑出闪烁）；
3. **Web 端 `ResearchHeaderLeading` 多画「新研究」按钮超宽重叠**：未按 `document.documentElement.hasAttribute('data-platform')` 收窄 Web 端为单枚展开按钮（且缺少 `data-sidebar-opener`），两枚按钮占 `72px` 超出 `AppFrame` 预留的 `48px`，与会话顶栏区域重叠；
4. **`ResearchSidebarBrowser` 在关闭态抽屉下 `Mod+K` 与归档 Toast「查看已归档」不展开抽屉**：两处条件写死 `if (!wide) expandSidebar()`，但抽屉关闭态保留 `wide = true`（父容器 `inert`），导致 `Mod+K` 无法弹开抽屉并聚焦搜索框；同时 `research-sidebar-wiring.ts:200` 写死 `input.context.modal !== null`，在抽屉挂上 `data-shortcut-modal="sidebar"` 后会误伤抽屉内可用快捷键；
5. **macOS 桌面暗色模式「新研究」按钮 CSS 选择器永不命中**：`ResearchSidebarShell.module.css:240` 写成 `:global([data-platform='darwin']) :global([data-ds-dark-theme]) .newResearch`（带后代空格，但两属性同在 `<html>` 上），导致 macOS 暗色下仍显示刺眼的 `rgba(255, 255, 255, 0.55)`，未采用 0.2.2 语义令牌 `var(--dsw-specific-sidebar-glass-fill)` / `var(--dsw-specific-sidebar-glass-hover)` 且未用 `:where(.root:not([role='dialog']))` 隔离抽屉。

## 分诊与授权

- 严重级：P1 — 破坏所有 `<768px` 窄窗口/移动端侧栏抽屉核心交互（Escape 无法关闭、焦点丢失、顶栏重叠、快捷键失效）与 macOS 桌面暗色视觉对比度
- 表面 / 边界：客户端侧栏壳与装配（`ResearchSidebarShell.tsx`、`ResearchSidebarShell.module.css`、`ResearchSidebarBrowser.tsx`、`research-sidebar-wiring.ts`、中英文文案） / ② 组件单测 + ④ 真实 Chromium 冒烟
- DSH 不变量：surface-replacement parity · a11y / modal-layer discipline
- 触及面：none — 严格对齐 `vendor/dsh/packages/client/ui-sidebar/src/client/{SidebarRoot.tsx,SidebarRoot.module.css,HeaderLeadingControls.tsx}` 0.2.2 契约
- 授权：用户 2026-12-07 显式授权全自主探索发现、修复并归档本批 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 探索性测试修复批（BUG-687…692）

## 复现

复现状态：稳定 — `390×844` Chromium 与 JSDOM 组件单测均 100% 稳定复现
边界：② 组件单测 + ④ 真实浏览器（`390×844`）

1. 将视口切至 `390×844`：
   - 折叠态 `shell.leading` 渲染 2 枚按钮（宽 60px、`right: 72px`），超过 `--dsh-frame-leading-clearance: 48px`，且按钮无 `data-sidebar-opener`；
   - 点击展开抽屉后，`[data-testid="research-sidebar-shell"]` 无 `role="dialog"` / `aria-modal="true"` / `data-shortcut-modal="sidebar"`，`document.activeElement` 为 `BODY`；
   - 按 `Escape` 后抽屉仍打开（`collapsedAfterEscape: false`）。
2. 将 `<html data-platform="darwin" data-ds-dark-theme>` 挂起后读取 `[data-testid="research-sidebar-new"]` 背景色：仍为 `rgba(255, 255, 255, 0.55)`。

## 根因（已证）

- `ResearchSidebarShell` 与 `ResearchHeaderLeading` 基于 DSH `0.2.1` 的 `ui-sidebar` 克隆适配，升级至 `0.2.2` 时未同步 `ui-sidebar` 新增的 `drawer` prop 模态层、焦点还原、Web/Desktop `shell.leading` 分流与 `--dsw-specific-sidebar-glass-fill` 令牌；
- `ResearchSidebarBrowser` 沿用「`!wide` ⟺ 侧栏折叠」旧假设，未适配 0.2.2「关闭抽屉仍保留 `wide = true`」状态；
- `research-sidebar-wiring.ts:200` 未豁免 `input.context.modal === 'sidebar'`（0.2.2 `ui-workspace` 抽屉内快捷键契约）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `tests/client/` 下对 `ResearchSidebarShell`、`ResearchHeaderLeading`、`ResearchSidebarBrowser` 与 `research-sidebar-wiring` 补齐 0.2.2 抽屉模态、Escape 关闭、焦点还原、Web/Desktop `shell.leading` 按钮数、`Mod+K` 展开抽屉、抽屉内快捷键放行以及 macOS 玻璃令牌 CSS 契约的永久回归单测，并在 `client-load.entry.mjs` 或专属浏览器回归中验证 `<768px` 抽屉闭环。

## 修法

1. `ResearchSidebarShell.tsx`：消费 `drawer` prop，按上游 `SidebarRoot.tsx` 补齐 `useModalLayer(column, drawer && !collapsed, toggleSidebar)`、`role={drawer ? 'dialog' : undefined}`、`data-shortcut-modal={drawer ? 'sidebar' : undefined}`、`aria-modal={drawer && !collapsed ? true : undefined}`、`aria-label={drawer ? t('sidebarNavigationAria') : undefined}`、`tabIndex={drawer ? -1 : undefined}`、`data-sidebar-toggle`、`data-modal-autofocus={drawer || undefined}`、`portal={drawer}`、`wide = drawer || (windowsTitlebar ? !collapsed : !collapsed || !settled)`、`!drawer && collapsed && wide && css.fading`、`sidebarFocus` + `useLayoutEffect` 焦点还原（`focusWithoutRing` / `isBehindModal`）；中英双语文案补 `sidebarNavigationAria`；
2. `ResearchHeaderLeading`：为展开按钮补 `data-sidebar-opener`，按 `typeof document !== 'undefined' && document.documentElement.hasAttribute('data-platform')` 仅在 Desktop 端渲染第二枚「新研究」按钮；
3. `ResearchSidebarShell.module.css`：删除含后代空格缺陷的硬编码 `rgb(255 255 255 / ...)` 规则，改用 `:global([data-platform='darwin']) :where(.root:not([role='dialog'])) .newResearch` + `var(--dsw-specific-sidebar-glass-fill)` / `var(--dsw-specific-sidebar-glass-hover)`；
4. `ResearchSidebarBrowser.tsx`：`searchRequestCount` 触发与归档 Toast「查看已归档」无条件调用 `expandSidebar()`（由外层 `if (collapsed) toggleSidebar()` 幂等兜底），并兼容关闭抽屉（`wide === true` 且处于 `[inert]`）展开后的搜索框聚焦；
5. `research-sidebar-wiring.ts`：放宽模态过滤为 `if ((input.context.modal !== null && input.context.modal !== 'sidebar') || input.context.region === 'terminal') return`。

## 修复判据

1. 新增单测覆盖上述 5 点：修复前全红，修复后全绿；
2. 真实 Chromium `390×844` 复测：关闭态 Web `shell.leading` 仅 1 按钮（含 `data-sidebar-opener`、宽 ≤ 48px 无重叠），打开态具 `role="dialog"` / `aria-modal="true"` / `data-shortcut-modal="sidebar"` 且自动聚焦，按 `Escape` 立即关闭抽屉并将焦点还给 `[data-sidebar-opener]`；
3. `pnpm typecheck`、`pnpm lint`、`pnpm verify`、`pnpm test`、`client-load.entry.mjs` 全绿（且 `ResearchSidebarShell.tsx` 保持 `<= 500` 行）。

## 修复关联

- 落地：在 `ResearchSidebarShell.tsx` 完整接入 DSH 0.2.2 `drawer` 模态层（`useModalLayer`、`role="dialog"`、`aria-modal`、`data-shortcut-modal="sidebar"`、`data-sidebar-toggle`、`data-modal-autofocus`、关闭焦点还原与关闭态保留 `wide=true`）；在 `ResearchHeaderLeading` 补 `data-sidebar-opener` 并仅在 Desktop 端渲染第二钮；在 `ResearchSidebarShell.module.css` 升级为 `--dsw-specific-sidebar-glass-fill`/`--dsw-specific-sidebar-glass-hover` 并清除后代空格失效选择器；在 `ResearchSidebarBrowser.tsx` 对搜索与归档 Toast 无条件调 `expandSidebar()`；在 `research-sidebar-wiring.ts` 放行 `modal === 'sidebar'`；并在 `tests/cockpit/client/research-sidebar.spec.mjs` 补永久回归测试，经 `390×844` 真实 Chromium 复测通过。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarShell.tsx",
    "packages/deep-research-pack/src/client/ResearchSidebarShell.module.css",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "tests/cockpit/client-dom-helpers.mjs",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-688：抽屉模式下侧栏必须声明 role=\"dialog\""
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```
