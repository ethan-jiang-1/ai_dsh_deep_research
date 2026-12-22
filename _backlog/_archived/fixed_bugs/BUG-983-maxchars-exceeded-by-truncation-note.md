---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-983：schema 说 maxChars 是「单次返回字符上限」，实际 content 还在切片后追加 ~218 字的截断尾注：maxChars=256 → content 474 字

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/schemas.ts:311` 的 description 与 `mcp/src/artifacts.ts:566-572`：先 slice 再拼 ...[truncated ...]，returnedChars 只算 slice。PoC：`runtime/classics-round4/mcp-wire/maxchars-probe.ts`。

## 症状

maxChars:256 → returnedChars:256 但 contentLength:474（多 218 的尾注），hasMore:true。调用方按 maxChars 做上下文预算会被突破；returnedChars !== content.length 也未在 README 明说。

## 分诊与授权

- 严重级：P2 — 上层调用方的预算被尾注击穿；returnedChars/content 的长度语义与 schema description 不一致。
- 表面 / 边界：mcp/artifacts / ② 行为
- DSH 不变量：fail-loud — 声明的上限应对 content 成立，或明确区分 slice 与注记长度
- 触及面：none — `mcp/src/artifacts.ts:566-572` 的 paginateArtifactText
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-wire/maxchars-probe.ts`

```text
{
  "maxCharsRequested": 256,
  "returnedChars": 256,
  "contentLength": 474,
  "exceedsMaxChars": true,
  "hasMore": true,
  ...
}
```

## 根因（假设 → 已证）

已证：paginateArtifactText 在 hasMore 时 content = slice + truncationNote（artifacts.ts:566-568），但 returnedChars = slice.length（:572）；maxChars 只作用于 slice，add-on 不计入上限。schema description 写 maximum characters to return per call。

## 牵出的失败类

- 同机制第 1 次（C4 计数边界 / C11 文档）｜处置：实例修 — 让 add-on 占用预算，或文档改口径。

## 修法

两种修法选一：(a) 把 slice 长度减掉尾注长度，使 content.length ≤ maxChars；(b) 文档明确 returnedChars 是切片长度、content 含说明。

## 修复判据

- 任意 maxChars（≥256）下 content.length ≤ maxChars（若选 a）；或 returnedChars 与 content.length 口径一致并有文档。
- offset 拼接守恒（现有分页测试）。
- hasMore/nextOffset 仍正确。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-983 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/artifacts.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-983\"",
    "exit": 1,
    "output": "AssertionError: maxChars=256 时 content.length=458 必须 ≤ 上限 — service-idempotency.spec.ts:1640 (1 failed | 29 skipped (30))"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-983\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
