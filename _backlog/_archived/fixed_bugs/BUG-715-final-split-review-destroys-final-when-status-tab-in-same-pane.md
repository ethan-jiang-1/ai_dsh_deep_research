---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-715：同窗格已有「研究状态」时点击「分屏看状态」未能分屏，反而切走销毁「终稿」视图

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `focusOrOpenStatusTab` 对同窗格 `preferNewPane` 先调用 `split()` 迁移到新分屏并关闭原分屏重复项，双视图并存。

## 症状

当同一会话的「研究状态（`research-status`）」与「终稿（`research-final`）」打开在右栏同一个 Pane 内时，用户在终稿工具栏点击「分屏看状态（`finalSplitReview`）」，右侧并未像预期那样拆成左/右双分屏同时展示状态与终稿，而是直接聚焦到原 Pane 的「研究状态」标签，把正在阅读的「终稿」切到后台隐藏。

## 分诊与授权

- 严重级：P1 — 「分屏看状态 / Split review」控件名实不符，在最常见单 Pane 多 tab 场景下无法分屏
- 表面 / 边界：`packages/deep-research-pack/src/client/rightbar-nav.ts`、`startup.ts` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：对齐 `vendor/dsh` `ui-sidebar-right` `SidebarRightController.split()` + `openTab({ paneId, replaceTab })` 真实分屏语义；`openContent` 会先按 pane 对页型页签去重，不会替已有同 Pane 页签分屏
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — Tour 2D `D3_SPLIT_REVIEW_BUG_CHECK` 实测复现
边界：② 客户端单测 + ④ 真实 Chromium

1. 打开一个会话的「研究状态」与「终稿」页签（均位于同一个 docked pane，`tablistsBefore = 3`）；
2. 在「终稿」页签点击「分屏看状态（`preferNewPane: true`）」；
3. 实测 `afterSplitExisting: { tablistsAfter: 2, finalStillVisible: false, statusVisible: true }`——未产生分屏，且终稿不可见。

## 根因（已证）

- `packages/deep-research-pack/src/client/rightbar-nav.ts:217-224` `focusOrOpenStatusTab` 中，一旦 `tabs.find((tab) => tab.kind === RESEARCH_STATUS_TAB_KIND)` 命中 `existing`，即无条件调用 `sidebarRight.focus(existing.id)` 并 `return`，完全忽略 `opts?.preferNewPane === true`；
- 此外，即使跳过早退直接调 `openTab(RESEARCH_STATUS_TAB_KIND, { preferNewPane: true })`，`vendor/dsh/packages/client/ui-sidebar-right/src/client/stores.ts:388-410` 会对页面型页签在当前 active pane 内先命中 `revealed = panePage(...)`，同样跳过 `planSplitPane`。因此必须通过 `sidebarRight.split()` 先建新分屏，再在新分屏打开 `research-status`（替换 seed 引导页）并关闭原 Pane 里的重复 `existing`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `rightbar-nav.ts` `focusOrOpenStatusTab` 为 `opts?.preferNewPane === true && existing !== undefined` 增加真实分屏迁移路径：若 `sidebarRight.split()` 成功建出新分屏（返回值非 `undefined`），将「研究状态」开进新分屏并关闭原分屏重复项；仅当无法再分屏（如已存在双分屏 `existing` 就在兄弟分屏，或宽度/预算不足）时回退聚焦 `existing`。

## 修法

1. `packages/deep-research-pack/src/client/startup.ts`：在 `SidebarRightResourceHost` 接口补充可选方法 `split?: () => unknown` 与 `close?: (tabId: unknown) => void`；
2. `packages/deep-research-pack/src/client/rightbar-nav.ts`：在 `focusOrOpenStatusTab` 处理 `opts?.preferNewPane === true && existing !== undefined`：
   - 记录当前 `tabsIn` id 集合，调 `const newPaneId = sidebarRight.split?.()`；
   - 若 `newPaneId !== undefined`，查找新分屏默认 seed 页签 `seedTab`，调 `sidebarRight.openTab(RESEARCH_STATUS_TAB_KIND, seedTab ? { paneId: newPaneId, replaceTab: seedTab.id } : { paneId: newPaneId })` 并 `sidebarRight.close?.(existing.id)`，按需展开右栏后返回；
   - 若 `newPaneId === undefined`，回退既有 `sidebarRight.focus(existing.id)`；
3. `tests/cockpit/client/research-bugs-640-656.spec.mjs`：新增 `BUG-715` 先红后绿单测并验证双分屏回退分支；并在真实 Chromium 复测 `finalStillVisible: true && statusVisible: true`。

## 修复判据

1. 新增 `BUG-715` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中单分屏已有「研究状态」+「终稿」时点击「分屏看状态」拆成左右双分屏，两者同时可见；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/startup.ts` 为 `SidebarRightResourceHost` 补充可选 `split` 与 `close`；`rightbar-nav.ts` `focusOrOpenStatusTab` 在 `preferNewPane && existing` 时先分屏打开再关闭旧副本；`tests/cockpit/client/research-bugs-640-656.spec.mjs` 增补先红后绿永久守卫；真实 Chromium 复测 `final=true status=true`。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/startup.ts",
    "packages/deep-research-pack/src/client/rightbar-nav.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-715\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-715：单窗格已有研究状态时 preferNewPane 必须先 split，再把研究状态开到新窗格并关闭原窗格旧副本"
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
