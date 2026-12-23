---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1151：hitl-fold 与 research-projection 以子串正则匹配 "pending":true 致用户答复永久锁死

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 文本变形探索（Node v24.23.0 动态复现）

## 症状
当用户对 HITL 卡的自由文本答复中恰好包含字面串 `"pending":true` 时，`foldResearchRunEvents` 与 `foldHitlPending` 均将其误判为超时未决，会话永久卡在 `hitl_pending`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：model-visible ⟺ logged
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-parsegap-regex；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
const ev = [
  { type: "tool/call", time: 1, data: { name: "ask_user_question", callId: "a1", turn: 1, arguments: JSON.stringify({ questions: [{ id: "hitl2_delivery" }] }) } },
  { type: "tool/result", time: 2, data: { message: { toolCallId: "a1", content: [{ type: "text", text: 'User answered: {"pending":true}' }] } } },
]
foldResearchRunEvents(ev).phase // "hitl_pending"
foldHitlPending(ev).pending // true
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/events/research-projection.ts:82,356` 与 `hitl-fold.ts:61,139` 直接对拼接正文执行 `/"pending"\s*:\s*true/` 子串正则，未严格解析 JSON 信封顶层字段。
根因证据：Node v24.23.0 动态复现：`{"phase":"hitl_pending","pending":true}`。
DSH 不变量：违反 model-visible ⟺ logged。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 结构化信封解析替换子串正则

## 修法
复用单一 helper 严格解析 `tool/result` JSON 文本并检查顶层 `pending === true` 布尔标记，拒绝自由文本内嵌子串命中。

## 修复判据
自由文本含 `{"pending":true}` 正常结算为已答；真实顶层超时信封 `{"pending":true}` 仍保持挂起。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/hitl-fold.ts",
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "tests/contracts/round7-wave1.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1151\"",
    "exit": 1,
    "output": "AssertionError: expected hitl_pending false"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1151\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave1.spec.ts"
  }
}
```
