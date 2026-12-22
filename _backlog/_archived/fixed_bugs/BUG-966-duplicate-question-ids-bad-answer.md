---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-966：重复 question id 原样进入 auto answers → 同一 id 回两次 → SDK parseHostAnswer 以 BAD_ANSWER 拒绝（提问工具直接失败）

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/sdk-runner.ts:119-148` 的 normalizeQuestionItems 不查重 + hitl-resolver.ts:214-216 每题一答；对照 `vendor/dsh/packages/sdk/server/src/user-questions.ts:76` 的 id==unique 校验。PoC：`runtime/classics-round4/mcp-hitl-sdk/poc-05-duplicate-ids.ts`。

## 症状

问题数组里两个 id:'research_type' 的题：resolveHitlQuestion 生成两个同 id 的 answer；SDK parseHostAnswer 会判 accept=false（ids.size === answers.length 不成立）→ BAD_ANSWER。ask_user_question 工具直接失败而非回退到 suspend。

## 分诊与授权

- 严重级：P2 — 重复 question id 未在入口归一/拒绝，自动答复形态违反 SDK 的「每 id 恰好一次」契约；提问工具以 BAD_ANSWER 挂掉。
- 表面 / 边界：mcp/sdk-runner / ② 行为
- DSH 不变量：fail-loud — 入口应拒/归一重复 id，回复必须满足 SDK 的每 id 恰好一次
- 触及面：none — `mcp/src/sdk-runner.ts:119-148` 的 normalizeQuestionItems
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-hitl-sdk/poc-05-duplicate-ids.ts`

```text
decision = {"action":"reply","cardKind":"hitl1_intake","answers":[{"id":"research_type",...},{"id":"research_type",...}],...}
sdk parseHostAnswer would accept = false
EXPECTED: one answer per unique question id; OBSERVED: two answers share id research_type -> BAD_ANSWER
```

## 根因（假设 → 已证）

已证：normalizeQuestionItems（sdk-runner.ts:119-148）直接用传入 id，不去重；resolveHitlQuestion 是 input.questions.map(...)（hitl-resolver.ts:214-216），所以 2 个同 id 题产生 2 个同 id 答案。SDK 的 parseHostAnswer 要求每 id 只出现一次且数量等于问题数（user-questions.ts:76）。

## 牵出的失败类

- 同机制第 1 次（C4 输入边界 / SDK 形状）｜处置：类修 — 归一阶段做 id 去重或拒绝重复 id。

## 修法

normalizeQuestionItems 对重复 id 去重（或标 malformed → suspend）；发出回复前按 SDK 的 answer 形状校验一遍；补重复 id 的用例。

## 修复判据

- duplicate id 的 ask 不产生重复 answer（拒或 suspend）。
- 正常唯一 id 的多题答案原样。
- SDK 侧 BAD_ANSWER 不再出现。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-966 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/sdk-runner.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-966",
    "exit": 1,
    "output": "AssertionError: Expected values to be strictly deep-equal: actual ['research_type', 'research_type', 'depth'] vs expected ['research_type', 'depth'] (1 failed | 15 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-966",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
