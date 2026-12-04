---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-533：在研究工作台（Hub）或空白草稿下按 `⌥⌘G` / `⌥⌘A` 无声吞掉快捷键却无反馈

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — session.rename/archive 仅在非面板且非空白主会话下执行；Hub 态阻断后台归档并发提示，非正文不吞键，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
- 当主区正在展示研究工作台（`deep-research-hub`，`panelActive === true`）时，用户按 `⌥⌘G`（`session.rename`）或 `⌥⌘A`（`session.archive`）既不打开弹窗也不做任何提示，且快捷键事件已被消费（consume），其他监听器亦无法响应。
- 按代码路径检查，`blank` 草稿会话同样在 `panelActive` 为 false 时无判断或按不可操作静默消费/空转。

## 分诊与授权
- 严重级：P2（局部快捷键在禁用上下文静默吞键且无视觉或动作反馈）
- 表面 / 边界：`research-sidebar-wiring.ts` 的 `observeFixedInput` 固定快捷键观察器 × `useSidebarSessionActions.ts`
- DSH 不变量：fail-loud / 操作可见性（silent swallow 违背可预测响应）
- 触及面：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts:141-168`、`packages/deep-research-pack/src/client/useSidebarSessionActions.ts:175-207`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 实时浏览器探针 `explore-e2e.mjs` 实测
边界：打开任意已存在会话 → 点击 Hub 打开工作台 → 依次按下 `Meta+Alt+KeyG` 与 `Meta+Alt+KeyA`

1. `research-sidebar-wiring.ts:141-168` 对 `session.rename` / `session.archive` 调用 `input.consume()` 无条件吃掉输入事件，随后仅发出 request 信号。
2. `useSidebarSessionActions.ts` 在 `panelActive === true` 或无有效可操作会话时直接忽略该请求，无任何提示、焦点不切换、dialog 不弹出。
3. 实测日志（`task-185` 输出）：
   - `shortcutsInsideHub: { "dialogAfterRenameInHub": 0, "dialogAfterArchiveInHub": 0 }`

## 根因（假设 → 已证）
已证：快捷键消费（`input.consume()`）发生在动作前置条件校验（当前主区是否在面板中、当前会话是否为可归档/可改名态）之前，导致本不该在当前上下文生效的快捷键被无条件吞掉。

## 牵出的失败类
- 同机制第 1 次｜处置：统一审查 `observeFixedInput` 所有快捷键声明的前置条件守卫

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：将可用态谓词下沉到 `enabled()` 或在 `observeFixedInput` 内按上下文决定是否 `consume()`；或切回会话再弹窗/给出禁用态提示。

## 修复判据
1. `panelActive === true`（Hub 打开）或无有效目标会话时，`⌥⌘G` / `⌥⌘A` 不静默吞键（或给出明确无模态提示 / disabled 谓词放行）。
2. `tests/` 补充针对 Hub 打开态下 `session.rename` / `session.archive` 快捷键边界的回归断言。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-533：Hub 态 session.rename 必须消费防误触且不得递增 renameRequests / 空白会话不吞键"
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
