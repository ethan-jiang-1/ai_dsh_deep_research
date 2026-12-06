---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-698：应用内 `BriefView` 16:9 演示模式缺失键盘翻页与退出支持（`ArrowLeft`/`ArrowRight`/`Escape` 完全无响应）

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `BriefView.tsx` 在 16:9 演示态挂载 `keydown` 监听（`ArrowRight`/`PageDown`、`ArrowLeft`/`PageUp`、`Escape`）并对可编辑输入框与活动弹窗让路，单测与真实 Chromium 复测通过。

## 症状

用户在终稿简报视图切换至「16:9 演示」模式后，按键盘 `ArrowRight` / `ArrowLeft` 翻页或按 `Escape` 退回长页简报均无任何响应，必须逐页用鼠标点击顶部「上一页 / 下一页」小按钮。而在同一简报导出独立 HTML（`deck-html.ts:542-547`）时，键盘 `ArrowRight` / `ArrowLeft` / `Escape` 均原生可用，造成应用内与导出态行为割裂。

## 分诊与授权

- 严重级：P1 — 16:9 演示模式面向高管汇报展示，方向键翻页与 `Escape` 退出是最基本的交互预期，缺失会让演示流程卡顿割裂
- 表面 / 边界：`packages/deep-research-pack/src/client/research-final/BriefView.tsx` / ② 组件单测 + ④ 真实 Chromium
- DSH 不变量：consistent keyboard UX · modal/editable isolation
- 授权：用户 2026-12-07 第二轮显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第二轮探索性测试修复批（BUG-693…702）

## 复现

复现状态：稳定 — 真实 Chromium（`mega-probe.mjs` `[BRIEF-SLIDE]`）+ 单测 100% 复现
边界：② 组件单测 + ④ 真实 Chromium

1. 打开含 `brief-v1.json` 的终稿，点击「16:9 演示」（页码 `1 / 5`）；
2. 按 `ArrowRight`：页码仍停留在 `1 / 5`（`counterAfterArrow: "1 / 5"`），点击「下一页」才切到 `2 / 5`；
3. 按 `Escape`：仍停留在 16:9 演示模式。

## 根因（已证）

- `packages/deep-research-pack/src/client/research-final/BriefView.tsx` 仅在按钮 `onClick` 中更新 `slideIndex` 与 `slideMode`，未在 `mode === true` 时挂载 `window` `keydown` 监听器；
- 与同域 `packages/deep-research-pack/src/lib/run/deck-html.ts:542-547` 的键盘翻页/退出能力脱节。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `BriefView.tsx` 中为 `mode === true` 挂载带完整安全守卫（忽略 `defaultPrevented`、组合修饰键、`INPUT`/`TEXTAREA`/`SELECT`/`contentEditable` 及存在 `[aria-modal="true"]` 弹窗时让路）的键盘监听，支持 `ArrowRight`/`PageDown`、`ArrowLeft`/`PageUp` 与 `Escape`。

## 修法

1. 在 `BriefView.tsx` 的 `useEffect` 中（仅 `mode === true` 时生效）监听 `keydown`：
   - 遇到 `event.defaultPrevented`、`metaKey || ctrlKey || altKey`、可编辑目标或存在活动 `[aria-modal="true"]` 时直接让路；
   - `ArrowRight` / `PageDown` → 下一页（钳制到 `totalSlides - 1`）；
   - `ArrowLeft` / `PageUp` → 上一页（钳制到 `0`）；
   - `Escape` → 退出 16:9 演示回到长页简报；
2. 在 `tests/cockpit/client/research-final/brief-view.spec.mjs` 增补先红后绿的 `BUG-698` 守卫（覆盖翻页、退出与输入框/弹窗让路）。

## 修复判据

1. 新增 `BUG-698` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中 `16:9 演示` 按 `ArrowRight` 进 `2 / 5`、`ArrowLeft` 回 `1 / 5`、`Escape` 退回长页简报；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/research-final/BriefView.tsx` 在 `slideMode === true` 时绑定 `window` 级 `keydown` 处理（翻页 + `Escape` 退出），带 `defaultPrevented` / 修饰键 / 可编辑节点 / `[aria-modal="true"]` 守卫；在 `tests/cockpit/client/research-final/brief-view.spec.mjs` 增补永久守卫并在真实 Chromium 验证 `ArrowRight -> 2 / 4`、`ArrowLeft -> 1 / 4`、`Escape -> scroll`。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/BriefView.tsx",
    "tests/cockpit/client/research-final/brief-view.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-698\" tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-698：16:9 演示模式按 ArrowRight 必须翻到第 2 页"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/brief-view.spec.mjs"
  }
}
```
