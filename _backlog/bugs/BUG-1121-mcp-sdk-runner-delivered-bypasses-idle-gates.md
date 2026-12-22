---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1121：SdkResearchRunner 在 deliveredPath !== null 时跳过全部 4 道 idle 安全门，FAIL/报错仍标 delivered

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.07 验证器绕过审计（`sdk-runner.ts` × `research-projection.ts`）。

## 症状

只要曾发过 `deliverables/presented`（同回合或无 `data.turn` 重开未清 `deliveredPath`），即使后续 `blockedByGuard !== null`、`lastTurnError !== null`、`!hasFinalArtifact` 或 `review/readiness.json` 变成 `FAIL`，`sdk-runner` 全部跳过检查并返回 `status: "delivered"`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：mcp（mcp/src/sdk-runner.ts:442-525 · research-projection.ts:255-268） / ② 行为
- DSH 不变量：fail-loud — 终态交付必须核验当前最新盘面与健康状态
- 触及面：mcp 公共行为
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：四条安全门均附带 `&& finalView.deliveredPath === null`；且 `research-projection` 不清同 slug 的 `deliveredPath`。

## 牵出的失败类

同机制第 1 次（RE-31 副作用/终态漏洞）｜处置：类修。

## 修法

去掉 `blockedByGuard`/`lastTurnError`/`!hasFinalArtifact`/`reviewNotPassed` 上的 `deliveredPath === null` 豁免（或仅对经核实未重开且盘上最新审过版本成立）。

## 修复判据

- `deliveredPath !== null` 但 `readiness: FAIL` / 终稿被删 / 守卫熔断 / 回合报错时，均不得返回 `status: "delivered"`。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/sdk-runner.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1121\" mcp/tests/unit/service-idempotency.spec.ts",
    "exit": 1,
    "output": "AssertionError: blockedByGuard/lastTurnError/!hasFinalArtifact/reviewNotPassed bypassed by deliveredPath === null"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1121\" mcp/tests/unit/service-idempotency.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
