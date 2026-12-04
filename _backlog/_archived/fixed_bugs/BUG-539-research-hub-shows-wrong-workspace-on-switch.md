---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-539：多工作区下切换至第二工作区会话再打开 Research Hub，仍展示第一工作区的 Runs 与数据

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — ResearchHubPanel 优先选用 retainedBy.mainView > 0 的当前主会话工作区而非退回列表首项，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在存在多个已注册工作区（例如 `WS1` 与 `WS2`）时，用户显式切换到 `WS2` 的研究会话后再打开研究工作台（Research Hub），Hub 面板仍扫描并展示 `WS1` 的研究档案（`drt_unsc-p5-members` / 联合国安理会），完全不显示当前 `WS2` 的 `drt_ws2-probe-run`，存在跨工作区上下文串台。

## 分诊与授权
- 严重级：P1（多工作区场景下 Hub 打开显示错误工作区的 runs/defaults，误导后续操作）
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchHubPanel.tsx` 会话与工作区解析
- DSH 不变量：工作区隔离 / 活动会话单一事实源（应跟当前主视图活动会话而非过时 `localStorage` 或首项兜底）
- 触及面：`packages/deep-research-pack/src/client/ResearchHubPanel.tsx:74-88`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 多工作区实测（`explore-e2e-2.mjs` PROBE 5）
边界：keyless，存在 `ws1` 与 `ws2` 两个工作区

1. `ResearchHubPanel.tsx:74-88` 确定 `activeSessionId` 时优先读 `localStorage`（`CURRENT_SESSION_KEY`）并回退到 `sessions.ids[0]`，而不是从 DSH 会话状态 `retainedBy.mainView > 0` 读取当前主区激活会话。
2. 实测日志（`task-237`）：切换到 `ws2SessId`（`WS2 专属研究会话`）后点击「方法与归档」打开 Hub：
   - `hubWs2AndDefaultsBlur`: `{ "hubContainsWs2Run": false, "hubContainsWs1RunInstead": true }`

## 根因（假设 → 已证）
已证：`ResearchHubPanel` 从全局持久化键/列表首项推算当前会话而非跟随主区当前挂载会话（`retainedBy.mainView`），导致切换工作区会话后打开 Hub 仍绑定在旧工作区上下文上。

## 牵出的失败类
- 同机制第 1 次｜处置：同步排查 `DefaultsPanel`、`startResearch` 是否也存在读取错工作区或忽略当前工作区过滤器的现象

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：优先按 `sessions.retainedBy`（主视图激活会话）解析当前会话及其 `workspaceId`/工作区路径，无主视图会话再受控回退。

## 修复判据
1. 多工作区下先打开 `WS2` 会话再点开 Hub，`Runs` 列表与 `Defaults` 均准确归属 `WS2`（不含 `WS1` 档案）。
2. 在 [tests/](../../../tests/) 或 keyless E2E 中新增多工作区切换后打开 Hub 的回归用例。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchHubPanel.tsx",
    "tests/cockpit/client/research-hub-panel.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-539：必须优先扫描 retainedBy.mainView > 0 的当前主会话 ('s-idle-first' !== 's-active-main')"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-hub-panel.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
