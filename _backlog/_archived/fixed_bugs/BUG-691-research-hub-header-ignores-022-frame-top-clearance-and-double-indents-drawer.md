---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-691：研究工作台（`ResearchHubPanel`）顶栏未适配 0.2.2 帧安全区：macOS 撞顶栏、移动端抽屉双重左缩进 62–174px

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `hub.module.css` `.header` 对齐 0.2.2 `--dsh-frame-top-clearance` 顶栏安全区并移除水平双重偏移，去向：none — 0.2.2 帧安全区对齐，审查：agent（2026-12-07）

## 症状

升级至 DSH `0.2.2-rc.5` 后，打开全局主面板「研究工作台（`ResearchHubPanel`）」在两种形态下均出现明显布局错位：
1. **macOS 桌面端（`html[data-platform="darwin"]`）**：`header` 顶部 `padding-top` 仅 `14px`（`headerTop: 0`），完全忽略 DSH 0.2.2 在根元素发布的 `--dsh-frame-top-clearance: 48px`，导致 Hub 品牌图标与标题直接撞进 macOS 交通灯与顶部窗口控制带；
2. **窄视口 / 移动端抽屉模式（`<768px`）**：DSH `0.2.2` `AppFrame.module.css:282-284` 已自动给 `.mainPanel[data-global-panel]` 施加 `padding-top: max(0px, calc(48px - var(--dsh-frame-top-clearance, 0px)))`，将整张 Hub 下推至顶栏展开按钮下方（`hubTop: 48px`）；但 `research-hub/hub.module.css:280` 仍在 `@media (max-width: 768px)` 中叠加 `padding-left: calc(14px + var(--dsh-frame-leading-clearance, 0px))`，造成 Web 端 `62px`、macOS 窄窗口高达 `174px` 的多余左侧空白（见实测截屏，标题与「返回对话」按钮整体向右错位，与下方内容左缘脱节）。

## 分诊与授权

- 严重级：P1 — macOS 桌面端顶栏被系统红绿灯遮挡/不可点，移动端及窄窗口 Hub 顶栏大幅错位挤压操作按钮
- 表面 / 边界：研究工作台样式（`packages/deep-research-pack/src/client/research-hub/hub.module.css`） / ② 样式契约单测 + ④ 真实 Chromium
- DSH 不变量：frame-clearance-contract（对齐 0.2.2 `ui-layout` `README.zh.md` 与 `PluginManagerPage` / `TaskManagerPage`）
- 触及面：none — 对齐 DSH 0.2.2 上游全局面板净空契约
- 授权：用户 2026-12-07 显式授权全自主探索发现、修复并归档本批 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 探索性测试修复批（BUG-687…692）

## 复现

复现状态：稳定 — 真实 Chromium 100% 稳定复现
边界：② CSS 契约单测 + ④ 真实 Chromium

1. 打开研究工作台，设置 `<html data-platform="darwin">`：读取 `.header` 计算样式，`paddingTop` 仅为 `14px`（`< 48px` 的 `--dsh-frame-top-clearance`），`header.getBoundingClientRect().top === 0`；
2. 视口缩至 `390×844` 并打开研究工作台：`hub.getBoundingClientRect().top === 48`，但 `header` 的 `paddingLeft` 仍为 `62px`（在 `darwin` 下更高达 `174px`）。

## 根因（已证）

- `vendor/dsh/packages/client/ui-layout/src/client/AppFrame.module.css:101-103, 282-284` 明确规定：全局入口页（`main` 槽位非对话面板）通过顶部 `var(--dsh-frame-top-clearance, 0px)` 避让 macOS 顶部窗口带（48px），在 `<768px` 抽屉模式下 `AppFrame` 自行给 `.mainPanel[data-global-panel]` 补足 `max(0px, calc(48px - var(--dsh-frame-top-clearance, 0px)))`；上游 `PluginManagerPage.module.css:179` 与 `TaskManagerPage.module.css:68` 均采用 `padding-top: calc(... + var(--dsh-frame-top-clearance, 0px))` 而非水平 `--dsh-frame-leading-clearance`；
- `packages/deep-research-pack/src/client/research-hub/hub.module.css:16, 280` 仍沿用旧式水平 `padding-left: calc(... + var(--dsh-frame-leading-clearance, 0px))` 且缺失 `--dsh-frame-top-clearance`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `tests/client/` 新增样式契约测试，锁定 `hub.module.css` `.header` 消费 `--dsh-frame-top-clearance` 且不在 `.header` 叠加 `--dsh-frame-leading-clearance` 造成双重偏移。

## 修法

1. 修改 `packages/deep-research-pack/src/client/research-hub/hub.module.css`：
   - `.header` 改为 `padding: calc(14px + var(--dsh-frame-top-clearance, 0px)) 20px 12px 20px;`；
   - `@media (max-width: 768px)` 中的 `.header` 改为 `padding: calc(12px + var(--dsh-frame-top-clearance, 0px)) 14px 10px 14px;`（`AppFrame` 在 `<768px` 自动补足 `max(0px, calc(48px - var(--dsh-frame-top-clearance, 0px)))`，因此无论 Web 端还是 macOS 桌面端、宽屏还是抽屉，顶部总净空恒为精确 `48px` + 内边距，水平左缘始终与内容区对齐）；
2. 在 `tests/client/` 补齐永久单测并在真实 Chromium `390×844` 与 `data-platform="darwin"` 下双态复测。

## 修复判据

1. 新增样式契约测试在修复前红、修复后绿；
2. 真实 Chromium 实测：`data-platform="darwin"` 下 `header` `paddingTop >= 48px`，`390×844` 下 `header` `paddingLeft === 14px`（无 62px/174px 左偏）；
3. `pnpm verify`、`pnpm test`、`client-load.entry.mjs` 全绿。

## 修复关联

- 落地：修改 `packages/deep-research-pack/src/client/research-hub/hub.module.css` 的桌面与 `@media (max-width: 768px)` 两处 `.header` 规则，改为顶部消费 `var(--dsh-frame-top-clearance, 0px)` 并移除水平 `--dsh-frame-leading-clearance`；在 `tests/cockpit/client/research-hub-panel.spec.mjs` 补永久单测，并在真实 Chromium `390×844`（`padLeft: 14`）与 `data-platform="darwin"`（`darwinPadTop: 60`）实测通过。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-hub/hub.module.css",
    "tests/cockpit/client/research-hub-panel.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-691：.header 必须通过 --dsh-frame-top-clearance 避让 macOS/桌面顶栏"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-hub-panel.spec.mjs"
  }
}
```
