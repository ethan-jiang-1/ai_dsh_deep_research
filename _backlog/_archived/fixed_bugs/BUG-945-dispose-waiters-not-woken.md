---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-945：dispose() 不唤醒已挂起的 waitForStatusChange 等待者——长轮询一直挂到 waitSeconds 超时

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/service.ts:630-638` 的 `onChange` 唤醒谓词与 `:1303-1311` 的 `dispose()` 循环，对照 V2 Note「dispose() 唤醒所有等待者」。PoC：`runtime/classics-round4/mcp-service/poc-01-dispose-wait.ts`。

## 症状

`dispose()` 在 <60ms 内 resolve，但一个正在 `waitForStatusChange(jobId, waitSeconds=6)` 的等待者仍被挂满 **6,003ms** 才返回（status=aborted）。最大 waitSeconds=25 时，HTTP/stdio 关闭最多被拖 25s。

## 分诊与授权

- 严重级：P1 — 生命周期契约（dispose 必须唤醒全部 waiter）被违反；shutdown 场景下调用方被无谓阻塞最多 25s。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — 关闭信号必须让所有等待者立即看到终局，不能靠等待者自己的超时
- 触及面：none — `mcp/src/service.ts` 的 watch/dispose 路径
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-service/poc-01-dispose-wait.ts`

```text
job status at wait start: running
dispose() resolved at +52ms
waitForStatusChange returned after 6003ms; status=aborted
dispose was invoked at +51ms; waiter still blocked 5952ms after dispose
BUG: waiter hung until its waitSeconds timer expired
```

## 根因（假设 → 已证）

已证：`dispose()`（service.ts:1303-1311）对每个 listener 只调用 `cb(rec)` 传当前记录；`onChange`（:630-638）只在 `status/liveStage/hitlLog.length` 相对订阅时发生变化才 `cleanup()`。等待中 job 的记录未变 → 不唤醒；随后 `changeListeners.clear()`，之后 abort 落盘的 `aborted` 也没 listener 可通知。

## 牵出的失败类

- 同机制第 1 次（C5 生命周期 / waiter 清理）｜处置：类修 — dispose 直接结束 waiter，不依赖记录差分。

## 修法

在 `waitForStatusChange` 里同时监听 service 级 dispose 信号（或让 dispose 对每个 listener 显式传 disposed 标志并强制 cleanup）；listener/timer 清理路径与 N19 共用。

## 修复判据

- dispose 后 <100ms 内等待者返回，view 反映 `aborted`。
- 正常状态/阶段跃迁仍即时唤醒（N19 + 无 dispose 的负控）。
- dispose 后 changeListeners 为空、无残留 timer。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-945 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-945",
    "exit": 1,
    "output": "AssertionError: dispose 后等待者应立即返回，实耗 1938ms — service-idempotency.spec.ts:436 (1 failed | 13 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-945",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
