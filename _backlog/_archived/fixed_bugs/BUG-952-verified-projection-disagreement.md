---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-952：同一个 delivered job：research_list 说 verified=true，research_status/research_report 说 false

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读出三处 verified 表达式：service.ts:561（status，report.verified ?? inspected.verified）、:1001（report，同）、:689（list，report.verified === true || report.readiness === 'PASS'）。PoC：`runtime/classics-round4/mcp-service/poc-08-verified-two-projections.ts`。

## 症状

一个 delivered 的 report { readiness: 'PASS', verified: false } 经 ResearchRunner seam 构造后：getStatusView.verified=false，getReportView.verified=false，而 research_list.jobs[].verified=true。

## 分诊与授权

- 严重级：P2 — 投影不一致；下游按 research_list 得到的 verified 与 report 内的 verified 不同（且 list 用的 readiness==='PASS' 绕过了 verified）。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — 同一 job 的 verified 只有一个判据
- 触及面：none — `mcp/src/service.ts` 的三处 verified
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-service/poc-08-verified-two-projections.ts`

```text
report.readiness = PASS  report.verified = false
getStatusView.verified = false
getReportView.verified = false
listJobs.verified     = true
BUG: same delivered job is verified=false in status/report but verified=true in research_list
```

## 根因（假设 → 已证）

已证：listJobs 的表达式带 || readiness === 'PASS'，另两处只认 report.verified ?? inspected.verified。生产 SdkResearchRunner 当前从同一 inspected 同置 verified/readiness，所以暂未遇到；但 verified?: boolean 可选、旧 job.json、任意外部 ResearchRunner 均可产生此既有输入。

## 牵出的失败类

- 同机制第 1 次（C3 双投影 / 同一事实多表达式）｜处置：类修 — 抽 verdict-to-verified 单个 helper，三处都调用。

## 修法

抽 verifiedOf(job, inspected)（或 reportVerifiedOf(report)）作为唯一判据给 status/report/list 共用；同时用显式类型收窄 report.verified 必填。

## 修复判据

- 构造的 {readiness:PASS,verified:false} job 三个面都返回同一值。
- delivered/PASS 正常 job 仍三处 true。
- list 逐项与 status 逐项一致。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-952 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-952",
    "exit": 1,
    "output": "AssertionError: listJobs 不得用 readiness===PASS 绕过 report.verified\ntrue !== false — delivered report {readiness:'PASS', verified:false} 经 getStatusView/getReportView 得 false，listJobs 得 true（service-idempotency.spec.ts:1072，1 failed | 19 skipped）"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-952",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
