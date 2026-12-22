---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-946：dispose() 清空 queue 却把排队的 job 永久留在 queued——不再执行也无人能再推进

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/service.ts:1300-1315`：`this.queue.length = 0` 与 `activeControllers.abort` 的覆盖面。PoC：`runtime/classics-round4/mcp-service/poc-02-dispose-queued.ts`。

## 症状

dispose() 后 running job → aborted，但 queued job 的 status 仍是 queued（磁盘 job.json 也是 queued）；getStatusView 照旧给 nextAction: Job is queued...；waitForQuiescent 以 WAIT_TIMEOUT 返回。队列已清空、service 已 disposed，该 job 永远不可能再运行。

## 分诊与授权

- 严重级：P1 — 非终态 job 在优雅关闭后永远占着 queued 状态（假活），调用方无法分辨「排队中」和「已取消/已崩溃」。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — 已放弃的排队 job 必须显式落终态，不能留假 queued
- 触及面：none — `mcp/src/service.ts` 的 queue/dispose 路径
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-service/poc-02-dispose-queued.ts`

```text
before dispose: running queued
after dispose : aborted queued
queued job.json on disk after dispose: queued
getStatusView nextAction: Job is queued. Call research_status(jobId, waitSeconds=20)...
waitForQuiescent: WAIT_TIMEOUT
queued job can never run: queue was cleared and answer/inquire now throw SERVICE_DISPOSED
```

## 根因（假设 → 已证）

已证：`dispose()`（service.ts:1301-1302）只 `this.queue.length = 0`，随后只 abort activeControllers 里的在飞 job（:1312-1314）。排队 job 没有 controller，也未被 persist 成终态；pumpQueue() 的 disposed guard 又不会再取它。

## 牵出的失败类

- 同机制第 1 次（C5 生命周期 / 队列排空）｜处置：类修 — dispose 必须先把 queue 中所有 job 落显式终态再清队列。

## 修法

dispose() 遍历 queue 里的 jobId（及所有非终态 job），persist 成 aborted/failed（带 code）后再清队列；或给 queued 一个 cancelled 状态语义。

## 修复判据

- dispose 后 queued job 读回是终态（aborted 或 failed，带 code），不是 queued。
- getStatusView.nextAction / 磁盘 job.json 与 live 状态一致。
- running job 的中止隔离（N13）保持绿。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-946 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-946",
    "exit": 1,
    "output": "Expected: \"aborted\" Received: \"queued\" — assert.equal(after.status, 'aborted') at service-idempotency.spec.ts:458 (1 failed | 13 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-946",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
