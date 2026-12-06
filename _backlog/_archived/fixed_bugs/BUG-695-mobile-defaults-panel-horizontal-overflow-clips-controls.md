---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-695：移动端与窄视口下 Hub `DefaultsPanel` 横向溢出达 594px（容器仅 317px），右半控件被严重裁切出屏

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 全链补齐 `minmax(0, 1fr)`、`min-width: 0`、`flex-wrap: wrap`、`@container (max-width: 440px)` 单列与 `.audienceGroup > input` 收缩约束，375×812 英文 Chromium 实测 `panelScrollW=317 / panelClientW=317` 零溢出。

## 症状

在 `375×812` 手机视口打开全局工作台「方法与归档 → 研究打法与偏好（Methods & Preferences）」，顶部「项目默认（Project defaults）」卡片内部横向撑开至 `594px`（远超卡片可视宽度 `317px`），导致：
- `Depth` 与 `Recency` 下拉框右侧箭头像与右边框冲出卡片并被屏幕右缘裁掉；
- `Audience` 输入框截断一半；
- `Sources` 胶囊行（`Practitioner` / `Local` / `Auto`）直接冲出屏幕右侧；
- 顶部副标题、`v0` 版本标与底部自动保存提示文字全部移出可视区。

## 分诊与授权

- 严重级：P1 — DSH `0.2.2` 明确把移动端与窄屏可用性列为核心体验回归面；当前 `375px` 下「项目默认」面板几乎一半控件溢出不可操作
- 表面 / 边界：`packages/deep-research-pack/src/client/defaults/defaults.module.css` + `research-hub/hub.module.css` / ② 样式/容器单测 + ④ 375px 真实浏览器实测
- DSH 不变量：responsive mobile layout parity (`< 768px`)
- 授权：用户 2026-12-07 第二轮显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第二轮探索性测试修复批（BUG-693…702）

## 复现

复现状态：稳定 — 375×812 真实 Chromium 截图（`r2b-en-defaults-375.png`）+ 几何测量 100% 复现
边界：② CSS 契约单测 + ④ 375px 真实 Chromium

1. 启动 DSH `0.2.2` Web，切换 `375×812` 视口，打开 Hub → `Methods & Preferences`；
2. 读取 `[data-testid="defaults-panel"]`：`scrollWidth = 594`, `clientWidth = 317`（横向溢出 277px）。

## 根因（已证）

- `hub.module.css:261` `.defaultsSection` 使用 `display: grid` 但未设 `grid-template-columns: minmax(0, 1fr)` 与 `min-width: 0`，子网格按 `min-content` 撑宽；
- `defaults.module.css` 中 `.panel`（`display: grid`）、`.compactGrid`（`@container (max-width: 720px)` 仅写 `1fr` 而非 `minmax(0, 1fr)`）、`.row`（`grid-template-columns: 52px 1fr` 而非 `minmax(0, 1fr)`）全部按 `minmax(auto, 1fr)` 撑破容器；
- `.headerRow` 与 `.footerActions` 缺少 `flex-wrap: wrap`，`.subtitleInline` 缺少 `min-width: 0; flex: 1 1 auto`，`.controlAuthority` 为刚性 `flex: 0 0 128px` 且窄容器下 `52px` 标签列不折行。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 对 `DefaultsPanel` 与 `.defaultsSection` 全链网格与行容器补齐 `minmax(0, 1fr)`、`min-width: 0`、`flex-wrap: wrap` 与窄容器 `@container (max-width: 440px)` 单列折行规则，并在单测与真实 375px 浏览器中锁定零横向溢出。

## 修法

1. `hub.module.css`：`.defaultsSection` 增加 `grid-template-columns: minmax(0, 1fr); min-width: 0; overflow: hidden;`；
2. `defaults.module.css`：
   - `.panel` 与 `.verticalStack` 增加 `grid-template-columns: minmax(0, 1fr); min-width: 0;`；
   - `.compactGrid` `@container (max-width: 720px)` 改为 `grid-template-columns: minmax(0, 1fr)`；
   - `.row` 改为 `grid-template-columns: minmax(52px, auto) minmax(0, 1fr)` 且在 `@container (max-width: 440px)` 折为单列 `minmax(0, 1fr)`（同时 `.subRow` 取消 `padding-left: 60px`）；
   - `.headerRow`、`.footerActions` 增加 `flex-wrap: wrap; min-width: 0;`，`.subtitleInline` 增加 `flex: 1 1 160px; min-width: 0;`；
   - `.controlAuthority` 改为 `flex: 0 1 128px; min-width: 0; max-width: 100%;`，`.controlFixed` / `.controlGrow` / `.audienceGroup` 的 `min-width` 改为 `min(100%, ...)`；
3. 增补先红后绿的 `BUG-695` CSS 契约单测，并用 375px 真实 Chromium 验证 `panel.scrollWidth <= panel.clientWidth + 2`。

## 修复判据

1. 新增 `BUG-695` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 375×812 英文与中文 Chromium 实测 `defaults-panel` 零横向溢出，所有控件完整落在卡片内；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`hub.module.css` 与 `defaults.module.css` 全链将裸 `1fr` 改为 `minmax(0, 1fr)`、补齐 `min-width: 0` / `flex-wrap: wrap`、增加 `@container (max-width: 440px)` 单列断行并收口 `.audienceGroup > input` 原生最小宽度；375×812 英文 Chromium 实测 `scrollWidth=317 === clientWidth=317`（零像素溢出）并人工复核截图。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-hub/hub.module.css",
    "packages/deep-research-pack/src/client/defaults/defaults.module.css",
    "tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-695\" tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-695：.defaultsSection 必须约束 grid-template-columns: minmax(0, 1fr)"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs"
  }
}
```
