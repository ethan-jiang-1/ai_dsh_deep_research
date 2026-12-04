---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-613：`isPanelActive()` 读取不存在的 `layout.activePanelId`，导致全局面板下侧栏快捷键守卫与方法库未保存离开拦截全线失效

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — research-sidebar-wiring.ts isPanelActive() 读取 layout.panelInfo.activePanelId，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`vendor/dsh` 的 `ILayout` / `LayoutController` 通过 `layout.panelInfo.getSnapshot().activePanelId` 暴露当前激活面板，并不存在 `layout.activePanelId` 属性。但 `research-sidebar-wiring.ts:163-166` 读取 `(scoped.layout as ...).activePanelId`，导致 `isPanelActive()` 永远返回 `false`。即使在 `ResearchHubPanel` / Settings 面板激活期间：
1. `session.rename`（`Mod+Alt+G`）与 `session.archive`（`Mod+Alt+A`）不会触发「请先切回会话再重命名/归档」提示，反而直接吞掉按键并累加失效请求；
2. `session.fork`（`Mod+Shift+F`）完全跳过 `if (panelActive && deps.backToChat() === false)` 守卫，直接绕过方法库未保存改动/正在保存离开确认而在后台分叉会话。

## 分诊与授权
- 严重级：P1 — 侧栏全局快捷键守卫全线空转，且可绕过方法库未保存草稿离开拦截
- 表面 / 边界：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts`（163–166, 191–238 行）对比 `vendor/dsh/packages/client/ui-layout/src/client/service.ts`（28–30, 57–69 行） / 客户端插件装配与快捷键边界
- DSH 不变量：单一事实源 — 必须消费 `ILayout.panelInfo.getSnapshot().activePanelId`，禁止猜测不存在的字段
- 触及面：none — 客户端侧栏快捷键接线局部缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 使用真实 `LayoutController`（`activePanelId = 'research-hub'`）注入 `registerResearchSidebar` 并触发快捷键事件。
边界：`client` / `research-sidebar-wiring` 与真实 `LayoutController` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs -e "
import { LayoutController } from './vendor/dsh/packages/client/ui-layout/src/client/service.ts';
import { registerResearchSidebar } from './packages/deep-research-pack/src/client/research-sidebar-wiring.ts';

let activePanelId = 'research-hub';
const panelInfo = { getSnapshot: () => ({ activePanelId }), subscribe: () => () => {} };
const layout = new LayoutController(
  { selectPanel: (id) => { activePanelId = id; }, toggleSidebar: () => {}, openRightbar: () => {}, closeRightbar: () => {} },
  () => true,
  panelInfo,
);
let fixedObserver = null;
const registeredSlots = {};
const catalogRows = [
  { id: 'session.rename', binding: { code: 'KeyG', modifiers: ['alt', 'meta'] }, issue: null, conflicts: [] },
  { id: 'session.archive', binding: { code: 'KeyA', modifiers: ['alt', 'meta'] }, issue: null, conflicts: [] },
  { id: 'session.fork', binding: { code: 'KeyF', modifiers: ['shift', 'meta'] }, issue: null, conflicts: [] },
];
const sessionsSnap = { ids: ['s1'], byId: { s1: { id: 's1', blank: false, title: 'Test', retainedBy: { mainView: 1 } } } };
const scoped = {
  layout,
  slots: { entriesOfSlot: () => [], subscribe: () => () => {}, inject: (_n, fn) => fn(), register: (opts) => { registeredSlots[opts.name] = opts; return () => {}; } },
  locale: { subscribe: () => () => {} },
  effect: (fn) => fn(),
  inject: (names, cb) => {
    if (names.includes('sessions')) cb({ sessions: { list: { getSnapshot: () => sessionsSnap, subscribe: () => () => {} } }, effect: (fn) => fn() });
    if (names.includes('shortcuts')) cb({ shortcuts: { catalog: { getSnapshot: () => catalogRows, subscribe: () => () => {} }, observeFixedInput: (fn) => { fixedObserver = fn; return () => {}; } }, effect: (fn) => fn() });
  },
  uiWorkspace: { pinSession: async () => {}, unpinSession: async () => {}, archiveSession: async () => {} },
};
let backToChatCalls = 0;
registerResearchSidebar(scoped, {
  startResearch: () => {}, openSession: () => {}, openSessionFinal: () => {},
  backToChat: () => { backToChatCalls++; return false; },
  renameSession: async () => {}, sendInstruction: async () => ({ ok: true }), chooseWorkspace: async () => {}, t: (k) => k,
});
const hooks = registeredSlots['sidebar.workspaces'].inject().hooks;
const notices = [];
hooks.actionNotices.subscribe(() => notices.push(hooks.actionNotices.getSnapshot()));
let renameConsumed = false, archiveConsumed = false, forkConsumed = false;
fixedObserver({ type: 'keydown', gesture: { code: 'KeyG', control: false, alt: true, shift: false, meta: true, composing: false, defaultPrevented: false, repeat: false }, context: { modal: null, region: 'page' }, consume: () => { renameConsumed = true; } });
fixedObserver({ type: 'keydown', gesture: { code: 'KeyA', control: false, alt: true, shift: false, meta: true, composing: false, defaultPrevented: false, repeat: false }, context: { modal: null, region: 'page' }, consume: () => { archiveConsumed = true; } });
fixedObserver({ type: 'keydown', gesture: { code: 'KeyF', control: false, alt: false, shift: true, meta: true, composing: false, defaultPrevented: false, repeat: false }, context: { modal: null, region: 'page' }, consume: () => { forkConsumed = true; } });
console.log('C1:', JSON.stringify({ layoutPanelInfoActivePanelId: layout.panelInfo.getSnapshot().activePanelId, renameConsumed, renameRequestsBumped: hooks.renameRequests.getSnapshot(), archiveConsumed, archiveRequestsBumped: hooks.archiveRequests.getSnapshot(), notices, forkBackToChatCalls: backToChatCalls, forkConsumedWhenGuardBlocks: forkConsumed }));
"
```

实测输出：
```json
{"layoutPanelInfoActivePanelId":"research-hub","renameConsumed":true,"renameRequestsBumped":1,"archiveConsumed":true,"archiveRequestsBumped":1,"notices":[],"forkBackToChatCalls":0,"forkConsumedWhenGuardBlocks":false}
```

## 根因（假设 → 已证）
已证：`research-sidebar-wiring.ts:163-166` 通过结构转型读取不存在的 `layout.activePanelId`，未读取 `layout.panelInfo.getSnapshot().activePanelId`（对比 `vendor/dsh/packages/client/ui-layout/src/client/service.ts:28-30`）。

## 牵出的失败类
使用 `as { activePanelId?: ... }` 强转宿主服务接口而未走真实 `ILayout` 类型或 `panelInfo` Observable 导致运行时字段永远为 `undefined`。

## 修法

research-sidebar-wiring.ts 从 panelInfo.getSnapshot().activePanelId 读取激活面板 ID（向下兼容旧 mock activePanelId）。

## 修复判据

tests/cockpit/client/research-sidebar.spec.mjs BUG-613 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test-name-pattern=\"BUG-613\" tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError: BUG-613：panelInfo.activePanelId 非空时应拦截 session.rename (false !== true)"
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
