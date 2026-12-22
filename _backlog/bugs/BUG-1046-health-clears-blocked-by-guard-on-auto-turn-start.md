---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1046：health.ts 在自动 turn/start 或非人类 user/message 时清空 blockedByGuard

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：向 `advanceRunHealthState` 依次输入 `turn/end (TOOL_FAILURE_CIRCUIT_OPEN)` 与 `turn/start`；动态复现。

## 症状

尽管 `:172` 注释写明守卫阻断须跨 `turn/end` 保留直至人工消息重置，但 `:154` 在任何 `turn/start` 或非 `source.kind === "user"` 的 `user/message` 时就把 `blockedByGuard`/`guardMessage`/`lastTurnError` 全清为 `null`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/run/health.ts） / ② 行为
- DSH 不变量：fail-loud — 守卫阻断/熔断告警须维持到真实人类消息重置（M9）
- 触及面：pack 公共行为 / 可观测性
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `advanceRunHealthState`

```text
// After turn/end (TOOL_FAILURE_CIRCUIT_OPEN): blockedByGuard = 'circuit_open'
// After turn/start (no human message):            blockedByGuard = null
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/lib/run/health.ts:154-163` 未区分自动续轮 `turn/start` / 合成 `user/message` 与真实人类 `source.kind === "user"`。

## 牵出的失败类

- 同机制第 1 次（注释契约与状态转移条件违背）｜处置：类修。

## 修法

仅当收到 `user/message` 且 `data.source?.kind === "user"` 时清零 `blockedByGuard`/`guardMessage`（保留正常错误追踪按轮次语义）。

## 修复判据

- 自动 `turn/start` 与合成 `user/message`（如 `deep-research-guard` / `system`）不清空 `blockedByGuard`；真实人类消息到达后正确清零。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/health.ts",
    "tests/cockpit/lib/run/health.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/run/health.spec.ts -t BUG-1046",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/lib/run/health.spec.ts -t BUG-1046",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/health.spec.ts"
  }
}
```
