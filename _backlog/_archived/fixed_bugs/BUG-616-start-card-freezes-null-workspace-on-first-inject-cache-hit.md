---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-616：`StartCard` 通过 `inject(sessionId)` 一次性缓存 `workspacePath`，异步工作区加载后永不刷新且泄漏跨工作区 `recentRuns`

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — StartCard 订阅 useWorkspaces/useSessions 响应式解析工作区且 targetCwd=null 禁泄 recentRuns，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
DSH `ui-renderer` 的 `sessionInjectCache` 对每个 `(entry, scopeBinding)` 仅调用一次 `inject(sessionId)` 并永久缓存其返回 props。`packages/deep-research-pack/src/client/index.ts:274-293` 在 `inject(sessionId)` 内一次性调用 `boot.workspaceOf(sessionId)` 传入静态 `workspaceTitle` 与 `workspacePath`；当刷新页面或新建会话时，若 `workspaces.list` 尚处于 `phase: 'pending'` 或异步 `workspace.follow` 尚未把新 `sessionId` 写进 `workspace.sessionIds`，`inject` 会把 `workspacePath: null` 永久焊死在 `StartCard` 上。即使 `workspaces` 随后就绪，`StartCard` 仍一直错误提示「请先选择工作区」（`hasValidWorkspace === false`），并且因 `targetCwd === null` 而把其他工作区的历史研究（`recentRuns`）跨工作区泄漏到当前首屏。

## 分诊与授权
- 严重级：P1 — 刷新或新开会话撞上异步加载窗口时，首页永久卡在选择工作区引导态并跨工作区泄漏历史研究列表
- 表面 / 边界：`packages/deep-research-pack/src/client/index.ts`（274–293 行）、`StartCard.tsx`（153, 263–299 行）对比 `vendor/dsh/packages/client/ui-renderer/src/client/scoped-slots.tsx`（163, 178–181 行） / 真实 `SlotRegistry` 装配边界
- DSH 不变量：响应式订阅 — 依赖异步 `workspaces`/`sessions` 状态的 slot 组件必须通过 hook 订阅 store，不得在 `inject()` 静态快照冻结
- 触及面：none — 客户端 `StartCard` 注入与工作区解析静态冻结缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 使用真实 `SlotRegistry` 与 `createSlotRenderer`，先以 `workspaces: pending` 挂载 `StartCard`，再推送 `workspaces: ready`。
边界：`client` / 真实 `ui-renderer` `SlotRegistry` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs -e "
import React from 'react';
globalThis.React = React;
import { Context } from './packages/deep-research-pack/node_modules/@deepseek-ai/cordis/lib/index.js';
import { createSnapshotStore } from './vendor/dsh/packages/client/store/src/index.ts';
import { SlotRegistry } from './vendor/dsh/packages/client/ui-renderer/src/client/registry.ts';
import { createSlotRenderer } from './vendor/dsh/packages/client/ui-renderer/src/client/scoped-slots.tsx';
import { installClientDom, loadRtl, flushUi } from './tests/cockpit/client-dom-helpers.mjs';
import { zh } from './packages/deep-research-pack/src/client/locales.ts';
import { createWorkspaceBoot } from './packages/deep-research-pack/src/client/workspace-boot.ts';
import { StartCard } from './packages/deep-research-pack/src/client/StartCard.tsx';
import { RESEARCH_START_DOCK_SLOT } from './packages/deep-research-pack/src/client/keys.ts';

