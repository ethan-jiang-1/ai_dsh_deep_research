---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-960：partial_unverified 的 UNVERIFIED 大横幅只在 tool 的 report/final 有——resources 的 findings/review 没有；tool 的同样 artifact 却有

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/tools.ts:172-175`：banner 条件 artifact === 'readable' || artifact === 'final'；而 getReportView 对所有 text/markdown 都加。PoC：`runtime/classics-round4/mcp-artifacts/poc-06-partial-banner-resource-gap.ts`。

## 症状

partial_unverified job：research_report(view='artifact', artifact='findings'|'review') 的 content 以 banner 开头；对同 artifact 的 resources/read 文本开头没有 banner（# Findings / # Critic Review）。evidence 资源也没有。report 资源有。

## 分诊与授权

- 严重级：P1 — 同一份未验证工件经 Resource 镜像读出时丢了「未验证」警示——只读消费者若走 resource 会以为它通过检查。
- 表面 / 边界：mcp/tools / ② 行为
- DSH 不变量：fail-loud — partial 警示必须与 tool 投影一致，不能因入口不同而消失
- 触及面：none — `mcp/src/tools.ts:172-175` 的 readResourceSafe banner 条件
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-artifacts/poc-06-partial-banner-resource-gap.ts`

```text
status: partial_unverified
artifact=findings
  tool content starts with banner: true
  resource text starts with banner: false
artifact=review
  tool content starts with banner: true
  resource text starts with banner: false
report resource starts with banner: true
```

## 根因（假设 → 已证）

已证：readResourceSafe 的 needsBanner 只在 artifact === 'readable' || artifact === 'final' 时成立（tools.ts:172-175）；getReportView 的 banner 条件是 raw.mimeType === 'text/markdown'（service.ts:980-983）。同一次展出的同一 findings/review 文本只在一边带警示。

## 牵出的失败类

- 同机制第 1 次（C2 消费者/投影不一致）｜处置：类修 — banner 判定抽成 shared，resource 和 tool 共用。

## 修法

让 readResourceSafe 的 needsBanner 用与 getReportView 相同的条件（isUnverified && text/markdown），至少覆盖 findings/review/evidence；把 banner 逻辑收敛一处。

## 修复判据

- partial_unverified 下 findings/review/evidence 的 resource 文本都以 banner 开头。
- readable/final 仍带 banner 且不重复。
- delivered job 的任何资源不带 banner（负控）。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-960 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/artifacts.ts",
    "mcp/src/service.ts",
    "mcp/src/tools.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-960\"",
    "exit": 1,
    "output": "AssertionError: findings resource 必须以 UNVERIFIED 横幅开头 — service-idempotency.spec.ts:1463 (1 failed | 29 skipped (30))"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-960\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
