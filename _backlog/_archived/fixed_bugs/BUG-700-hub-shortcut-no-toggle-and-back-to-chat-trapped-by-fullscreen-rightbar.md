---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-700：`Primary+Shift+D` 无法在 Hub 已打开时切换关闭，且从全屏右栏切进 Hub 后点「返回对话」仍被全屏右栏截断遮挡

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `rightbar-nav.ts` 导出 `toggleHub()` 并经 `onBackToChat` 回调退出残留全屏右栏，`index.ts` 将 `deepResearch.hub` 快捷键接入 `toggleHub()`，单测与真实 Chromium 复测全绿。

## 症状

1. `research-shortcuts.ts:7` 明确声明 `deepResearch.hub`（`Primary+Shift+D`）语义为「切换全局研究工作台面板」，但当用户已经位于研究工作台（Hub）面板并再次按 `Cmd+Shift+D` 时，面板完全不会关闭回到对话（`stillOnHub: true`）；
2. 当用户正在全屏精读终稿（`[data-sidebar-right-panel="fullscreen"]`），通过右栏页签右键菜单「打开研究工作台」（`ResearchTabMenuItem`）或 `Cmd+Shift+D` 打开 Hub 后，再点击 Hub 右上角「返回对话（Back to chat）」时，右栏全屏态仍残留为开启状态，导致用户明明点了「返回对话」却再次被全屏右栏完整盖住，无法点击或输入对话 Composer。

## 分诊与授权

- 严重级：P1 — 快捷键切换契约失效 + 「返回对话」主出口被残留全屏右栏劫持，直接阻断用户从工作台返回对话的连贯操作流
- 表面 / 边界：`packages/deep-research-pack/src/client/index.ts`、`rightbar-nav.ts` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：honest navigation & reversible shortcuts · Hub leave-guard integrity
- 授权：用户 2026-12-07 第二轮显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第二轮探索性测试修复批（BUG-693…702）

## 复现

复现状态：稳定 — 真实 Chromium（`task-709` & `task-719` `[SHORTCUT-HUB-TOGGLE]`）100% 复现
边界：② 客户端单测 + ④ 真实 Chromium

1. 打开研究工作台（Hub），按 `Cmd+Shift+D`：面板仍停留在 Hub（未切换回对话）；
2. 在全屏终稿精读台右键「终稿」页签 → 点击「打开研究工作台」→ 在 Hub 点击「返回对话」：页面回到全屏终稿精读台而非对话页，Composer 被 `<div data-rightbar-col="true">` 拦截不可点。

## 根因（已证）

- `packages/deep-research-pack/src/client/index.ts:443` 向 `registerResearchShortcuts` 传入的是单向 `openHub: () => { openHubTab('runs') }`，未检查 `layout.panelInfo` 是否已在 Hub 面板（若已在 Hub 则应走受离场守卫保护的 `backToChat()` 切换关闭）；
- `ResearchHubPanel` 的「返回对话」按钮（`index.ts:379` `backToChat: closePanelUnchecked`）与 `createHubNavControl` 仅调用 `layout.selectPanel(null)`，未在存在残留 `[data-sidebar-right-panel="fullscreen"]` 时退出右栏全屏。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — ① 在 `createHubNavControl` 中提供受离场守卫保护的 `toggleHub()` 供 `Primary+Shift+D` 快捷键消费；② 在 `backToChat` / Hub 显式「返回对话」与 `openHub` 切换路径中，当右栏仍处于全屏态时先退出全屏（`exitRightFullscreenIfActive()`），确保「返回对话」100% 回到可交互对话界面。

## 修法

1. `rightbar-nav.ts`：
   - `createHubNavControl` 新增可选 `onExitFullscreen?: () => void`（或在 `createRightbarNav` 导出 `exitRightFullscreenIfActive`），并在 `createHubNavControl` 返回 `toggleHub()`：当前已在 `hubPanelId` 时调用 `backToChat()`（遵守方法库离场守卫），否则调用 `openHubTab('runs')`；
   - `backToChat` 与 `closePanelUnchecked`（通过 `onBackToChat` 回调）在切回对话时若存在 `[data-sidebar-right-panel="fullscreen"]` 则退出右栏全屏；
2. `index.ts`：将 `registerResearchShortcuts` 的 `openHub` 接到 `toggleHub`，并将 Hub 的 `backToChat` 接到「关闭面板 + 退出残留右栏全屏」；
3. 增补先红后绿的 `BUG-700` 单测，覆盖 `toggleHub`（含离场守卫阻断）与全屏态「返回对话」退全屏。

## 修复判据

1. 新增 `BUG-700` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中：Hub 内按 `Meta+Shift+D` 切回对话；从全屏终稿打开 Hub 再点「返回对话」后直接可见并可点击 Composer；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/rightbar-nav.ts` 为 `createHubNavControl` 新增 `toggleHub()` 与 `{ onBackToChat }` 钩子（在 `backToChat` / `closePanelUnchecked` 触发），`packages/deep-research-pack/src/client/index.ts` 接入 `exitRightFullscreenIfActive` 并将 `deepResearch.hub` 快捷键绑定到 `toggleHub`；在 `tests/cockpit/client/research-bugs-640-656.spec.mjs` 增补永久守卫并在真实 Chromium 验证 `Meta+Shift+KeyD` 同时关闭 Hub 并退出残留全屏右栏。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/rightbar-nav.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-700\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-700：createHubNavControl 必须导出 toggleHub()"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
