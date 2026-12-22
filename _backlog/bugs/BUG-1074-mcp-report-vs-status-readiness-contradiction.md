---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1074：getReportView 混用实时磁盘 readinessDetails 与持久化 verified——同份 JSON 自相矛盾且背离 getStatusView

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：对比 `service.ts:805`（`getStatusView`）与 `service.ts:1302-1335`（`getReportView`）。

## 症状

交付后若盘上 `review/readiness.json` 被改/损坏，`getStatusView` 返回 `verified: true, readiness: "PASS", readinessDetails: { status: "PASS" }`，而 `getReportView` 同份响应返回 `verified: true, readiness: "PASS", readinessDetails: { status: "FAIL" | "UNCONFIRMED" }` 自相矛盾。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：mcp（mcp/src/service.ts） / ② 行为
- DSH 不变量：fail-loud — 同一任务的 `verified` / `readiness` / `readinessDetails` 必须来自单一权威快照
- 触及面：mcp 公共行为 / 双投影一致
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现 — 读码确认 `service.ts:805` 取持久化优先而 `:1302-1335` 直取实时 `raw.inspected.readinessDetails`

```text
// service.ts:805  getStatusView: job.report?.readinessDetails ?? inspected.readinessDetails
// service.ts:1302 getReportView: raw.inspected.readinessDetails (diverges from job.report.readiness & verifiedOf(job))
```

## 根因（假设 → 已证）

已证：修复 `BUG-952` 时只收口了 `verifiedOf`，漏对齐 `readinessDetails` 的权威来源。

## 牵出的失败类

- 同机制第 2 次（BUG-952 双投影残余）｜处置：类修。

## 修法

抽取单一 `readinessSnapshotOf(job, inspected)` 供 `getStatusView` 与 `getReportView` 共用，保证三字段同源。

## 修复判据

- 交付后篡改/损坏盘上 `readiness.json` 时，`getStatusView` 与 `getReportView` 的 `verified`/`readiness`/`readinessDetails` 完全一致且不自相矛盾。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1074",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1074",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
