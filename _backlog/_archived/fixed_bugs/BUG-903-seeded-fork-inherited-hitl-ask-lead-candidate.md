---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-903：seeded fork 继承的未答 HITL ask 仍被 `runStateOf` / `leadHitlCandidate` 当成本会话挂起——`hitl-answer` 会把答复投给 fork 副本

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；seeded fork 继承前缀（session/end-seed）不计 HITL pending；leadHitlCandidate 拒 isSeeded）

## 抓法

读 vendor `core/session/src/types.ts:120-123`（`isSeeded` = 「this Session contains a fork-inherited event prefix」）；`checks/lib/shared/run-state.ts:203` 的 `hitlPendingOf(events)` 直接折全量事件（含继承前缀）、`:269-271` 的 `leadHitlCandidate` 无 `isSeeded`/origin 过滤；`tools/channel/hitl-answer.ts:174` 把 `leadHitlCandidate(state)` 直接当「可答的 pending 候选」。`runtime/classics-round2/lifecycle-hunter/poc-fork-hitl.ts` 用 `isSeeded:true` 的 header + pending-ask 事件直调 `runStateOf`。

## 症状

```text
fork header.isSeeded = true | runStateOf: {"preset":"lead","teammate":false,"hitlPending":true,"leadHitlCandidate":true,"title":"DSH 后续版本与 agent-team 转正"}
```

fork 会话（seeded，继承父会话的 pending ask 前缀）被当作「本会话有真挂起」的 lead 候选：`hitl-answer` 的选择候选池会把它选上，把答复写到 fork 副本而不是父会话。`foldResearchRunEvents` 也会对 fork 报 `phase: hitl_pending`。BUG-852 已把 seeded/rewind 从交付认领/书架行里排除，但 HITL 候选路径没跟上。

## 分诊与授权

- 严重级：P1 — 人机问答（HITL2 拍板）可能答到 fork 副本（错误会话），真正的 pending 卡被掩盖。
- 表面 / 边界：checks lib（`run-state.ts`）+ channel 工具 / ② 行为
- DSH 不变量：verify the world — 继承前缀不是本会话的新事实；`isSeeded` 是 fork lineage 的 vendor 判据
- 触及面：pack 公共行为 — HITL 候选 / hitl-answer 选择
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/lifecycle-hunter/poc-fork-hitl.ts`

边界：② 行为（临时 jsonl + `runStateOf`）

## 根因（假设 → 已证）

已证：`runStateOf` 对 `readSessionEvents(logPath)` 的全部事件调用 `hitlPendingOf(events)`，没有扣掉 `header.isSeeded` 的继承前缀；`leadHitlCandidate` 只判 `preset==='lead' && hitlPending===true`，没有 `isSeeded`/`origin==='rewind'` 过滤。vendor 把继承前缀长度放 projection init 的 `inheritedEventCount`，pack 的 fold 没消费。

## 牵出的失败类

- 同机制第 2 次（BUG-852 的 seeded 维度修复没覆盖 HITL 路径）｜处置：类修 — 所有「本会话新事实」的 fold 都要先排除继承前缀（`isSeeded` 或 `inheritedEventCount`）。

## 修法

`runStateOf` 的 HITL 判定：`isSeeded` / `origin==='rewind'` 的会话 `hitlPending=false`（或只折 `events.slice(inheritedEventCount)`）；`leadHitlCandidate` 加 `!isSeeded`。`research-projection` 的 `foldResearchRunEvents` 同样处理。

## 修复判据

`isSeeded:true` + 继承 pending ask → `hitlPending=false`、`leadHitlCandidate=false`；同事件流 `isSeeded:false` → pending=true（正控）；`hitl-answer` 的候选池不含 fork。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/shared/run-state.spec.ts BUG-903 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/run-state.ts",
    "tests/run/shared/run-state.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/shared/run-state.spec.ts -t BUG-903",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/shared/run-state.spec.ts -t BUG-903",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/shared/run-state.spec.ts"
  }
}
```
