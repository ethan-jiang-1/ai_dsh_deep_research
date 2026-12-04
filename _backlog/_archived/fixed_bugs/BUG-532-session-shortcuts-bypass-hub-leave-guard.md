---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-532：全局快捷键 `session.new`（`⌥⌘N`）与 `session.fork` 绕过面板离开守卫直接关闭 Hub 丢失未保存编辑

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — observeFixedInput 拦截 Hub 激活态下的 session.new / session.fork 并经过离页守卫校验，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
- 当用户正在研究工作台（Hub）中编辑方法库新建/未保存草稿（Method Library dirty draft）时，按 `⌥⌘N`（`session.new`）不触发任何离开确认弹窗，Hub 直接被强行关闭并切回对话区，未保存编辑处于脱离视野/静默丢失风险。
- 同理，按 `session.fork`（`Meta+Alt+KeyF`）也会在 `deep-research-hub` 打开时直接执行而未走工作区离开守卫。

## 分诊与授权
- 严重级：P1（全局快捷键绕过显式脏草稿守卫并强制替换主视图）
- 表面 / 边界：client 面板离开守卫（`canLeaveActivePanel` / `hubLeaveGuard`） × vendor `ui-workspace` 全局快捷键（`session.new` / `session.fork`）
- DSH 不变量：未保存状态保护 / 显式交互门控
- 触及面：`packages/deep-research-pack/src/client/index.ts`、`packages/deep-research-pack/src/client/rightbar-nav.ts`、`vendor/dsh/packages/client/ui-workspace/src/client/shortcuts.ts`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 实时浏览器探针 `explore-e2e.mjs` 实测
边界：无需真模型，开启 `deep-research-hub` 并进入方法库「新建 -> 从零开始」填入未保存名称后触发 `Meta+Alt+KeyN`

1. 读码路径：`packages/deep-research-pack/src/client/rightbar-nav.ts:35-43` 对工具栏「新研究」/导航切换检查 `canLeaveActivePanel()`；但 `packages/deep-research-pack/src/client/index.ts:219-236` 的 `startResearch` 与 `vendor/dsh/packages/client/ui-workspace/src/client/shortcuts.ts:81-110` 注册的 `session.new` / `session.fork` 快捷键直接调用 `uiWs.startSession()` -> `replaceMain(..., 'reveal')` -> `layout.selectPanel(null)`，完全绕过 `canLeaveActivePanel()`。
2. 实测日志（`task-185` 输出）：
   - `sessionNewShortcutBypassesHubLeaveGuard: { "dialogsTriggered": 0, "hubStillVisibleAfterMetaAltN": false }`
   - Hub 在无任何确认弹窗（`dialogsTriggered: 0`）的情况下立即关闭。

## 根因（假设 → 已证）
已证：面板离开守卫仅挂在 Hub 工具栏显式按钮路径（`createHubNavControl`）或侧栏部分动作上，没有与全局 `session.new` / `session.fork` 快捷键及 `startResearch` 动作串联，导致快捷键触发的 `replaceMain` 经由 `layout.selectPanel(null)` 无条件卸下面板。

## 牵出的失败类
- 同机制第 1 次｜处置：排查 Hub 及所有主区面板（含 `defaults`、Method Library）对全局会话快捷键的离开守卫覆盖面

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：在 `startResearch` 或全局拦截/适配层接入 `canLeaveActivePanel` 校验（或在 Hub 打开期间按守卫阻止 `session.new` / `session.fork`）。

## 修复判据
1. 在 `deep-research-hub` 方法库存在脏草稿时按 `⌥⌘N` 或 `⌥⌘F`，触发 `canLeaveActivePanel` 确认弹窗；用户取消时 Hub 保持打开、草稿完整保留。
2. 在 Hub 无脏草稿时可正常关闭 Hub 并切入目标会话；补充 `tests/` 或无密钥 E2E 用例覆盖该路径。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-532：Hub 态 session.new 必须被消费，阻止透传 ui-workspace (false !== true)"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
