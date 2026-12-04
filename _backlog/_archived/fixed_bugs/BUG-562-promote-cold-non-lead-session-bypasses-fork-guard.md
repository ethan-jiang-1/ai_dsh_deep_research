---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-562：`promoteSession` 在冷态非 Lead 会话缺失 `agentPreset` 时跳过分叉保护，直接向其发 Lead 立项指令

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — promoteSession 打开会话后复核 agentPreset 并在非 lead 时分支建 Lead，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在左栏「其他对话」点击操作把已有历史会话转为深度研究（`promoteSession`）时，若该会话处于冷态、前端 `projectionsBySession` 尚未打开且 `byId` 快照尚未缓存 `projectionValues.agentPreset`（`preset === undefined`），`promoteSession` 会跳过新建 Lead 会话的逻辑，直接打开原会话并向这只冷非 Lead（如 `scout` / `critic`）会话发送 Lead 专属的「请基于我们刚才的讨论发起正式深度研究…」指令。

## 分诊与授权
- 严重级：P1（冷态列表下非 Lead 会话被误当 Lead 触发立项，造成无 web/team/ask 工具或角色错配）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts`（`promoteSession`）
- DSH 不变量：`BUG-551` 禁止把 Lead 立项指令投递给非 Lead 会话；未知/未水合 preset 不得 fail-open 当作 Lead
- 触及面：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts`
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — `r2-rtl-probe.mjs` P7，模拟冷态 `sessions.list` 条目（`openState: 'cold'`、无 `projectionValues`），调用 `promoteSession('cold-scout')`。

实测输出：
```json
{
  "opened": ["cold-scout"],
  "started": [],
  "prompted": [
    {
      "sid": "cold-scout",
      "text": "请基于我们刚才的讨论发起正式深度研究，先整理一份简洁的调研方案供我确认。"
    }
  ],
  "sentLeadPromptIntoColdSessionWithoutForking": true
}
```

## 根因（假设 → 已证）
已证：`research-sidebar-wiring.ts` 第 321 行守卫写作 `if (preset !== undefined && preset !== 'lead')`——仅在**已确认非 `'lead'`** 时转向 `startResearch`，对冷态读不到的 `preset === undefined` 静默放行，打开后再执行 `ensureSessionReady(sessionId)` 却未再次读取打开后水合出的 `agentPreset`。

## 牵出的失败类
权限/角色边界判据对 `undefined` 采用 fail-open，在异步加载前提前绕过了角色核查。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：若打开前 `preset === undefined`，在 `ensureSessionReady(sessionId)` 后复查水合后的真实 `agentPreset` / `sessionHeader`，或直接对非明确 `'lead'` 会话默认新建 Lead 会话延续讨论。

## 修复判据
1. `preset === undefined` 的冷态 non-Lead 会话触发 `promoteSession` 时，不得向原会话发送 `sidebarPromotePrompt`，必须新建 `agentPreset: 'lead'` 会话承载或等待水合核实后再决定。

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
    "output": "not ok - BUG-562：冷态非 lead 会话首次 promote 时直接下发 Lead 立项 prompt"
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

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
