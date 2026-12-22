---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1069：0f724974 修漏（BUG-966）：含首尾空白的重复 question.id 永久死锁 research_answer(reply_question)

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：围绕 BUG-966 构造 `"research_type"` 与 `" research_type "`；动态复现。

## 症状

`normalizeQuestionItems` 用未 trim 的 `rec.id` 去重，放行两条条目；`service.ts` 按 `.trim()` 校验，送两项报 `DUPLICATE_QUESTION_ID`、送一项报 `INCOMPLETE_ANSWERS`，任务永久卡死在 `suspended`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：mcp（mcp/src/sdk-runner.ts · service.ts） / ② 行为
- DSH 不变量：fail-loud — 归一化键与校验键必须同源 trim
- 触及面：mcp 公共行为（`0f724974` 不完整修复）
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `normalizeQuestionItems`

```text
normalizeQuestionItems([
  { id: 'research_type', question: 'Q1', options: [{ label: 'a' }] },
  { id: ' research_type ', question: 'Q2', options: [{ label: 'b' }] },
])
// Actual: len=2, ids=['research_type',' research_type ']  (Expected: len=1 or rejected)
```

## 根因（假设 → 已证）

已证：`mcp/src/sdk-runner.ts:119-135` 未在 `seenIds.has(id)` 和保存前执行 `.trim()`。

## 牵出的失败类

- 同机制第 2 次（BUG-966 不完整修复）｜处置：类修。

## 修法

在 `normalizeQuestionItems` 入口统一 `const id = rec.id.trim()` 再做去重、空串检查与存储。

## 修复判据

- `"research_type"` 与 `" research_type "` 被归并/拒收，不再死锁 `validateReplyQuestionInput`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/sdk-runner.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1069",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1069",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
