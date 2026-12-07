---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-720：`ResearchSidebarShell` 窄屏抽屉「新研究」按钮因 `100cqw` 与默认态缺 `overflow: hidden` 导致横向溢出（`scrollWidth(226) > clientWidth(188)`）

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `.newResearchLabelMask` 常驻 `overflow: hidden`、`.newResearchContent` 改用 `width: 100%`、`.newResearchShortcut` 改为右侧绝对定位不挤占流宽。

## 症状

在 `390×844` 移动端/窄屏打开左侧栏抽屉（`drawer=true`）时，通用几何审计 `auditDomGeometry` 在 `[data-testid="research-sidebar-shell"]` 内直接失败报错：
`[data-testid="research-sidebar-shell"]>span.<class>_newResearchLabelMask: 横向溢出 scrollWidth(226) > clientWidth(188)`。
在有快捷键展示元素共行时，「新研究」按钮内部的 `.newResearchLabelMask` 发生 38px 水平溢出。

## 分诊与授权

- 严重级：P1 — 真实移动端抽屉主入口控件物理几何溢出，触发 `auditDomGeometry` 红灯
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarShell.module.css`、`checks/smoke/client-load.entry.mjs`、`tests/cockpit/client/research-sidebar.spec.mjs` / ② 单测 + ④ 真实 Chromium（390×844 抽屉）
- DSH 不变量：flex 弹性伸缩容器子项不得写死超出自身弹性宽度的 `100cqw`，且遮罩容器须有 `overflow: hidden` 收口
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — Tour 2C 在 `390×844` 打开左侧抽屉跑 `auditDomGeometry` 100% 复现
边界：④ 真实 Chromium + ② 样式与结构守卫

1. 将视口设为 `390×844` 并点击左上角 `[data-sidebar-opener]` 展开侧栏抽屉；
2. 对 `[data-testid="research-sidebar-shell"]` 运行 `auditDomGeometry`；
3. 实测 `.newResearchLabelMask` `scrollWidth = 226`、`clientWidth = 188`。

## 根因（已证）

- `packages/deep-research-pack/src/client/ResearchSidebarShell.module.css:257-273` 中：
  - `.newResearchLabelMask` 处于 `display: flex` 的 `.newResearch` 按钮内，右侧同级常驻 `.newResearchShortcut`（即便 `opacity: 0` 仍占 38px 文档流宽，将 `.newResearchLabelMask` 压窄为 `188px`）；
  - 其子级 `.newResearchContent` 却设定 `width: 100cqw`（等于外层按钮总宽 `226px`），同时 `.newResearchLabelMask` 仅在 `:is(:hover, :focus-visible)` 下才设置 `overflow: hidden`，导致默认态 `scrollWidth(226) > clientWidth(188)` 横向溢出（连带常规桌面宽屏时文字视觉也微偏左而非绝对居中）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 将 `.newResearchShortcut` 改为绝对定位右缘悬浮（不挤占主标签布局宽），`.newResearchLabelMask` 常驻 `overflow: hidden` 且 `.newResearchContent` 使用 `width: 100%`；同时在 `:is(:hover, :focus-visible)` 保留渐隐遮罩防重影，确保任何宽度下 `scrollWidth === clientWidth` 且静止态图标与文案真居中。

## 修法

1. `packages/deep-research-pack/src/client/ResearchSidebarShell.module.css`：
   - `.newResearchLabelMask` 添加 `overflow: hidden;`；
   - `.newResearchContent` 将 `width: 100cqw` 改为 `width: 100%;`；
   - `.newResearchShortcut` 设 `position: absolute; right: 10px;`（在 `.newResearch` 内垂直居中），`.collapsed .newResearchShortcut` 设为 `display: none`；并在 hover/focus 时配合右侧渐隐 `mask-image`；
2. `checks/smoke/client-load.entry.mjs`（若尚未覆盖 390px 抽屉几何）及 `tests/cockpit/client/research-sidebar.spec.mjs`：补充先红后绿验证，并在真实 Chromium `390×844` 复测 `auditDomGeometry` 全绿。

## 修复判据

1. 新增 `BUG-720` 守卫修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium `390×844` 展开左侧抽屉运行 `auditDomGeometry` 零水平溢出与零可达性错误；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/ResearchSidebarShell.module.css` 收口 `.newResearchLabelMask`、`100%` 宽度与绝对定位 `.newResearchShortcut`（折叠态隐藏），保留 `BUG-645`/`BUG-688` 规则；`tests/cockpit/client/research-sidebar.spec.mjs` 增补先红后绿永久守卫；真实 Chromium `1440×900` 与 `390×844` 通用物理几何审计全绿。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarShell.module.css",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-720\" tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-720：.newResearchLabelMask 必须在默认态常驻 overflow: hidden，不得等 :hover 才裁切"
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
