---
status: 修复落地
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1083：MCP abortJob 与 reply_question 竞态导致孤儿 SDK worker 失控且任务永久写死 aborted

> 严重级别：P0｜发现：2026-12-23｜状态：修复落地（Wave 0 P0 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.03 状态机交错推演（abort × suspend × reply_question 竞态）。

## 症状

当 `abort` 与 `user-question/ask` 几乎同时抵达时，`triggerEarly` 吞掉 `onAbort` 返回 `suspended`；调用方随后 `reply_question` 启动 `task2`/`controller2` 设为 `running`，但 `abortJob` 从 `await task1` 醒来后未核对任务代际/controller 即把状态强写为 `aborted`，且从未 abort `controller2`。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/隔离/可用性主路径，须优先处理
- 表面 / 边界：mcp（mcp/src/service.ts:1480-1507 · mcp/src/sdk-runner.ts:242-255） / ② 行为
- DSH 不变量：fail-loud — 终态与取消必须绑定任务代际，禁止遗留无主子进程
- 触及面：mcp 公共行为 / 进程生命周期
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（代码路径已证，可经可控 fake runner/屏障复现）— `abort` 挂在 `await task1` 期间完成 `suspended -> reply_question -> task2(running)`，恢复后 `service.ts:1505` 无条件写 `aborted`。

## 根因（假设 → 已证）

已证：`sdk-runner.ts:248` 仅保留首个 `earlyExit`；`service.ts:1495-1505` 仅判断 `isTerminalStatus(latest.status)`，不核对 `this.inflightTasks.get(jobId) === inflight` 或 `controller` 引用身份。

## 牵出的失败类

同机制第 1 次（MCP 异步取消竞态）｜处置：类修。

## 修法

给每次执行绑定单调 `generation`；`abort` 优先于 `suspended`；`abortJob` 醒来后仅在代际未变更时写 `aborted`（否则拒绝覆盖或连带 abort 新一代）。

## 修复判据

- 交错序列下绝不出现 `job.status === "aborted"` 而 `controller2` 未 abort / `task2` 存活。
- 负控：普通 `running` 态 `abort` 仍及时中止并落终态。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/src/sdk-runner.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-1083\"",
    "exit": 1,
    "output": "task2Signal?.aborted false !== true"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-1083\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
