---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-982：research_report(artifact='final') 的 resourceUri/resource_link 是 /report，但 /report 模板服务的是 readable——链接读到的不是刚返回的审计终稿

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/service.ts:906-917`（final 分支硬编码 resourceUri=/report）与 :936-938（readable 同 URI）、`mcp/src/tools.ts:522`（/report template → artifact='readable'）。PoC：`runtime/classics-round4/docs-consumer/final-resource-link-mismatch.ts`。

## 症状

把 readable-v1 改成与 v1 不同的正文后：artifact='final' 的 content 是审计终稿，其 resourceUri→deep-research://jobs/<id>/report；对该 URI 的 resources/read 返回 readable 版（equalsFinalViewContent=false）。两者共用同一个 URI。

## 分诊与授权

- 严重级：P2 — final 和 readable 两个不同工件映射到同一资源 URI，artifact='final' 的 resource_link 按提示去读会静默拿到另一个文档。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — 返回的 resourceUri 必须解析回与本次 content 相同的字节（identity round-trip）
- 触及面：none — `mcp/src/service.ts:906-917` + `mcp/src/tools.ts:522`
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/docs-consumer/final-resource-link-mismatch.ts`

```text
{
  "finalView": {"artifact":"final","resourceUri":"deep-research://jobs/drj_.../report","hasAuditFinalMarker":true},
  "reportResourceServes": {"artifact":"readable","hasReaderMarker":true,"equalsFinalViewContent":false},
  "readableViewSameUri": true
}
```

## 根因（假设 → 已证）

已证：readJobArtifactRaw 的 artifact==='final' 分支读 finalFiles.audit 但硬编码 resourceUri: .../report（service.ts:917）；readable 分支也产出同一 URI（:936-938）。registerJobResource('job-report','report','readable',...)（tools.ts:522）把 /report 绑到 readable；没有 /final 模板。

## 牵出的失败类

- 同机制第 1 次（C3 双投影 / URI 身份）｜处置：类修 — 每个 artifact 一个独立、可 round-trip 的资源 URI。

## 修法

给 final 注册独立模板（如 .../final）并让它读 audit；或让 /report 按请求的 artifact 分辨。最简：final 分支的 resourceUri 改成真正读 final 的模板。

## 修复判据

- final 的 resourceUri/resources.read 返回与 content 同一文本。
- readable 仍走 /report。
- resource_link 的 uri 与 mime/name 一致。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-982 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/src/tools.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-982\"",
    "exit": 1,
    "output": "AssertionError: Expected values to be strictly equal: actual 'deep-research://jobs/drj_b918e0814fbf46e0/report' !== expected 'deep-research://jobs/drj_b918e0814fbf46e0/final' — service-idempotency.spec.ts:1592 (1 failed | 29 skipped (30))"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-982\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
