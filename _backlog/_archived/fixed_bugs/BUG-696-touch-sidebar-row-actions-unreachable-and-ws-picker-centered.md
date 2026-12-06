---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-696：触控移动端（`@media (hover: none)`）左侧栏会话行 `…` 操作菜单完全隐藏不可达，且多工作区切换按钮文字异常居中

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `ResearchSidebarBrowser.module.css` 补齐 `@media (hover: none)` 常显 `.rowActions`（对齐 0.2.2 `ui-workspace` `Rows.module.css`）及 `.wsPickerBtn { text-align: left }`，触控 Chromium 复测可见可点。

## 症状

1. 在触控/移动设备（`@media (hover: none)`，如手机/iPad 浏览器）打开左侧栏抽屉时，每条研究报告/进行中/其他对话行的 `.rowActions`（`…` 菜单按钮与「深挖」快捷胶囊）均为 `display: none`。由于触控设备没有 `:hover`，轻点行会直接打开报告并关闭抽屉，用户**永远无法**在触控端对会话执行置顶、重命名、归档、查看原对话或从其他对话发起深研；
2. 多工作区模式下，左侧栏工作区切换按钮（`全部空间` / `All spaces`）文字居中悬浮在文件夹图标与下拉箭头之间的巨大空白中（`text-align: center` 继承自原生 `<button>`），视觉失衡。

## 分诊与授权

- 严重级：P1 — 触控端会话管理核心功能（重命名、置顶、归档、查看报告原对话）100% 不可达；上游 DSH `0.2.2` `ui-workspace`（`Rows.module.css:340-359`）已通过 `@media (hover: none)` 专门适配触控行操作，而本包接管 `sidebar.workspaces` 后遗漏了该媒体查询
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.module.css` / ② CSS/组件单测 + ④ 移动端触控真实 Chromium
- DSH 不变量：DSH 0.2.2 mobile/touch parity (`Rows.module.css` `@media (hover: none)`)
- 授权：用户 2026-12-07 第二轮显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第二轮探索性测试修复批（BUG-693…702）

## 复现

复现状态：稳定 — Playwright 触控上下文（`hasTouch: true, isMobile: true`, `375×812`）实测 100% 复现（`r2b-mobile-touch-sidebar.png`）
边界：② 客户端单测 + ④ 触控真实 Chromium

1. 以触控设备模拟（`hover: none`）打开应用并展开左侧栏抽屉；
2. 测量交付报告行 `.rowActions`：`getComputedStyle(actions).display === 'none'`，`moreBtnVisible === false`；
3. 测量多工作区切换钮 `[data-testid="research-sidebar-ws-picker"]`：`getComputedStyle(btn).textAlign === 'center'`，`全部空间` 偏右悬浮在空隙正中。

## 根因（已证）

- `packages/deep-research-pack/src/client/ResearchSidebarBrowser.module.css:405-434` 仅在 `:hover`、`:focus-within`、`:has([aria-expanded='true'])` 下将 `.rowActions` 设为 `display: inline-flex`，缺少与上游 `vendor/dsh/packages/client/ui-workspace/src/client/rows/Rows.module.css:340-353` 对齐的 `@media (hover: none)` 常显规则；
- `ResearchSidebarBrowser.module.css:54-70` `.wsPickerBtn` 未声明 `text-align: left`，导致内部 `flex: 1 1 auto` 的 `.wsName` 继承了原生 `<button>` 默认的居中对齐。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `ResearchSidebarBrowser.module.css` 补齐 `@media (hover: none)` 触控显式展示 `.rowActions`（并隐藏 `.rowTime` 防挤占标题）与 `.wsPickerBtn { text-align: left; }`，并在单测与触控 Chromium 中锁定回归。

## 修法

1. 在 `packages/deep-research-pack/src/client/ResearchSidebarBrowser.module.css` 中：
   - `.wsPickerBtn` 添加 `text-align: left;`；
   - 新增 `@media (hover: none)` 块，令 `.itemRow .rowActions, .hitlCard .rowActions, .runningRow .rowActions` 呈 `display: inline-flex`，同时隐藏对应的 `.rowTime` 以保留充足标题空间（与 DSH `ui-workspace` `Rows.module.css:340-353` 同构）；
2. 在 `tests/cockpit/client/research-sidebar.spec.mjs` 新增先红后绿的 `BUG-696` 守卫。

## 修复判据

1. 新增 `BUG-696` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 触控 Chromium（`hasTouch: true`）实测侧栏行 `…` 按钮可见可点、工作区切换钮左对齐；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.module.css` 为 `.wsPickerBtn` 补 `text-align: left`，并在 `@media (hover: none)` 常显 `.rowActions`、隐藏 `.rowTime`；在 `tests/cockpit/client/research-sidebar.spec.mjs` 增补永久守卫，且在触控 Chromium（`hasTouch: true`）复测验证并截图核验。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.module.css",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-696\" tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-696：@media (hover: none) 必须常显 .rowActions 以保证触控端可打开置顶/重命名/归档/查看原对话菜单"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```
