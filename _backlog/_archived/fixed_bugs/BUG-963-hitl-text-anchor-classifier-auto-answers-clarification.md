---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-963：classifyHitlCard 的文本锚点把普通澄清当 HITL1/HITL2：含 finalize/修订计划/研究类型 的澄清被自动答或 finalize_partial，永不 suspend

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/hitl-resolver.ts:169` 用 classifyHitlCard(input.questions) + `packages/deep-research-pack/src/lib/events/research-projection.ts:111-113` 的全文 JSON 子串锚点（含 options/description）。PoC：`runtime/classics-round4/mcp-hitl-sdk/poc-02-classifier-text-anchor.ts`。

## 症状

普通澄清 {id:'scope_check', question:'Should we finalize the scope now?', options:[{label:'Finalize now'}]} 被 classify 成 hitl2_delivery：readiness=PASS → reply/auto_hitl2_finalize_pass；readiness=absent → finalize_partial（提前部分交付，从不问用户）。中文「修订计划」→ hitl1_plan → 自动选修订计划并记 approved。

## 分诊与授权

- 严重级：P1 — 只要问题文本/选项文案里出现锚点词（finalize、修订计划、研究类型），普通澄清就会被当结构化 HITL 卡自动处置——「clarification 必须 suspend 且 mustAskUser=true」的 V2 红线被绕过。
- 表面 / 边界：mcp/hitl-resolver / ② 行为
- DSH 不变量：fail-loud — 分类锚点不能把未知澄清变成自动答复；clarification 必须 suspend
- 触及面：none — `mcp/src/hitl-resolver.ts:169` 对 classifyHitlCard 文本锚点的信任
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-hitl-sdk/poc-02-classifier-text-anchor.ts`

```text
classifyHitlCard = hitl2_delivery
readiness=PASS -> {"action":"reply",...,"detail":"auto_hitl2_finalize_pass"}
readiness=absent -> finalize_partial | reason: readiness_absent_cannot_auto_finalize
zh classify = hitl1_plan
zh decision = {"action":"reply",...,"selected":["修订计划"],"detail":"auto_hitl1_plan_approved"}
```

## 根因（假设 → 已证）

已证：resolveHitlQuestion 拿 classifyHitlCard(input.questions) 当卡类（hitl-resolver.ts:169）；classify 在无结构化锚定时回退为 JSON.stringify(questions) 的文本正则（research-projection.ts:111-113,131-139），匹配 options/description 的普通词。命中 hitl2_delivery 后 V2 的 readiness 规则直接 reply/finalize_partial，不再走澄清的 suspend 分支。

## 牵出的失败类

- 同机制第 1 次（C1 分类 fail-open）｜处置：类修 — 只有可信的卡类来源才能自动答；文本锚点判出的类不得自动回复。

## 修法

把 classifyHitlCard 的『文本命中』结果降为候选：非结构化卡类一律走 clarification（suspend/mustAskUser）；或只信 ask 的结构化 cardKind/id，并给 classify 加 confidence 边界。

## 修复判据

- 含 finalize/修订计划/研究类型 普通澄清 → suspend + mustAskUser=true。
- 真 HITL1/HITL2 卡（带原锚点结构）仍按现有自动决策。
- clarification 的推荐答案不伪造。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/hitl-resolver.spec.ts` 的 BUG-963 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/hitl-resolver.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-963",
    "exit": 1,
    "output": "AssertionError: Expected values to be strictly equal:\n'reply' !== 'suspend'\nExpected: \"suspend\"\nReceived: \"reply\"\nTests  1 failed | 9 skipped (10)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-963",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/hitl-resolver.spec.ts"
  }
}
```
