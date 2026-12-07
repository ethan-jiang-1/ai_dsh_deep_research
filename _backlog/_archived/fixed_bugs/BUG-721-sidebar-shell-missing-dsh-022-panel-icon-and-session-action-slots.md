---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-721：`ResearchSidebarShell` 缺失 DSH 0.2.2 `sidebar.panel.icon` 工厂槽位、`sidebar.session.action` HOC 槽位与 `session/create` 权限门控

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 对齐 `ui-sidebar` 0.2.2 完整槽契约：`sidebar.panel.icon` factory、`sidebar.session.action` HOC 与 `useRemoteAccess('session/create')` 权限门控。

## 症状

本包在 `cordis.patch.yml` 以 `disabled: true` 禁用原生 `@deepseek-ai/dsh-client-ui-sidebar` 并由 `ResearchSidebarShell` + `research-sidebar-wiring.ts` 接管 `sidebar` 槽位。对比 `vendor/dsh` 0.2.2 `ui-sidebar/src/client/index.ts:88-108` 与 `SidebarRoot.tsx:177,384,92` 发现三处 0.2.2 槽位协议与权限契约缺失：
1. 未注册 `sidebar.panel.icon` factory 槽位，且 `PanelRow` 仍直调 `renderSlot('sidebar.panellist', ...)` 而非 `renderFactorySlot('sidebar.panel.icon', ...)`——任何依赖 `sidebar.panel.icon` 工厂的宿主扩展或溢出菜单无法挂载；
2. `sidebar` 注册的 `children` 缺少 `sidebar.session.action: { kind: 'hoc', scope: 'root' }`，且「新研究」主按钮未包裹在 `renderSlot('sidebar.session.action', { wide }, { children })` 内，导致 0.2.2 注册到 `sidebar.session.action` 的插件彻底失效；
3. 未接入 `useRemoteAccess('session/create')` 权限检查：当页面授权快照拒绝 `session/create` 时，侧栏仍显示不可用的「新研究」主按钮。

## 分诊与授权

- 严重级：P1 — DSH 0.2.2 `ui-sidebar` 公开扩展槽位与 `remoteAccess` 权限契约退化
- 表面 / 边界：`packages/deep-research-pack/src/client/{keys.ts,research-sidebar-wiring.ts,ResearchSidebarShell.tsx}` / ② 客户端装配与组件单测 + ③/④ `client-load` 真浏览器
- DSH 不变量：替换宿主默认槽组件时必须原样保留宿主对外声明的全部公开 `children`、factory 槽与访问控制门（`BUG-688` / `BUG-713` 同脉）
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — 对照 `vendor/dsh/packages/client/ui-sidebar/src/client/index.ts:88-108`、`SidebarRoot.tsx:92,177,384` 与 `research-sidebar-wiring.ts:267-293` 100% 复现
边界：② 客户端装配与组件单测 + ④ 真浏览器装配

1. 检查 `research-sidebar-wiring.ts:267-279`：`slots.inject(RESEARCH_SIDEBAR_SLOT, ...)` 未 `registerFactory('sidebar.panel.icon', ...)`，`children` 仅含 8 项（缺少 `sidebar.session.action`）；
2. 检查 `ResearchSidebarShell.tsx:109,345-368`：未使用 `renderFactorySlot('sidebar.panel.icon', ...)`、未包裹 `sidebar.session.action`、未读 `useRemoteAccess('session/create')`。

## 根因（已证）

