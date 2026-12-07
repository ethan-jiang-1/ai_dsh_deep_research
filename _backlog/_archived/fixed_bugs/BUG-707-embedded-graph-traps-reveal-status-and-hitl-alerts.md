---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-707：「研究状态」页签停留在内置推理脉络（`subView='graph'`）时，显性化状态导航与 HITL 提醒被困在图视图

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `rightbar-nav.ts` 拆分 `focusOrOpenStatusTab()`，由 `revealStatusTab()` 派发 `{ view: 'overview', seq }`，单测与真实 Chromium 复测通过。

## 症状

当「研究状态（ResearchStatusTab）」处于已挂载状态且用户此前将其内置分段切换到了「推理脉络（`subView='graph'`）」时，后续触发任何 `revealStatusTab()` 入口——包括快捷键 `Primary+Shift+U`、双栏对照时点击终稿工具栏「过程（Process）」、或者实时到来的 **HITL1/HITL2 待拍板自动显性化**——都只会 `focus` 该页签，**不会将 `subView` 切回 `'overview'`**。由于 `StatusRecoveryBanners`（含 HITL 待拍板横幅）与 `FocusHero` 仅渲染在 `subView !== 'graph'` 分支，用户被困在推理脉络视图，完全看不到 HITL 告警与态势总览。

## 分诊与授权

- 严重级：P1 — 实时 HITL 决策提醒、快捷键与跨页签「查看研究状态」导航在图视图下静默失效，导致用户错过拍板入口
- 表面 / 边界：`packages/deep-research-pack/src/client/rightbar-nav.ts`、`ResearchStatusTab.tsx` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：honest navigation & HITL visibility（显性化状态页签必须真落地到态势总览，不能被内部子视图截留）
- 授权：用户 2026-12-07 显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第三轮探索性测试修复批（BUG-703…713）

## 复现

复现状态：稳定 — `explore-part3.mjs` 实测 `inGraph=true stillAfterShortcut=true focusHeroVis=false`
边界：② 客户端单测 + ④ 真实 Chromium

1. 打开绑定研究会话的「研究状态」页签，点击顶部 `[data-testid="status-view-switch"]` 切到「推理脉络」；
2. 保持该页签挂载（单栏停留或与终稿双栏分屏），按 `Meta+Shift+U`（或触发 HITL 显性化 `revealStatusTab()`）；
3. 观察 `[data-testid="status-embedded-graph"]` 依然可见，`[data-testid="research-focus-hero"]` 不可见。

## 根因（已证）

- `packages/deep-research-pack/src/client/rightbar-nav.ts:194-240`：
  - `revealGraphTab()` 发出 `pendingStatusView = { view: 'graph', seq }` 并调用 `revealStatusTab()`；
  - `revealStatusTab()` 本身从未向 `requestedStatusView` 发出 `{ view: 'overview', seq }`，因此已挂载在 `'graph'` 态的 `ResearchStatusTab` 永远收不到切回总览的信号。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `rightbar-nav.ts` 区分底层 `focusOrOpenStatusTab()` 与对外 `revealStatusTab()` / `revealGraphTab()`：调用 `revealStatusTab()` 时同步派发 `{ view: 'overview', seq }` 到 `requestedStatusView`；调用 `revealGraphTab()` 时派发 `{ view: 'graph', nodeId, seq }` 再调用内部 `focusOrOpenStatusTab()`，避免两者相互覆盖。

## 修法

1. `rightbar-nav.ts`：
   - 抽出内部函数 `focusOrOpenStatusTab(expectedSessionId, opts)`；
   - `emitStatusView(view, nodeId?)` 递增 `statusViewSeq`、写入 `pendingStatusView` 并通知订阅者；
   - `revealStatusTab(expectedSessionId, opts)` 先 `emitStatusView('overview')` 再调 `focusOrOpenStatusTab(...)`；
   - `revealGraphTab(nodeId)` 先 `emitStatusView('graph', nodeId)` 再调 `focusOrOpenStatusTab()`；
2. 增补先红后绿单测，覆盖 `revealGraphTab` → `revealStatusTab` 往返及 `ResearchStatusTab` 挂载期响应切回 `overview` 显示 `FocusHero` 与 `HITL` 横幅。

## 修复判据

1. 新增 `BUG-707` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中从「推理脉络」按 `Meta+Shift+U` 立刻切回态势总览（`focusHeroVis=true, stillAfterShortcut=false`）；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/rightbar-nav.ts` 抽出 `emitStatusView()` 与 `focusOrOpenStatusTab()`，确保 `revealStatusTab()` 切回态势总览（不与 `revealGraphTab()` 互盖）；`tests/cockpit/client/research-bugs-640-656.spec.mjs` 增补先红后绿永久守卫；真实 Chromium `Meta+Shift+U` 复测通过。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/rightbar-nav.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-707\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-707：revealStatusTab 必须发出 view=\"overview\" 请求，把已停留在 graph 的状态页签切回态势总览与 HITL 告警区"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
