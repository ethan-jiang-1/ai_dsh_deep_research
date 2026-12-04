---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-545：`startResearch` 未向 `startSession` 指定 `agentPreset: 'lead'`，复用空白会话时误把 `scout` 等非主编会话当成新研究

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — buildStartResearchOptions 即使未传 prompt 亦固定传递 agentPreset: lead，避免复用非 Lead 角色空白草稿，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
若工作区里存在一条尚未发消息的空白非主编会话（例如 `agentPreset: 'scout'`、`analyst`、`critic` 或其他 preset 的空白会话），点击左侧栏「新研究」/发起新研究时，由于未指定 `agentPreset: 'lead'`，直接复用了那条非 Lead 的空白会话，导致后续对话按 Scout 等侦察角色系统提示与工具集运行，既无 `spawn_teammate` / `wait_agent` / `present` 权限，也无法正常推进研究流水线。

## 分诊与授权
- 严重级：P1（点击「新研究」打开的会话根本不是 `lead` preset，研究流程与工具授权静默残废）
- 表面 / 边界：`packages/deep-research-pack/src/client/index.ts` (`startResearch` / `buildStartResearchOptions`) × DSH `uiWorkspace.startSession`
- DSH 不变量：角色边界与预设一致性（研究主编必须运行在 `lead` preset）
- 触及面：`packages/deep-research-pack/src/client/index.ts:219-236`、`packages/deep-research-pack/src/client/workspace-boot.ts`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 浏览器点击「新研究」+ 读取落盘会话头实证（`explore-e2e-5.mjs` Phase B）
边界：keyless；在工作区建一条空 `agentPreset: 'scout'` 会话后点击左侧栏「新研究」

1. `workspace-boot.ts` 会显式传入 `agentPreset: 'lead'`，但 `index.ts:219-236` 的 `startResearch` 调用 `buildStartResearchOptions` 传给 `uiWorkspace.startSession` 时未设置 `agentPreset: 'lead'`。
2. 实测日志（`task-526` `phaseB.ws2FilteredNewResearch`）：
   - `newSid === scoutBlankId`（`"session-512c14a2-990c-496f-b136-cdff7a8d2780"`）
   - 落盘会话头：`{ "id": "session-512c14a2-990c-496f-b136-cdff7a8d2780", "agentPreset": "scout" }`

## 根因（假设 → 已证）
已证：`startResearch` 向 `uiWorkspace.startSession` 构造的选项缺少 `agentPreset: 'lead'`，在 `uiWorkspace` 查找可复用空白草稿时未按 `'lead'` 过滤直接复用任意空白会话（包括 `scout`）。

## 牵出的失败类
- 同机制第 1 次｜处置：排查 Hub「带透镜新建」、StartCard、以及「其他对话 → 深挖（promoteSession）」对非 Lead preset 的处理

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：在 `buildStartResearchOptions` / `startResearch` 中对齐 `workspace-boot.ts` 传入 `agentPreset: 'lead'`（如 DSH `startSession` 复用仍不检查 preset，则在 client 侧先过滤再新建）。

## 修复判据
1. 工作区存在空白 `scout` 会话时点击「新研究」，最终进入的会话其 `agentPreset` 严格为 `'lead'`（不复用非 `lead` 空白会话）。
2. 在 [tests/](../../../tests/) 补充非 Lead 空白会话共存下的 `startResearch` 断言。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/startup.ts",
    "tests/cockpit/client/product-startup.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/product-startup.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-451 & BUG-545 buildStartResearchOptions (actual=undefined, expected={ agentPreset: \"lead\" })"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/product-startup.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/product-startup.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