- 升级 DSH 0.2.2 时 `ui-sidebar` 新增 `sidebar.panel.icon`（`registerFactory`, children: `sidebar.panellist`）与 `sidebar.session.action`（`kind: 'hoc', scope: 'root'`）以及 `useRemoteAccess('session/create')`（`BUG-688` 已对齐移动抽屉模态、前导钮与玻璃令牌，遗漏这三项 0.2.2 槽位对齐）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `keys.ts` 收口 `RESEARCH_SIDEBAR_PANEL_ICON_SLOT` 与 `RESEARCH_SIDEBAR_SESSION_ACTION_SLOT` 唯一常量；在 `research-sidebar-wiring.ts` 的 `slots.inject(RESEARCH_SIDEBAR_SLOT, function* () { ... })` 中严格对齐 `vendor/dsh` 0.2.2 同款生成器注册 `registerFactory(RESEARCH_SIDEBAR_PANEL_ICON_SLOT, ...)` 与带 9 个公开子槽（含 `RESEARCH_SIDEBAR_SESSION_ACTION_SLOT: { kind: 'hoc', scope: 'root' }`）的 `sidebar` 槽；并在 `ResearchSidebarShell.tsx` 消费 `renderFactorySlot`、`sidebar.session.action` HOC 与 `useRemoteAccess('session/create')`。

## 修法

1. `packages/deep-research-pack/src/client/keys.ts`：新增导出 `RESEARCH_SIDEBAR_PANEL_ICON_SLOT = 'sidebar.panel.icon'` 与 `RESEARCH_SIDEBAR_SESSION_ACTION_SLOT = 'sidebar.session.action'`；
2. `packages/deep-research-pack/src/client/research-sidebar-wiring.ts`：在 `RESEARCH_SIDEBAR_SLOT` generator 内先 `yield scoped.slots.registerFactory({ name: RESEARCH_SIDEBAR_PANEL_ICON_SLOT, scope: 'root', children: { [RESEARCH_HUB_PANEL_SLOT]: { kind: 'list', scope: 'root' } } }, ResearchSidebarPanelIcon)`，再在 `RESEARCH_SIDEBAR_SLOT` 的 `children` 中声明 `[RESEARCH_SIDEBAR_SESSION_ACTION_SLOT]: { kind: 'hoc', scope: 'root' }`；
3. `packages/deep-research-pack/src/client/ResearchSidebarShell.tsx`（严守 `<= 500` 行）：
   - 支持 `renderFactorySlot`、`PropsRenderSlots` 含 `'sidebar.session.action'` 与可选 `useRemoteAccess`；
   - `canStartSession = useRemoteAccess?.('session/create') ?? true`，无权时仅渲染非可点品牌标并隐藏「新研究」入口；
   - 有权时用 `renderSlot(RESEARCH_SIDEBAR_SESSION_ACTION_SLOT, { wide }, { children: newBtn })` 包裹（当单测 stub `renderSlot` 返回空时兜底渲染 `newBtn`）；
   - `PanelRow` 优先用 `renderFactorySlot(RESEARCH_SIDEBAR_PANEL_ICON_SLOT, ...)`；
4. `tests/cockpit/client/research-sidebar.spec.mjs`：增补 `BUG-721` 先红后绿单测，验证 `registerFactory`、9 项 `children` 声明、HOC 包装与 `session/create` 权限隐藏。

## 修复判据

1. 新增 `BUG-721` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. `pnpm verify`（含 `client-keys`、`client-effect-wrap`、`client-file-size`）与真实 Chromium `client-load.entry.mjs` 全绿；
3. `pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/keys.ts` 导出 `RESEARCH_SIDEBAR_PANEL_ICON_SLOT` 与 `RESEARCH_SIDEBAR_SESSION_ACTION_SLOT`；`research-sidebar-wiring.ts` 按 0.2.2 生成器协议注入 `registerFactory` 与 9 项子槽；`ResearchSidebarShell.tsx` 消费 `renderFactorySlot`、`sidebar.session.action` HOC 与 `useRemoteAccess('session/create')`；`tests/cockpit/client/research-sidebar.spec.mjs` 增补先红后绿永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/keys.ts",
    "packages/deep-research-pack/src/client/ResearchSidebarShell.module.css",
    "packages/deep-research-pack/src/client/ResearchSidebarShell.tsx",
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-721\" tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-721：keys.ts 必须导出 RESEARCH_SIDEBAR_PANEL_ICON_SLOT (undefined !== 'sidebar.panel.icon')"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```
