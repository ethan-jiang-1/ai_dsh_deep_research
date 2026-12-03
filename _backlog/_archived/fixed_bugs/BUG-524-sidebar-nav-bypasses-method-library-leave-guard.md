---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-524：方法库存在未保存编辑或在途写盘时，点击左侧栏「新研究」或会话行绕过离页守卫静默丢草稿

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — 抽离 createHubNavControl 将 Hub 方法库离页守卫提升至 client/index.ts，统一拦截 startResearch/backToChat/openSession/openSessionFinal/promoteSession，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

在「方法与归档 → 方法库」（`ResearchHubPanel` + `MethodLibraryView`）中，当用户正在编辑自定义方法（存在未保存修改 `dirty`）或保存请求在途（`sending` / 队列写盘中）时：
- 点击 Hub 内部页签切换、右上角「返回对话」或「发起新研究」，会正确触发 `canLeaveMethods()`（在途保存拦截并提示 `hubMethodSavingBlocked`，未保存草稿弹出 `window.confirm` 确认）；
- **但点击左侧栏的「新研究」按钮、左上角品牌 Logo 或左侧栏任意会话行 / 研究报告行**，直接卸载 `ResearchHubPanel`，**完全绕过离页守卫**，静默丢弃未保存修改或打断写库观察视图。

## 分诊与授权

- 严重级：P2 — 既有离页守卫（BUG-480 引入）在新左侧栏接管导航入口后出现旁路漏洞，用户误点左侧栏即丢失正在编辑的方法草稿。
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchHubPanel.tsx`、`packages/deep-research-pack/src/client/index.ts`、`packages/deep-research-pack/src/client/ResearchSidebarShell.tsx`、`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx` / client
- DSH 不变量：fail-loud — 绕过已建守卫静默丢弃未保存草稿
- 触及面：pack 公共行为 — Hub 方法库编辑态跨面导航保护
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 核对 `ResearchHubPanel.tsx`、`index.ts`、`ResearchSidebarShell.tsx`、`ResearchSidebarBrowser.tsx` 导航调用链证实
边界：client + 浏览器

1. 核对 [ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/ResearchHubPanel.tsx)（L90-122）：`methodLeaveGuardRef` 与 `canLeaveMethods` 仅是 `ResearchHubPanel` 组件内部私有状态，只包裹了面板内的 `handleTabChange` / `handleBackToChat` / `handleStartResearch`。
2. 核对 [index.ts](../../../packages/deep-research-pack/src/client/index.ts)（L203, L229-259）：传给 `registerResearchSidebar` 的 `startResearch`、`backToChat`、`openSession`、`openSessionFinal` 直接调用 `layout.selectPanel(null)` 与 `uiWorkspace.openSession(...)`，没有任何通道询问当前挂载的 Hub 离页守卫。

## 根因（假设 → 已证）

已证：
- 方法库离页守卫停留在 `ResearchHubPanel` 局部 ref，未提升到 `client/index.ts` 共享导航层，因此左侧栏壳（`ResearchSidebarShell`）与左侧栏列表（`ResearchSidebarBrowser`）切离 `main` 面板时直接调用 `backToChat()` 卸载 Hub，彻底绕开 `canLeaveMethods()`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（将离页守卫提升至 `client/index.ts` 统一包裹 `backToChat` / `startResearch` / `openSession` / `openSessionFinal`，避免任意新导航入口再次旁路）

## 修法

待定（本轮不改代码）。在 `client/index.ts` 维护共享 `canLeaveHub` 回调槽，由 `ResearchHubPanel` 挂载时注册、卸载时注销；侧栏与快捷键在离开 Hub 面板前统一检查该守卫。

## 修复判据

1. 方法库处于未保存编辑态时，点击左侧栏「新研究」、品牌 Logo、任意「进行中 / 研究报告 / 其他对话」会话行，均与 Hub 内「返回对话」一致触发丢弃确认；取消确认后停留在方法库且草稿完好。
2. 方法库处于在途写盘态时，上述侧栏导航均被阻断并给出提示。
3. 负控：方法库无未保存修改或当前不在 Hub 面板时，侧栏全部导航零弹窗直达。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/rightbar-nav.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "packages/deep-research-pack/src/client/ResearchHubPanel.tsx",
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "tests/cockpit/client/research-hub-panel.spec.mjs",
    "tests/cockpit/client/browser-plugin.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-524：未保存方法草稿期间点击侧栏新研究或会话行直接绕过 window.confirm 守卫"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-hub-panel.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-sidebar-cockpit-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md)
- 批总卡：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
