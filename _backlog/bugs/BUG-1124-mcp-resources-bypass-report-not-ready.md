---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1124：MCP Resources 仍放行 5/7 未就绪工件且无警示横幅（BUG-1072 未闭环）

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.04 双入口（Tools vs Resources）差分对比。

## 症状

`service.getReportView` 拦截全部未就绪工件（`REPORT_NOT_READY`），但 `tools.ts:174` 仅拦截 `readable`/`final`；`running`/`failed`/`aborted` 期间直接读 `findings`/`review`/`readiness`/`evidence_list`/`evidence` 不仅成功返回，且无未核验警示横幅。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：mcp（mcp/src/tools.ts:165-192 vs mcp/src/service.ts:1312-1329） / ② 行为
- DSH 不变量：fail-loud — Tool 与 Resource 两面必须共享同一交付状态门
- 触及面：mcp 公共行为
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：`readResourceSafe` 写死 `if (artifact === "readable" || artifact === "final")` 未与 `getReportView` 同源。

## 牵出的失败类

同机制第 2 次（BUG-1072 未闭环）｜处置：实例修。

## 修法

移除两项硬编码限制，让所有 7 类工件统一复用 `getReportView` 的状态门与横幅逻辑。

## 修复判据

- `running`/`failed`/`aborted` 下 `resources/read` 任意 7 类工件均返回 `REPORT_NOT_READY`。
- 负控：`delivered` 与 `partial_unverified`（带横幅）仍可读。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/tools.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1124\" mcp/tests/unit/service-idempotency.spec.ts",
    "exit": 1,
    "output": "AssertionError: running 态读取 findings/review/readiness/evidence 未返回 REPORT_NOT_READY"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1124\" mcp/tests/unit/service-idempotency.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
