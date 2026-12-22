---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1056：缺/非串 callId 的 ask_user_question 将 ResearchRunProjection 永久锁死在 hitl_pending

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C5（RE-51 / RE-31）：注入无 `callId` 的 `ask_user_question` 及后续 `tool/result { toolCallId: "" }`；动态复现。

## 症状

`pendingAskCallId` 被设成 `""`；`phaseOf` 把非 `null`（含 `""`）判成 `"hitl_pending"`，但 `isResultForCall` 首行即拒绝 `callId === ""`，导致该会话永久无法解除挂起。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/events/research-projection.ts） / ② 行为
- DSH 不变量：fail-loud — 畸形事件不得把会话状态机打入不可恢复死锁
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `foldResearchRunEvents`

```text
foldResearchRunEvents([
  { type: 'tool/call', data: { name: 'ask_user_question', arguments: {} } },
  { type: 'tool/result', data: { message: { toolCallId: '', isError: false } } },
], { cwd: '/ws' }).phase
// Actual: 'hitl_pending' (permanently wedged!)
```

## 根因（假设 → 已证）

已证：`research-projection.ts:163-168,211,266-279,368-377` 对缺失 `callId` 兜底成 `""` 而非忽略（与 `isResultForCall` 契约矛盾）。

## 牵出的失败类

- 同机制第 1 次（哨兵值 `""` 混同有效状态）｜处置：类修。

## 修法

忽略无非空字符串 `callId` 的 `ask_user_question` 事件（不置 `pendingAskCallId`），并在 `phaseOf` 中按非空字符串判定。

## 修复判据

- 缺失/`null`/`""` `callId` 的 `ask_user_question` 不进入永久 `hitl_pending`；正常非空 `callId` 仍按原逻辑挂起与解除。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "tests/cockpit/lib/events/research-projection.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts -t BUG-1056",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts -t BUG-1056",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/events/research-projection.spec.ts"
  }
}
```
