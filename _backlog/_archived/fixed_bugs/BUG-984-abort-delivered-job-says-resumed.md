---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-984：对已 delivered 的 job 调 research_answer(action='abort')：返回 successful + nextAction「Answer accepted and job ... resumed」

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/tools.ts:382-384` 的 nextAction 只看 job.status === 'aborted'，而 service.ts:1110-1112 对终态 abort 直接 return 原 job。PoC：`runtime/classics-round4/mcp-wire/validate.ts`。

## 症状

delivered 的 job 上调 abort → structuredContent status:'delivered'，nextAction 却是 Answer accepted and job drj_... resumed。它哪里也没 resume。

## 分诊与授权

- 严重级：P2 — abort 终态 job 的 nextAction 撒谎（说 resumed），可能把调用方导去等一个不会再动的 delivered job；abort 语义没有「已是终态」的明确反馈。
- 表面 / 边界：mcp/tools / ② 行为
- DSH 不变量：fail-loud — nextAction 要按真实结果：终态 abort 应说明 no-op/already terminal
- 触及面：none — `mcp/src/tools.ts:382-384` + `service.ts:1110-1112`
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-wire/validate.ts`

```text
{"jobId":"drj_...","status":"delivered","updatedAt":"...",
 "nextAction":"Answer accepted and job drj_... resumed. Call research_status(jobId=\"...\", waitSeconds=20) to track progress."}
```

## 根因（假设 → 已证）

已证：abortJob 对 isTerminalStatus(job.status) 直接 return job（service.ts:1110-1112）；tools 的 research_answer nextAction 只区分 job.status === 'aborted'，其余（含 delivered/partial/failed）都走 Answer accepted ... resumed 文案（tools.ts:382-384）。

## 牵出的失败类

- 同机制第 1 次（C11 文案/契约漂移）｜处置：实例修 — 对 abort 的返回按「already terminal」专门文案（或错误码）。

## 修法

在 tools 的 abort 分支检查执行后 status：对已是终态返回 Job is already <status>; abort is a no-op 的 nextAction；至少不要写 resumed。

## 修复判据

- 对 delivered/partial/failed 的 abort 不再出现 resumed。
- 对 running/suspended 的 abort 仍 Job aborted cleanly。
- 正常 abort 语义与 N13 不变。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-984 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/tools.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-984\"",
    "exit": 1,
    "output": "AssertionError: delivered abort 不得声称 resumed：Answer accepted and job drj_7ea6eea681a441b5 resumed. Call research_status(jobId=\"drj_7ea6eea681a441b5\", waitSeconds=20) to track progress. — service-idempotency.spec.ts:1691 (1 failed | 29 skipped (30))"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-984\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
