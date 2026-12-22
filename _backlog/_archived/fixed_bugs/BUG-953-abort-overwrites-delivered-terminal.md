---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-953：晚到 abort 覆盖已落盘的 delivered：waiter 先看到 delivered，最终 record 变 aborted（终态→终态）

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/service.ts:1120-1134` 的 abortJob：await inflight 后只检查 status==='aborted'，没查其它终态；对比 runSingle 的 delivered persist（:1231-1249）。PoC：`runtime/classics-round4/mcp-service/poc-09-abort-overwrites-delivered.ts`。

## 症状

runner 在 abort 到达的同时返回 completed：runSingle 先 persist delivered（waiter 已 observe delivered），abortJob await 完后把同一 record 改成 aborted（保留 report）。最终 getStatus 为 aborted、getReportView 抛 REPORT_NOT_READY。

## 分诊与授权

- 严重级：P1 — 终态不可逆是状态机不变量；一个到达并已广播的 delivered 被 abort 覆写为 aborted（report 还在但不可读）。真实 SdkResearchRunner 的 Promise.race 也能在被 abort 时先拿到 idle。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — 磁盘上已落终态不得被后到操作覆写；已广播 delivered 不能返回 aborted
- 触及面：none — `mcp/src/service.ts` 的 abortJob/runSingle 竞态
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-service/poc-09-abort-overwrites-delivered.ts`

```text
before abort: running
answer(abort) returned: aborted | report present: true
waiter observed: { ... status: 'delivered', reportReady: true ... }
final status: aborted
BUG: a completed delivery was first persisted (waiter saw delivered) then overwritten to aborted
```

## 根因（假设 → 已证）

已证：abortJob 在 await inflight（:1120-1123）之后只做 if (latest.status === 'aborted') return latest（:1125）；若 runSingle 已完成并 persist delivered，则不进入该分支，继续构造 status:'aborted' 并 persist（:1126-1133）。isTerminalStatus(latest.status) 从未在此检查。

## 牵出的失败类

- 同机制第 1 次（C5 竞态 / 终态不可逆）｜处置：类修 — abortJob 在 await 后对全部终态短路，并用共享终态谓词。

## 修法

await inflight 后用 isTerminalStatus(latest.status) 短路 return latest；补「run 完成 vs abort 同时」竞态用例，断言先落 delivered 后不再改变。

## 修复判据

- 该竞态下 delivered 不被覆盖，abort 返回 delivered（或 JOB_ALREADY_TERMINAL），waiter 不见 delivered→aborted。
- 正常在飞 abort（N13）仍 aborted，兄弟任务不受影响。
- 终态不可逆 PBT 增新路径。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-953 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-953",
    "exit": 1,
    "output": "Expected: \"delivered\" Received: \"aborted\" — assert.equal(aborted.status, 'delivered') at service-idempotency.spec.ts:621 (1 failed | 13 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-953",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
