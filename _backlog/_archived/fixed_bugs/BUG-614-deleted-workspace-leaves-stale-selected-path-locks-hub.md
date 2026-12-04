---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-614：删除当前筛选工作区后 `selectedWorkspacePath` 滞留死路径且隐藏选择条，永久锁死 `ResearchHubPanel`

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 选中工作区移除或退化单工作区时复位 shared selectedWorkspacePath 且 Hub 自愈，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当用户在侧栏把工作区筛选设为 `/ws/a` 后，若 `/ws/a` 被删除（只剩 `/ws/b` 一个工作区），`ResearchSidebarBrowser`（98–103 行）仅在组件本地计算 `effectiveWorkspaceCwd = null` 以维持侧栏显示，但**从不调用 `onSelectWorkspacePath(null)` 清空共享的 `selectedWorkspacePath` store**。此时由于只剩 1 个工作区，工作区下拉条被隐藏（`pickerStillShown: false`），UI 上已无任何重置入口；而 `ResearchHubPanel` 仍直接读取原始 `selectedWorkspacePath`（`"/ws/a"`），把全部 `/ws/b` 会话过滤为空，将研究工作台的 Runs、Methods、Lenses 全部锁死在「无可用研究会话」（`hubShowsNoSession: true`）。

## 分诊与授权
- 严重级：P1 — 删除一个已选工作区即可无 UI 恢复入口地永久锁死整个 Research Hub（Runs / 方法库 / 透镜与默认配置）
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx`（98–103 行）、`ResearchHubPanel.tsx`（89–116 行） / JSDOM 客户端组件边界
- DSH 不变量：单一状态真值 — 失效工作区筛选值必须在 source store 中自动重置，不得仅在局部渲染层临时兜底
- 触及面：none — 客户端工作区筛选状态同步缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 中在 `ResearchSidebarBrowser` 选中 `Workspace A` 后移除该工作区，再渲染 `ResearchHubPanel`。
边界：`client` / JSDOM 组件边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs -e "
import React from 'react';
import { installClientDom, loadRtl, makeTranslator, flushUi } from './tests/cockpit/client-dom-helpers.mjs';
import { zh } from './packages/deep-research-pack/src/client/locales.ts';
import { registerResearchSidebar } from './packages/deep-research-pack/src/client/research-sidebar-wiring.ts';
import { ResearchSidebarBrowser } from './packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx';
import { ResearchHubPanel } from './packages/deep-research-pack/src/client/ResearchHubPanel.tsx';

installClientDom();
const { render, fireEvent, act, cleanup } = await loadRtl();
const t = makeTranslator(zh);
const registeredSlots = {};
const scoped = {
  layout: { panelInfo: { getSnapshot: () => ({ activePanelId: null }), subscribe: () => () => {} }, toggleSidebar: () => {}, selectPanel: () => {} },
  slots: { entriesOfSlot: () => [], subscribe: () => () => {}, inject: (_n, fn) => fn(), register: (opts, comp) => { registeredSlots[opts.name] = { opts, comp }; return () => {}; } },
  locale: { subscribe: () => () => {} },
  effect: (fn) => fn(), inject: () => {},
  uiWorkspace: { pinSession: async () => {}, unpinSession: async () => {}, archiveSession: async () => {} },
};
const { selectedWorkspacePath } = registerResearchSidebar(scoped, {
  startResearch: () => {}, openSession: () => {}, openSessionFinal: () => {},
  backToChat: () => true, renameSession: async () => {}, sendInstruction: async () => ({ ok: true }), chooseWorkspace: async () => {}, t,
});
const browserInjected = registeredSlots['sidebar.workspaces'].opts.inject();
const sessionsState = {
  ids: ['s-b'],
  byId: { 's-b': { id: 's-b', title: 'Run B', blank: false, cwd: '/ws/b', updatedAt: 200, retainedBy: { mainView: 1 } } },
  projectionsBySession: { 's-b': { values: { researchRun: { schemaVersion: 1, slug: 'run-b', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_run-b/final.md', updatedAt: 200 } } } },
};
let workspacesState = {
  items: [
    { workspaceId: 'ws-a', title: 'Workspace A', path: '/ws/a', sessionIds: [] },
    { workspaceId: 'ws-b', title: 'Workspace B', path: '/ws/b', sessionIds: ['s-b'] },
  ],
  archivedSessionIds: [], pinnedSessionIds: [],
};
const makeBrowserProps = () => ({
  wide: true, expandSidebar: () => {},
  useSessions: (sel) => sel(sessionsState), useWorkspaces: (sel) => sel(workspacesState),
  usePanelInfo: (sel) => sel({ activePanelId: null }),
  ...browserInjected, useSelectedWorkspacePath: (sel) => sel(selectedWorkspacePath.getSnapshot()), t,
});
const view = render(React.createElement(ResearchSidebarBrowser, makeBrowserProps()));
await flushUi(act);
fireEvent.click(view.getByTestId('research-sidebar-ws-picker'));
await flushUi(act);
fireEvent.click(view.getByText('Workspace A'));
await flushUi(act);
const selectedAfterPick = selectedWorkspacePath.getSnapshot();
workspacesState = { items: [{ workspaceId: 'ws-b', title: 'Workspace B', path: '/ws/b', sessionIds: ['s-b'] }], archivedSessionIds: [], pinnedSessionIds: [] };
view.rerender(React.createElement(ResearchSidebarBrowser, makeBrowserProps()));
await flushUi(act);
const pickerStillShown = view.queryByTestId('research-sidebar-ws-picker') !== null;
const selectedAfterDelete = selectedWorkspacePath.getSnapshot();
const hub = render(React.createElement(ResearchHubPanel, {
  t, useSessions: (sel) => sel(sessionsState), useWorkspaces: (sel) => sel(workspacesState),
  runSource: (sid) => ({ list: async () => ({ ok: true, value: sid === 's-b' ? [{ type: 'directory', name: 'drt_run-b' }] : [] }), read: async () => ({ ok: false, reason: 'missing' }) }),
  methodLibrary: {}, openFinal: () => {}, backToChat: () => {}, startResearch: () => {}, selectedWorkspacePath,
}));
await flushUi(act);
console.log('C2:', JSON.stringify({ selectedAfterPick, pickerStillShown, selectedAfterDelete, hubShowsNoSession: hub.container.textContent.includes(zh.hubNoSession), hubShowsRunB: hub.container.textContent.includes('run-b') }));
cleanup();
"
```

实测输出：
```json
{"selectedAfterPick":"/ws/a","pickerStillShown":false,"selectedAfterDelete":"/ws/a","hubShowsNoSession":true,"hubShowsRunB":false}
```

## 根因（假设 → 已证）
已证：`ResearchSidebarBrowser.tsx:98-103` 在 `selectedWorkspacePath` 不在 `workspacesState.items` 或工作区数 ≤ 1 时仅本地算作 `effectiveWorkspaceCwd = null`，未同步回写 `onSelectWorkspacePath(null)`；而 `ResearchHubPanel.tsx:89-116` 直接用未清洗的 `selectedWorkspacePath` 过滤会话。

## 牵出的失败类
局部派生覆盖（local fallback）掩盖了全局筛选 store 的悬空引用，且当 UI 控件条件隐藏时彻底切断用户自救路径。

## 修法

ResearchSidebarBrowser.tsx 加复位 effect，ResearchHubPanel.tsx 在 items 已加载且当前选中失效时自动回落 null。

## 修复判据

tests/cockpit/client/research-sidebar.spec.mjs BUG-614 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/ResearchHubPanel.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError: BUG-614：被删工作区移出后共享 selectedWorkspacePath 必须复位为 null ('/ws/b' !== null)"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
