---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-551：侧栏「深挖研究」对 `scout` 等非主编会话直接下发 Lead 调研启动指令却不切换 Preset

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — promoteSession 检查会话 agentPreset，非 lead 会话改为在源工作区开新 Lead 会话并预填上下文提示，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
左侧栏「其他对话」包含历史非 Lead 会话（例如 `agentPreset: 'scout'` / `'analyst'` / `'critic'`）。当用户在该行点击「深挖」（`promoteSession`）时，系统直接切入该会话并发送 Lead 编排起题指令（`"请基于我们刚才的讨论发起正式深度研究，先整理一份简洁的调研方案..."`），但未将该会话切换至 `lead` preset，也未新建继承上下文的 Lead 会话或给出拒绝/提醒提示，导致侦察/审查等受限角色直接收到主编编排任务，工具与守卫边界全部不匹配。

## 分诊与授权
- 严重级：P1（让无 `spawn_teammate` / `wait_agent` / `present` 权限的非 Lead preset 会话承担完整深研主编流程）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts` (`promoteSession`) × `SidebarBrowserSections.tsx`
- DSH 不变量：角色边界与工具授权对齐
- 触及面：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts:244-252`、`packages/deep-research-pack/src/client/useSidebarSessionActions.ts:129-136`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — `registerResearchSidebar` 单元测试验证（`explore-rtl-probe.mjs` `promoteScoutUnit`） + 源码核实
边界：keyless，调用 `promoteSession` 指向任意非 `'lead'` preset 会话

实测输出（`explore-rtl-probe.mjs`）：
```json
"promoteScoutUnit": {
  "hasInjected": true,
  "events": [
    "open:scout-session-id",
    "ready:scout-session-id",
    "send:scout-session-id:请基于我们刚才的讨论发起正式深度研究，先整理一份简洁的调研方"
  ]
}
```
在 `research-sidebar-wiring.ts:244-252` 中，`promoteSession` 既不检查当前会话的 `agentPreset`，也不做 preset 切换或 fork 到 `lead`。

## 根因（假设 → 已证）
已证：`promoteSession` 假设「其他对话」里的所有会话都具备发起正式深度研究的主编能力，只执行 `openSession -> ensureSessionReady -> sendInstruction`，未校验或切换会话 `agentPreset`。

## 牵出的失败类
- 同机制第 2 次（与 `BUG-545` 同属非 `lead` preset 误承接深研工作流）｜处置：统一审查所有“发起深度研究”入口对 `agentPreset === 'lead'` 的保障

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：非 `lead` 会话「深挖」前先切换到 `lead` preset（或提示用户/自动携带摘要新开一条 `lead` 会话再预填指令）。

## 修复判据
1. 对 `scout` / `analyst` / `critic` 会话点「深挖」不再出现“非 Lead 角色执行深度研究主编指令”的不一致状态（切换 preset 或转开 Lead 会话）。
2. 在 `tests/cockpit/client/research-sidebar.spec.mjs` 补充非 Lead 会话「深挖」断言。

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
    "output": "not ok - BUG-551：不得向 scout 角色会话直接发送 Lead 开局提示"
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
