---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-723：`ResearchFinalTab` 与 `ResearchStatusTab` 行内链接/版本切换按钮高度仅 `16–17px`，低于 `18×18px` 最小交互热区导致 `auditDomGeometry` 红灯

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `.linkButton`、`versionBtn` 与 `.retryLink` 统一改 `display: inline-flex; align-items: center` 并设定 `>= 22px` 最小点击热区。

## 症状

在真实 Chromium 对「终稿」与「研究状态」页签运行 `auditDomGeometry` 几何巡检时，以下 3 处包内行内交互按钮因物理高度低于 `GEOMETRY_THRESHOLDS.minInteractiveHeightPx`（`18px`）全部报红：
1. `final-fullscreen-1440`：`FinalToolbar`「过程 →」链接按钮实测 `37×16px < 18×18px`；
2. `brief-studio-1440`：`FinalToolbar` 版本切换按钮 `button[v1]` 实测 `30×17px < 18×18px`；
3. `brief-390`：`FinalStatusBanners` `button[final-endorsement-jump-risk]` 实测 `71×16px < 18×18px`。
（同源类 `.retryLink` 在 `ResearchStatusTab` / `StatusRecoveryBanners` 亦为裸 `padding: 0` `12px` 按钮，存在同等热区过小风险。）

## 分诊与授权

- 严重级：P1 — 触控/精细点击热区违背仓库几何宪法阈值（`< 18×18px`），`auditDomGeometry` 稳定失败
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.module.css`、`research-status/status.module.css`、`checks/smoke/client-load.entry.mjs` / ② 单测 + ④ 真实 Chromium
- DSH 不变量：所有可见可点击按钮在桌面及移动端渲染盒必须满足 `>= 18×18px` 热区阈值
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — Tour 2A & Tour 2D 运行 `auditDomGeometry` 100% 复现
边界：④ 真实 Chromium

1. 打开已交付（含多版本 `v1`/`v2` 与 `endorsementStrip`）报告的终稿页签（1440×900 与 390×844）；
2. 调用 `auditDomGeometry(page, '[data-final-layout]', ...)`；
3. 实测 3 处按钮高度分别为 `16px` / `17px` / `16px`，全部低于 `18px`。

## 根因（已证）

- `packages/deep-research-pack/src/client/ResearchFinalTab.module.css:79-87` `.linkButton` 设置 `padding: 0;` 且未设 `display: inline-flex` 与 `min-height`，被字号行高撑成 `16px` 高；
- `packages/deep-research-pack/src/client/ResearchFinalTab.module.css:705-714` `.versionBtn` 为 `font-size: 11px; padding: 1px 8px;`，总高仅 `17px`；
- `packages/deep-research-pack/src/client/research-status/status.module.css:136-145` `.retryLink` 同样设置 `padding: 0;` `font-size: 12px;` 而未设 `min-height`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 统一检查包内全量自定义 `padding: 0` / 小字号裸按钮样式，为 `.linkButton`、`.versionBtn`、`.retryLink` 增加 `display: inline-flex; align-items: center; min-height`（`22px–24px`），并纳入真浏览器 `auditDomGeometry` 检查面。

## 修法

1. `packages/deep-research-pack/src/client/ResearchFinalTab.module.css`：
   - `.linkButton`：增加 `display: inline-flex; align-items: center; min-height: 24px; padding: 2px 4px; line-height: 1.3;`；
   - `.versionBtn`：增加 `display: inline-flex; align-items: center; justify-content: center; min-height: 22px; min-width: 28px; padding: 2px 8px; line-height: 1.2;`；
2. `packages/deep-research-pack/src/client/research-status/status.module.css`：
   - `.retryLink`：增加 `display: inline-flex; align-items: center; min-height: 22px; padding: 2px 4px; line-height: 1.3;`；
3. `tests/cockpit/client/research-final/final-studio-sub.spec.mjs` 增补热区回归断言，`checks/smoke/client-load.entry.mjs` 补齐终稿态 `auditDomGeometry` 检查，并在真实 Chromium `1440×900` & `390×844` 实测所有控件 `>= 18×18px`。

## 修复判据

1. 新增 `BUG-723` 测试/守卫修复前报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium `1440×900` 与 `390×844` 下对 `[data-final-layout]` 与状态页签执行 `auditDomGeometry`，全部交互控件尺寸 `>= 18×18px`；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/ResearchFinalTab.module.css` 与 `research-status/status.module.css` 收口 `.linkButton`（`min-height: 24px`）、`.versionBtn`（`min-height: 22px; min-width: 28px`）与 `.retryLink`（`min-height: 22px`）及 `inline-flex` 居中；`tests/cockpit/client/research-final/final-studio-sub.spec.mjs` 增补先红后绿守卫；真实 Chromium 44 个可见交互控件零 `< 18×18px`。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchFinalTab.module.css",
    "packages/deep-research-pack/src/client/research-status/status.module.css",
    "tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-723\" tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-723：ResearchFinalTab.module.css .linkButton 必须声明 display: inline-flex 以使 min-height 生效"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/final-studio-sub.spec.mjs"
  }
}
```
