---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1075：0f724974 回归（BUG-954）：waitForStatusChange 每 waiter 10 Hz 同步全盘扫描阻塞事件循环

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：JiTTests 审查 `0f724974` 新增的 `viewPollTimer`（`service.ts:918-925`）。

## 症状

每个并发 `research_status(waitSeconds=25)` 都启一个 `setInterval(100ms)` 调 `getStatusView` → `inspectBundleState`（全量同步 `readdir`/`lstat`/`realpath`/`readFileSync` 所有文档与证据卡）。10–20 个并发 waiter 即在单线程产生每秒数千次同步 FS 调用，打爆 HTTP/stdio 响应。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：mcp（mcp/src/service.ts） / ② 行为
- DSH 不变量：fail-loud — 长轮询等待不得按 waiter 数量放大同步 FS I/O 造成 DoS
- 触及面：mcp 公共行为（`0f724974` 回归）
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需基准压测） — 读码确认 `service.ts:918-925`

```text
// service.ts:918-925: per-waiter setInterval(() => derivedViewChanged(), 100) calling full sync inspectBundleState
```

## 根因（假设 → 已证）

已证：修复 `BUG-954`（漏醒盘面 stage）时直接上了无节流、无共享的每 waiter 100ms 同步轮询。

## 牵出的失败类

- 同机制第 1 次（`0f724974` 性能回归）｜处置：类修。

## 修法

改用按 `jobId` 共享的单一低频 watcher/节流轮询（如 ≥1000ms 且仅在有 waiter 时存活，无 live 事件时按需触发），优先由 `onProgress` 事件驱动唤醒。

## 修复判据

- 10 个并发 waiter 等待 2s 时 `inspectBundleState` 调用次数按任务共享（非 10×20=200 次）；盘面 stage 变动仍可在合理延迟内唤醒。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1075",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1075",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
