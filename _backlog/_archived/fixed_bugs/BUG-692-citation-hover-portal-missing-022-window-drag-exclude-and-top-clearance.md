---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-692：自定义 Body Portal 浮层 `CitationHoverLayer` 违反 DSH 0.2.2 macOS `window-drag-regions` 契约，顶栏上方交互点击可被拖拽吞噬

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `CitationHoverLayer` 根节点补 `data-window-drag-exclude` 并读取 `--dsh-frame-top-clearance` 顶边安全区，去向：none — 0.2.2 macOS 窗口拖拽安全契约修复，审查：agent（2026-12-07）

## 症状

在 DSH `0.2.2-rc.5` 终稿阅读视图中悬停证据引用芯片（`button[title*="evidence/"]`）弹出 `CitationHoverLayer`（`[data-testid="citation-hover-card"]`）时：
1. 该卡片直接 `createPortal(card, document.body)` 而不经 `Modal`/`MenuSurface`，根节点未声明 `data-window-drag-exclude`；在 macOS Electron 桌面端，当浮层向上翻转压过顶栏 `data-window-drag` 区域时，卡片内的「打开证据卡」按钮与正文选择将被窗口拖拽吞噬；
2. 卡片定位上界硬编码 `8px`（`CitationHoverLayer.tsx`），未读取 DSH `0.2.2` 的 `--dsh-frame-top-clearance`（macOS 48px 窗口控制带），导致向上翻转的浮层直接顶入 macOS 交通灯与窗口顶栏区域。

## 分诊与授权

- 严重级：P1 — 明确违反 DSH `0.2.2-rc.1` 迁移必检项 `window-drag-regions/guide.zh.md`（「使用 `createPortal(..., document.body)` 渲染且不经过 `Modal`/`MenuSurface` 的自定义交互浮层必须加 `data-window-drag-exclude`」），直接导致 macOS 桌面端引用卡按钮不可点
- 表面 / 边界：终稿引用悬停浮层（`packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx`） / ② 组件单测 + ④ 真实 Chromium
- DSH 不变量：window-drag-regions · overlay-top-clearance
- 触及面：none — 对齐 DSH `0.2.2-rc.1` `window-drag-regions` 升级指南与 `overlay-top-margin` 契约
- 授权：用户 2026-12-07 显式授权全自主探索发现、修复并归档本批 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 探索性测试修复批（BUG-687…692）

## 复现

复现状态：稳定 — 真实 Chromium + 组件单测 100% 稳定复现
边界：② 组件单测 + ④ 真实 Chromium

1. 打开已交付研究会话终稿，悬停任一 `evidence/*.md` 引用芯片弹出 `[data-testid="citation-hover-card"]`；
2. 检查 DOM 属性：`card.hasAttribute('data-window-drag-exclude')` 为 `false`，且祖先链无 `data-window-drag-exclude`；
3. 在 `--dsh-frame-top-clearance: 48px` 环境下将引用芯片置于靠近视口顶部位置悬停，卡片 `top` 仍会贴到 `8px`（侵入 `0..48px` 顶栏区）。

## 根因（已证）

- `vendor/dsh/docs/upgrade-guide/v0.2.2-rc.1/window-drag-regions/guide.zh.md` 指出：DSH 0.2.2 改为由各顶栏行通过 `data-window-drag` 声明拖拽区，Electron app-region 按几何而非 z-index 叠加，未走 `Modal`/`MenuSurface` 的 body portal 必须自行标注 `data-window-drag-exclude`；
- 全仓审计 `createPortal`（仅 `CitationHoverLayer.tsx` 与 `method-library/coach.tsx` 两处；`coach.tsx` 挂载在 `shell.overlay` 内且不浮于顶栏之上），`CitationHoverLayer.tsx:317` 是唯一直接 portal 到 `document.body` 的交互浮层且漏标 `data-window-drag-exclude` 及顶栏安全区下界。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `tests/client/` 对 `CitationHoverLayer` 新增回归单测：校验卡片挂有 `data-window-drag-exclude` 且在 `--dsh-frame-top-clearance: 48px` 下定位 `top >= 56`（不侵入顶栏带）。

## 修法

1. 在 `packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx` 的浮层卡片根节点添加 `data-window-drag-exclude` 属性；
2. 在定位计算中读取 `getComputedStyle(document.documentElement).getPropertyValue('--dsh-frame-top-clearance')`，将视口顶边安全下界由硬编码 `8` 提升为 `8 + topClearance`（浏览器无该变量时退化为 `8`）；
3. 在 `tests/client/` 补齐永久回归单测，并在真实 Chromium 中复测验证。

## 修复判据

1. 新增单测在修复前红、修复后绿；
2. 真实 Chromium 悬停引用芯片后 `[data-testid="citation-hover-card"]` 具有 `data-window-drag-exclude` 属性且位于视口安全区内；
3. `pnpm typecheck`、`pnpm lint`、`pnpm verify`、`pnpm test`、`client-load.entry.mjs` 全绿。

## 修复关联

- 落地：在 `packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx` 根节点补 `data-window-drag-exclude`，新增 `readFrameTopClearance()` 读取 `--dsh-frame-top-clearance` 抬高浮卡顶边安全下界；在 `tests/cockpit/client/research-final/final-studio-sub.spec.mjs` 新增先红后绿回归单测并在真实 Chromium 复测通过。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx",
    "tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-692：直接 portal 至 document.body 的浮卡必须挂 data-window-drag-exclude"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/final-studio-sub.spec.mjs"
  }
}
```
