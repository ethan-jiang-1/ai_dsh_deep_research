---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-719：停留在全局「研究工作台（Research Hub）」时全局快捷键 `Primary+Shift+U`（状态）与 `Primary+Shift+G`（图谱）完全失效

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 新增 `resolveShortcutTargetSessionId`，在 Hub 下触发快捷键先走 `backToChat()` 离场守卫再携带目标会话展开状态/图谱。

## 症状

当用户已选中/保留了一个研究会话，切进全屏主面板「研究工作台（Research Hub）」浏览档案库或方法库后，按下全局快捷键 `Cmd/Ctrl+Shift+U`（打开研究状态）或 `Cmd/Ctrl+Shift+G`（打开推理脉络/图谱），界面既不切回会话打开右栏，也不显示任何提示，两条快捷键在 Hub 内静默死掉。

## 分诊与授权

- 严重级：P1 — 全仓声明为全局快捷键的 `Primary+Shift+U/G` 在主工作台场景彻底失灵且无任何回馈
- 表面 / 边界：`packages/deep-research-pack/src/client/{index.ts,research-shortcuts.ts,rightbar-nav.ts}` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：对齐 `vendor/dsh/packages/client/ui-sidebar-right/src/client/service.ts:218` 契约——主列被全局主面板（`main`）占据时 `sidebarRight.mounted` 为 `undefined`，而非代表工作区无活跃会话
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — Tour 2B `B5_CMD_SHIFT_U_IN_HUB` & `B5_CMD_SHIFT_G_IN_HUB` 在真实 Chromium 实测复现
边界：② 客户端单测 + ④ 真实 Chromium

1. 进入带交付会话的工作区，点击左栏「方法与归档」打开 Research Hub；
2. 按下 `Meta+Shift+U` 或 `Meta+Shift+G`；
3. 实测 `hubStillOpen: true, statusVisible: false, toasts: []`——无切回、无右栏开启、无提示。

## 根因（已证）

- `packages/deep-research-pack/src/client/index.ts:451-454` 将 `hasActiveSession` 绑定为 `scoped.sidebarRight.mounted.getSnapshot() !== undefined`，而 DSH `ui-sidebar-right` 只要 `layout.panelInfo.activePanelId !== null`（正处于 Research Hub 等全局主面板），就会把 `sidebarRight.mounted` 置为 `undefined`；
- 同时，传入 `registerResearchShortcuts` 的 `openStatus` 与 `openGraph` 直接调用 `revealStatusTab()` / `revealGraphTab()`，既未先通过受离场守卫保护的 `backToChat()` 退回会话视图，也未将已知的底层目标会话 `sessionId` 传入等待右栏重挂。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 区分「右栏此刻是否挂载」与「是否存在底层可观察会话（`mounted` → `sessionsController.list` 中 `retainedBy.mainView > 0` → 仍存在于 `byId` 的本地持久 `CURRENT_SESSION_KEY`）」。由 Hub 触发状态/图谱快捷键时先走受脏草稿守卫保护的 `backToChat()`，守卫放行后再带 `expectedSessionId` 打开状态或图谱页签；若守卫拒绝（如方法库有未保存草稿且用户取消离开），安全中止。

## 修法

1. `packages/deep-research-pack/src/client/research-shortcuts.ts`：导出纯解析函数 `resolveShortcutTargetSessionId`；
2. `packages/deep-research-pack/src/client/rightbar-nav.ts`：为 `revealGraphTab(nodeId?, expectedSessionId?)` 透传可选 `expectedSessionId` 给 `focusOrOpenStatusTab`，确保 `backToChat()` 触发异步重挂后也能稳定等到目标会话上屏；
3. `packages/deep-research-pack/src/client/index.ts`（严守 `<= 500` 行）：以 `resolveShortcutTargetSessionId` 驱动 `hasActiveSession`，并在 `openStatus` / `openGraph` 中先调 `backToChat()`（返回 `true` 才继续 `revealStatusTab(sid)` / `revealGraphTab(undefined, sid)`）；
4. `tests/cockpit/client/research-commands-shortcuts.spec.mjs`：增补 `BUG-719` 先红后绿单测，覆盖 Hub 下快捷键放行与脏草稿取消拦截；并在真实 Chromium 复测通过。

## 修复判据

1. 新增 `BUG-719` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 在 Research Hub 中按 `Meta+Shift+U` / `Meta+Shift+G` 可退回会话并展开对应状态/图谱视图，脏草稿确认取消时保持不离开 Hub；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/research-shortcuts.ts` 导出 `resolveShortcutTargetSessionId` 与 `shortcutSessionFromSnapshot`；`rightbar-nav.ts` `revealGraphTab` 透传 `expectedSessionId`；`index.ts` 在 `openStatus`/`openGraph` 先执行 `backToChat()` 守卫再打开对应右栏；`tests/cockpit/client/research-commands-shortcuts.spec.mjs` 与 `browser-plugin.spec.mjs` 增补先红后绿守卫；真实 Chromium `Meta+Shift+U` / `Meta+Shift+G` 退出 Hub 并展开面板复测通过。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-shortcuts.ts",
    "packages/deep-research-pack/src/client/rightbar-nav.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "tests/cockpit/client/browser-plugin.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-719\" tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-719：必须导出 resolveShortcutTargetSessionId ('undefined' !== 'function')"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-commands-shortcuts.spec.mjs"
  }
}
```