installClientDom();
const { render, act, cleanup } = await loadRtl();
const ctx = new Context();
const slots = new SlotRegistry(ctx);
slots.install(createSlotRenderer());
const dict = (k) => zh[k] ?? k;
slots.installLocale({ bind: () => dict, getSnapshot: () => ({ revision: 0, locale: 'zh' }), subscribe: () => () => {} });
const workspacesStore = createSnapshotStore({ phase: 'pending', items: [], archivedSessionIds: [], pinnedSessionIds: [] });
const sessionsStore = createSnapshotStore({
  phase: 'ready', ids: ['s-new', 's-other'],
  byId: { 's-new': { id: 's-new', blank: true, cwd: '/ws/one', updatedAt: 200 }, 's-other': { id: 's-other', blank: false, cwd: '/ws/other', title: 'Other WS Run', updatedAt: 100 } },
  projectionsBySession: { 's-other': { values: { researchRun: { schemaVersion: 1, slug: 'other-ws-slug', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_other-ws-slug/final.md', updatedAt: 100 } } } },
});
const sessionStore = createSnapshotStore({ blank: true, promptAttempted: false, running: false, openState: 'open' });
const scopeBinding = createSnapshotStore({ key: 's-new', ctx: {}, props: {}, hooks: { session: sessionStore }, keyedHooks: {} });
const boot = createWorkspaceBoot({
  workspaces: { list: workspacesStore, create: async () => ({ workspaceId: 'ws-1' }) },
  sessions: { list: sessionsStore },
  uiWorkspace: { openSession: () => {}, startSession: () => {}, pickDirectory: async () => null },
  storage: { getItem: () => null, setItem: () => {} },
});
slots.provideRoot({ hooks: { workspaces: workspacesStore, sessions: sessionsStore } });
slots.installScope('session', { current: scopeBinding, bindingSource: () => scopeBinding, renderArea: (_b, props) => props.children });
slots.register({ name: 'root', children: { [RESEARCH_START_DOCK_SLOT]: { kind: 'list', scope: 'session' } } }, ({ renderSlot }) => React.createElement('div', null, renderSlot(RESEARCH_START_DOCK_SLOT, {})));
let injectCallCount = 0;
slots.register({
  name: RESEARCH_START_DOCK_SLOT, id: 'deep-research-start', order: 5, locale: 'deepResearchPack',
  inject: (sessionId) => {
    injectCallCount++;
    const ws = boot.workspaceOf(sessionId);
    return { sessionId, workspaceTitle: ws?.title ?? null, workspacePath: ws?.path ?? null, listDir: async () => [], hasUserMessage: async () => false, chooseWorkspace: boot.chooseWorkspace };
  },
}, StartCard);
const view = render(slots.renderSlot('root', {}));
await flushUi(act);
const promptBefore = view.queryByTestId('deep-research-workspace-prompt') !== null;
const leakedOtherRunBefore = view.container.querySelector('[data-recent-slug=\"other-ws-slug\"]') !== null;
workspacesStore.set({ phase: 'ready', items: [{ workspaceId: 'ws-1', title: 'Workspace One', path: '/ws/one', sessionIds: ['s-new'] }], archivedSessionIds: [], pinnedSessionIds: [] });
await flushUi(act);
const promptAfter = view.queryByTestId('deep-research-workspace-prompt') !== null;
const leakedOtherRunAfter = view.container.querySelector('[data-recent-slug=\"other-ws-slug\"]') !== null;
console.log('C4:', JSON.stringify({ injectCallCount, workspaceOfNow: boot.workspaceOf('s-new'), promptBefore, leakedOtherRunBefore, promptAfter, leakedOtherRunAfter }));
cleanup();
"
```

实测输出：
```json
{"injectCallCount":1,"workspaceOfNow":{"title":"Workspace One","path":"/ws/one"},"promptBefore":true,"leakedOtherRunBefore":true,"promptAfter":true,"leakedOtherRunAfter":true}
```

## 根因（假设 → 已证）
已证：`vendor/dsh` `scoped-slots.tsx:163,178-181` 的 `sessionInjectCache` 对每个会话只求值一次 `inject(sessionId)`；`index.ts:274-293` 在 `inject` 中以同步快照计算 `workspacePath`、`workspaceTitle` 并传死给 `StartCard`，且 `StartCard.tsx` 未订阅 `useWorkspaces` / `sessions.byId[sessionId].cwd`（同时 `targetCwd === null` 时 `recentRuns` 未加工作区隔离）。

## 牵出的失败类
把随异步 store 变化的运行时状态放进 DSH 一次性求值的 `inject()` 静态 props 里，在慢加载窗口永久冻成过期初值。

## 修法

StartCard.tsx 实时结合 workspacesState.items 与 liveSession/sessionRow cwd 覆盖冻结 initial prop，且 targetCwd=null 时返回空 recentRuns。

## 修复判据

tests/cockpit/client/start-card.spec.mjs BUG-616 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/StartCard.tsx",
    "tests/cockpit/client/start-card.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/start-card.spec.mjs",
    "exit": 1,
    "output": "AssertionError: BUG-616：workspacePath 未知时绝不得跳过 cwd 过滤泄漏他区 recentRuns"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/start-card.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/start-card.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
