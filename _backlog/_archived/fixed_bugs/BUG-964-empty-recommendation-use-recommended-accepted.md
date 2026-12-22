---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-964：无选项问题得到 selected:[] 的推荐；interactive_bridge 以 mustAskUser=false 挂起，use_recommended 照收并喂 Lead「(default)」

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/hitl-resolver.ts:126-128`（无 label 也 push {id, selected: []}）与 `mcp/src/service.ts:722-733` 只查 mustAskUser/length 的守卫。PoC：`runtime/classics-round4/mcp-hitl-sdk/poc-03-empty-recommendation.ts`。

## 症状

一个没有 options 的 HITL1 问题：auto_all 下自动 reply {id:'research_type', selected:[]}；interactive_bridge 下挂起 mustAskUser:false, recommendedAnswers:[{id,selected:[]}]；调 use_recommended 成功（status=running），给 Lead 的 prompt 是 research_type: (default)。

## 分诊与授权

- 严重级：P1 — 「recommendedAnswers 为空/空推荐必须 NO_RECOMMENDED_ANSWER」这一红线只看 length 与 mustAskUser；全是 selected:[] 的推荐也被当有效默认接受。
- 表面 / 边界：mcp/hitl-resolver / ② 行为
- DSH 不变量：fail-loud — 空 selected/custom 不算推荐；use_recommended 必须拒绝空推荐
- 触及面：none — `mcp/src/hitl-resolver.ts:126-128` 的 empty fallback 与 `service.ts:722-733` 的守卫
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-hitl-sdk/poc-03-empty-recommendation.ts`

```text
auto_all optionless hitl1_intake = {"action":"reply","answers":[{"id":"research_type","selected":[]}],...}
interactive_bridge suspend = {"mustAskUser":false,"recommendedAnswers":[{"id":"research_type","selected":[]}]}
use_recommended accepted, status = running
prompt sent to runner: ... research_type: (default)
```

## 根因（假设 → 已证）

已证：buildRecommendedAnswers 在 fallbackToFirst 且 label===null 时 push {id, selected:[]}（hitl-resolver.ts:126-128）；service.answer(use_recommended) 只检查 mustAskUser || recommendedAnswers.length===0 || length<questions.length（:722-733），不看每个推荐是否真有 selected/custom。formatCallerAnswerPrompt 把空 selected 印成 (default)。

## 牵出的失败类

- 同机制第 1 次（C1 空推荐 fail-open）｜处置：类修 — 空推荐不成立；use_recommended 必须检查每项非空。

## 修法

推荐项只收录非空 selected/custom；use_recommended 要求 recommendedAnswers 按 id 覆盖且每项非空；无选项又无偏好时走 suspend（mustAskUser）。

## 修复判据

- optionless 问题不再自动回 selected:[]；interactive 下 mustAskUser=true 或推荐集空。
- 空推荐 use_recommended → NO_RECOMMENDED_ANSWER。
- 真的有推荐（有 label）的路径保持。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/hitl-resolver.spec.ts` 的 BUG-964 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/hitl-resolver.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-964",
    "exit": 1,
    "output": "AssertionError: BUG-964：optionless 不得自动回 selected:[]\n'reply' !== 'suspend'\nExpected: \"suspend\"\nReceived: \"reply\"\nTests  1 failed | 9 skipped (10)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-964",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/hitl-resolver.spec.ts"
  }
}
```
