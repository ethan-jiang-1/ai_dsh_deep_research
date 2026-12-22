---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1072：MCP Resources 直读绕过 REPORT_NOT_READY 门且对 running/failed/aborted 草案不贴未验证横幅

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：对照 `service.getReportView`（`:1246-1255`）与 `readResourceSafe`（`tools.ts:165-184`、`service.ts:1045-1240`）。

## 症状

任务在 `running`/`failed`/`aborted` 态时，`research_report` 正确返回 `REPORT_NOT_READY`，但 `resources/read("deep-research://jobs/{jobId}/report")` 等 6 条 URI 无状态门直接返回原始未审草案且无任何警示横幅。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：mcp（mcp/src/tools.ts · service.ts） / ② 行为
- DSH 不变量：fail-loud — Tool 与 Resource 两面须守同一交付状态门与披露横幅
- 触及面：mcp 公共行为 / 双投影一致
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（读码确认零状态门） — 对照 `tools.ts:165-184` 与 `service.ts:1045-1255`

```text
// service.ts:1246-1255 blocks non-delivered/partial_unverified in getReportView
// readResourceSafe -> readJobArtifactRaw has NO status gate; banner only checks 'partial_unverified'
```

## 根因（假设 → 已证）

已证：Resource 读路径未共享 `getReportView` 的终态校验；横幅谓词只认 `partial_unverified` 漏掉其余未终结/失败态。

## 牵出的失败类

- 同机制第 2 次（BUG-960 同源：Tool vs Resource 投影分裂）｜处置：类修。

## 修法

给 `/report` 与 `/final` resource 补同源状态门（非终态报 `REPORT_NOT_READY`），对允许中途读的工件在非 `delivered` 态统一加显式未验证/未完成警示头。

## 修复判据

- `running`/`failed`/`aborted` 态调 `resources/read .../report` 被拒或显式带未完成警示（与 `research_report` 契约对齐）；`delivered` 态无干扰。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/tools.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1072",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1072",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
