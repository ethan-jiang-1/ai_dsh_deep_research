---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-948：answer(answers[]) 不校验子题 id / 覆盖率 / 选项合法性，prompt 却宣称「已按题号回答全部问题」

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/service.ts:733-747` 的回答校验与 :198-220 的 formatCallerAnswerPrompt；对照 research_answer 描述「matching each QuestionItem.id」。PoC：`runtime/classics-round4/mcp-service/poc-04-answer-validation.ts`。

## 症状

interactive_bridge 的 2 题 HITL1（research_type、depth）只答 1 题 → 接受；answers:[{id:'totally_not_a_question_id', selected:['not an option label']}] → 也接受。两例恢复后送给 Lead 的 prompt 都写 [外部调用方已按题号回答全部问题]。

## 分诊与授权

- 严重级：P1 — 多题回答的 id/覆盖率/选项成员完全不设防，模型被错误告知「全部问题已回答」，可把未答或伪造的答案当用户决定推进。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — 多题回答必须对 pendingQuestion.questions 做成员/覆盖校验，喂给 Lead 的「全部」措辞必须有据
- 触及面：none — `mcp/src/service.ts` 的 answer 校验与 prompt 生成
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-service/poc-04-answer-validation.ts`

```text
PARTIAL ANSWER ACCEPTED. resumed prompt sent to runner:
[外部调用方已按题号回答全部问题，questionId=q-drj_...-hitl1a]
- research_type: 已选=comparison（方案比较）
...
BOGUS SUB-QUESTION ID + BOGUS OPTION ACCEPTED. resumed prompt:
- totally_not_a_question_id: 已选=not an option label
BUG: answer() never validates answers[].id against pendingQuestion.questions, nor coverage/options
```

## 根因（假设 → 已证）

已证：hasAnswersArr（service.ts:734-738）只要求「item.id 非空 + selected/custom 有一个非空」就放行；没有和 pendingQuestion.questions[].id 求交集/查重/全覆盖，也没有对 selected 是否在 options 里做检查。formatCallerAnswerPrompt（:205-214）无条件写「已按题号回答全部问题」。

## 牵出的失败类

- 同机制第 1 次（C1 fail-open / 多题回答校验）｜处置：类修 — answer 入口按 pending 问题清单做 id/覆盖/选项校验。

## 修法

用 pendingQuestion.questions 做白名单：未知 id / 重复 id / 漏题 / 非法选项 → 明确错误码（UNKNOWN_QUESTION_ID / INCOMPLETE_ANSWERS / INVALID_OPTION）；只有全覆盖才写「全部问题」。

## 修复判据

- 1/2 题、伪造 id、非法 label 都被拒（错误码稳定）。
- 合法全量 answers[] 与单题简写仍成功（N18）。
- prompt 不再出现无据的「全部问题」。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-948 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-948",
    "exit": 1,
    "output": "AssertionError: Missing expected rejection. — service-idempotency.spec.ts:777:7 (1 failed | 14 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-948",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
