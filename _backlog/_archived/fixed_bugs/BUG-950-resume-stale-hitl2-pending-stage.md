---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-950：answer() 恢复后 status=running，progress.stage 仍停在 hitl2_pending（直到下一次 onProgress）

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/service.ts:536-542` 的 resolvedStage 覆写与 answer() :752-766 未清 liveStage；production sdk-runner 会发 hitl2_pending（:272-288）。PoC：`runtime/classics-round4/mcp-service/poc-06-resume-stale-hitl2-stage.ts`。

## 症状

HITL2 挂起（liveStage='hitl2_pending'）的 job 被 research_answer 回答后：status=running，但 getStatusView().progress.stage 仍是 hitl2_pending（nextAction 已说 Research is in progress）。只有后续 onProgress 到来才纠正。

## 分诊与授权

- 严重级：P1 — 跨挂起恢复时状态投影的 stage 与 status 互相矛盾（刚回答完还显示 hitl2_pending），同一事实两读。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — 回答已接单后进度不得再显示「等待回答」；盘面/状态投影不能停在上一次 suspend 的 liveStage
- 触及面：none — `mcp/src/service.ts` 的 getStatusView / answer 路径
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-service/poc-06-resume-stale-hitl2-stage.ts`

```text
after suspend: status= suspended_waiting_caller stage= hitl2_pending
after answer : status= running stage= hitl2_pending nextAction= "Research is in progress..."
runner calls: 2 (resume is in flight)
BUG: running job is projected as still waiting on HITL2 until the next onProgress arrives
```

## 根因（假设 → 已证）

已证：getStatusView 只要 isActiveJob && job.liveStage === 'hitl2_pending' 就强制返回 hitl2_pending（service.ts:537-542）；answer() 的 resume record 原样展开 job（保留 liveStage）未清该值（:753-766）。sdk-runner 在 HITL ask 时确实会 set 这个 liveStage。

## 牵出的失败类

- 同机制第 1 次（C5 状态迁移 / C3 双投影）｜处置：类修 — suspend 相关 stage 必须随 answer 失效，由盘面或新 onProgress 重新给出。

## 修法

answer() 持久化 resumedRecord 时清掉 liveStage/liveGuardBlock/liveGuardMessage；或 getStatusView 只在 status==='suspended_waiting_caller' 时用 hitl2_pending；补 resume 首帧断言。

## 修复判据

- answer 后立刻 getStatusView：stage 不为 hitl2_pending（与 status/nextAction 一致）。
- 挂起期间仍显示 hitl2_pending。
- HITL2 二次挂起/再次 answer 复用。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-950 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-950",
    "exit": 1,
    "output": "AssertionError: answer 恢复后不得残留 hitl2_pending 投影 — service-idempotency.spec.ts:579 (1 failed | 13 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-950",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
