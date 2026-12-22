---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-947：answer() 恢复挂起 job 时绕过 maxQueuedJobs——排队等待队列可被推到任意长

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/service.ts:473-478` 只有 `inquire()` 做 QUEUE_SATURATED 检查，而 `answer()`（:752-768）直接 `enqueueExecution`。PoC：`runtime/classics-round4/mcp-service/poc-03-answer-queue-cap.ts`。

## 症状

maxConcurrentJobs=1, maxQueuedJobs=1：4 个挂起 job 依次 answer 后实际 running:1, queued:3——等待队列长度 3 > 上限 1；此时新 inquire 仍报 QUEUE_SATURATED。

## 分诊与授权

- 严重级：P1 — 容量契约（等待队列上限）只在 inquire 路径成立；挂起后恢复不受反压，队列可超过 maxQueuedJobs 任意倍。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — 容量上限必须对两条入队路径同判
- 触及面：none — `mcp/src/service.ts` 的 answer 入队路径
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-service/poc-03-answer-queue-cap.ts`

```text
4 jobs suspended; queue is empty; maxQueuedJobs = 1
after answer #1: {"running":1,"suspended_waiting_caller":3}
after answer #4: {"queued":3,"running":1}
new inquire still throws QUEUE_SATURATED? true
BUG: answer() pushed 3 jobs into a 1-slot wait queue (queue length 3 > maxQueuedJobs 1)
```

## 根因（假设 → 已证）

已证：QUEUE_SATURATED 检查只在 inquire() 的 service.ts:473-478；answer() 的 resume 分支（:752-768）调用 enqueueExecution 前不看 queue 长度，也不计挂起 job 数。enqueueExecution（:1137-1140）无条件 push。

## 牵出的失败类

- 同机制第 1 次（C5 容量边界 / 两条入队路径）｜处置：类修 — 把「入队准入」抽成一个共享函数，两条路径都过。

## 修法

把容量检查抽成 assertQueueCapacity() 或 tryEnqueue()；answer() 在 persist 前检查，超限抛 QUEUE_SATURATED（保留挂起状态不变）。

## 修复判据

- 4 挂起 job：answer 第 2 个起就 QUEUE_SATURATED，且挂起 job 仍可 answer/abort。
- 现有 N26 对 queued 上限的测试保持绿。
- 排队 drain 后恢复入队。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-947 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-947",
    "exit": 1,
    "output": "AssertionError: Missing expected rejection. — assert.rejects(() => reply(2)) at service-idempotency.spec.ts:504 (1 failed | 13 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-947",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
