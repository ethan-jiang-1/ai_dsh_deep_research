---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-530：侧栏薄壳同步抓拍 `shortcuts` 导致晚挂载丢失快捷键提示，且 `workspace.add` 快捷键在接管后失效

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — wiring 经 scoped.inject(shortcuts) 响应式推送 shortcuts 目录，并用 observeFixedInput 接管 workspace.add/search/rename/archive 且记异步失败，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

围绕新左侧栏与 DSH 原生 `shortcuts` 服务的接线存在两处静默退化：

1. **`workspace.add` 快捷键无响应**：在浏览器实机按下 Web 端默认「添加工作区」快捷键 `⌥⌘O`（桌面端 `⌘O`），页面没有任何反应（`dialogCount: 0, menuCount: 0`）。
2. **侧栏快捷键提示在 `shortcuts` 异步晚启或重载时永久失效**：`ResearchSidebarShell` 顶部的「新研究」快捷键提示（`⌥⌘N`）与收起侧栏快捷键提示（`⌘B`）在注册时同步读取 `scoped.get('shortcuts')?.catalog`；若 `shortcuts` 服务晚于本包激活或发生 Cordis 重载，侧栏将永久停在 `EMPTY_SHORTCUTS_SNAPSHOT`，提示胶囊与 `aria-keyshortcuts` 全空。

## 分诊与授权

- 严重级：P2 — 快捷键提示缺失与 `workspace.add` 快捷键无响应不影响主鼠标流程，但破坏 DSH 原生键盘操作一致性。
- 表面 / 边界：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts` / client + 浏览器
- DSH 不变量：registrations are effects — 可选服务的订阅必须通过 `scoped.inject` 响应式桥接，不得同步抓拍快照后永久冻结
- 触及面：pack 公共行为 — 侧栏快捷键与提示接线
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 读码 + 实机通道 `http://127.0.0.1:3083` 验证
边界：client + 浏览器

1. 打开 `http://127.0.0.1:3083/?token=<token>`，在非输入框区域按下 `Meta+Alt+KeyO`（`web:macos` 下 `workspace.add` 默认绑定）：观测 `dialogCount === 0`、`menuCount === 0`，未弹出目录选择器。
2. 审阅 [research-sidebar-wiring.ts](../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts)（L76–77、L126、L136）：`shortcutsSnapshot()` 在 `inject()` 工厂调用瞬间同步读 `scoped.get('shortcuts')?.catalog ?? EMPTY_SHORTCUTS_SNAPSHOT`，未桥接 `scoped.inject(['shortcuts'], ...)` 的后续到达与变更。

## 根因（假设 → 已证）

已证：
1. 上游 `vendor/dsh/packages/client/ui-workspace/src/client/shortcuts.ts`（L85–89）注册的 `workspace.add` 回调写入 `WorkspaceBrowser` 私有的 `shortcutControls.state.addRequested`；`ResearchSidebarBrowser` 以 `priority: -1` 接管 `sidebar.workspaces` 后仅在 `observeFixedInput` 中桥接了 `session.search`，未桥接 `workspace.add` 到 `deps.chooseWorkspace`。
2. `research-sidebar-wiring.ts` 把 `shortcuts.catalog` 的读取留在同步 `scoped.get('shortcuts')` 路径上，而非封装成一个在 `scoped.inject(['shortcuts'], ...)` 内动态转订的可变代理 `HostObservable`。

## 牵出的失败类

- 同机制第 2 次（刚修过 `session.search` 与 `scoped.inject(['shortcuts'])` 竞态）｜处置：类修（将上游 `ui-workspace` 注册的全部快捷键清单逐条对账，并把 `shortcuts.catalog` 改为响应 `scoped.inject(['shortcuts'])` 的桥接源）
- 凡以 `priority: -1` 接管上游槽位，都必须逐条对账原占有者通过私有 store 消费的快捷键命令（`session.search` / `workspace.add` / `session.rename`）。

## 修法

待定（本轮只建卡排查，不改代码）。方向参考：
- 在 `research-sidebar-wiring.ts` 的 `observeFixedInput` 监听中一并按 `catalog` 有效键位匹配 `workspace.add` 并触发 `deps.chooseWorkspace()`；
- 用响应 `scoped.inject(['shortcuts'], ...)` 的桥接 `HostObservable` 替代一次性 `shortcutsSnapshot()`，确保 `shortcuts` 晚启或热重载后 `ResearchSidebarShell` / `ResearchHeaderLeading` 立即同步到真实 `catalog`。

## 修复判据

1. 按下 `workspace.add` 有效快捷键（Web macOS `⌥⌘O` / Desktop `⌘O` / 用户自定义键）触发 `chooseWorkspace`。
2. 先挂载 `registerResearchSidebar`、随后再 `ctx.provide('shortcuts', ...)` 的顺序下，`ResearchSidebarShell` 的 `useShortcuts` 仍能自动刷新拿到完整快捷键目录。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-530：晚提供 shortcuts 后目录为空且 workspace.add 未被 observeFixedInput 消费"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-sidebar-cockpit-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md)
- 批总卡：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
