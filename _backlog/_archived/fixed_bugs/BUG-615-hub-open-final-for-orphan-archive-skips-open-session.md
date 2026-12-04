---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-615：`ResearchHubPanel` 对无主/归档研究打开终稿时未切换到 `targetSessionId`，导致 `openResourceWhenMounted` 超时丢弃跳转

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — ResearchHubPanel 打开跨工作区 orphan 终稿且 mainView 停留他会话时先调 openSession，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `ResearchHubPanel` 点击打开无绑定 `ownerSessionId` 的研究（如归档目录 `archive/drt_*` 或未打开的孤儿目录）的终稿时，代码将 `targetSessionId` 回退到工作区激活会话 `activeSessionId`（如 `s-a`），但仅在 `if (ownerSessionId !== null)` 时才调用 `openSession(ownerSessionId)`。若此时底层 `mainView` 挂载的会话是另一个会话（如 `s-b`），`backToChat()` 会重新挂载 `s-b`，而 `openFinal(targetSessionId, finalPath)` 却等待 `"s-a"` 挂载，600ms 后超时报错 `Error: sidebarRight: expected session "s-a" did not mount`，终稿彻底打不开。

## 分诊与授权
- 严重级：P1 — 在多工作区/切换过滤后从 Hub 打开归档或无主研究报告必定静默超时失败
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchHubPanel.tsx`（93–117, 305–311 行）、`rightbar-nav.ts`（101–107 行） / JSDOM 客户端组件边界
- DSH 不变量：跨面状态一致 — `openFinal(targetSessionId, ...)` 的目标会话与当前挂载的 `mainView` 会话必须一致（缺则先 `openSession(targetSessionId)`）
- 触及面：none — 客户端 Hub 终稿导航目标同步缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — `mainView` 持有 `s-b`（`/ws/b`），筛选到 `/ws/a` 并在 Hub 点击 `s-a` 的 `archive/drt_old-topic` 终稿打开按钮。
边界：`client` / `ResearchHubPanel` + `rightbar-nav` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs -e "
import React from 'react';
import { installClientDom, loadRtl, makeTranslator, flushUi } from './tests/cockpit/client-dom-helpers.mjs';
import { zh } from './packages/deep-research-pack/src/client/locales.ts';
import { createHubNavControl, createRightbarNav } from './packages/deep-research-pack/src/client/rightbar-nav.ts';
import { ResearchHubPanel } from './packages/deep-research-pack/src/client/ResearchHubPanel.tsx';

installClientDom();
const { render, fireEvent, act, cleanup } = await loadRtl();
const t = makeTranslator(zh);
let activePanelId = 'research-hub', mainViewSession = 's-b';
const mountedListeners = new Set();
const mounted = { getSnapshot: () => (activePanelId === null ? mainViewSession : undefined), subscribe: (fn) => { mountedListeners.add(fn); return () => mountedListeners.delete(fn); } };
const openedResources = [];
const sidebarRight = { mounted, openResource: (addr) => { openedResources.push({ session: mounted.getSnapshot(), addr }); }, isExpanded: () => false, toggleExpanded: () => {} };
const layout = { selectPanel: (id) => { activePanelId = id; for (const fn of mountedListeners) fn(); }, panelInfo: { getSnapshot: () => ({ activePanelId }) } };
const uiWorkspace = { openSession: (sid) => { mainViewSession = sid; for (const fn of mountedListeners) fn(); } };
const { backToChat } = createHubNavControl(layout, 'research-hub');
const nav = createRightbarNav(sidebarRight, uiWorkspace, backToChat);
const sessionsState = {
  ids: ['s-a', 's-b'],
  byId: {
    's-a': { id: 's-a', title: 'Session A', blank: false, cwd: '/ws/a', updatedAt: 100, retainedBy: {} },
    's-b': { id: 's-b', title: 'Session B', blank: false, cwd: '/ws/b', updatedAt: 200, retainedBy: { mainView: 1 } },
  },
  projectionsBySession: {},
};
const origErr = console.error; const errors = [];
console.error = (...args) => { errors.push(args.join(' ')); };
const hub = render(React.createElement(ResearchHubPanel, {
  t, useSessions: (sel) => sel(sessionsState),
  runSource: (sid) => ({
    list: async (dir) => {
      if (sid === 's-a' && dir === 'archive') return { ok: true, value: [{ type: 'directory', name: 'drt_old-topic' }] };
      if (sid === 's-a' && dir === 'archive/drt_old-topic') return { ok: true, value: [{ type: 'file', name: 'final.md' }] };
      return { ok: false, reason: 'missing' };
    },
    read: async () => ({ ok: false, reason: 'missing' }),
  }),
  methodLibrary: {}, openSession: nav.openSession, openStatus: nav.revealStatusTab, openFinal: nav.openFinal,
  backToChat, startResearch: () => {}, selectedWorkspacePath: { getSnapshot: () => '/ws/a', subscribe: () => () => {} },
}));
await flushUi(act);
fireEvent.click(hub.getByTestId('hub-open-final'));
await new Promise((r) => setTimeout(r, 750));
console.error = origErr;
console.log('C3:', JSON.stringify({ activePanelIdAfterClick: activePanelId, mountedSessionAfterClick: mounted.getSnapshot(), openedResources, errors }));
nav.dispose(); cleanup();
"
```

实测输出：
```json
{"activePanelIdAfterClick":null,"mountedSessionAfterClick":"s-b","openedResources":[],"errors":["[research-final] openResource 失败 Error: sidebarRight: expected session \"s-a\" did not mount"]}
```

## 根因（假设 → 已证）
已证：`ResearchHubPanel.tsx:305-311` 对无 `ownerSessionId` 的项采用 `targetSessionId = activeSessionId` 后，仅当 `ownerSessionId !== null` 才调用 `openSession`，导致未切换到 `targetSessionId` 即执行 `openFinal(targetSessionId, finalPath)`。

## 牵出的失败类
回退计算出的 `targetSessionId` 与前置 `openSession` 条件分支（`ownerSessionId !== null`）使用不同判据。

## 修法

ResearchHubPanel.tsx 识别 mainMountedSessionId，跨会话打开 orphan 归档前先切 openSession(targetSessionId)，单会话孤立归档维持不伪造。

## 修复判据

tests/cockpit/client/runs-view-ownership.spec.mjs BUG-615 红→绿，且既有 orphan 不伪造归属用例保持绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchHubPanel.tsx",
    "tests/cockpit/client/runs-view-ownership.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/runs-view-ownership.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-615 ResearchHubPanel：跨工作区 orphan 终稿当 mainView 停留他会话时先切 openSession(targetSessionId)"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/runs-view-ownership.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/runs-view-ownership.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
