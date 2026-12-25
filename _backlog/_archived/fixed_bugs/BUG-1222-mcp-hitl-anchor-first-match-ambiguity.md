---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1222：hitl-resolver 的 anchor 命中多个选项时取 allowed.find 第一个（多个 finalize/plan 选项被自动选中）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-51 投影独立性 + RE-31 选项歧义变异（hitl-resolver 直调，Node v24.23.0）

## 症状
hitl2_delivery options `["定稿（按现稿交付）", "定稿（按现稿交付）并附保留意见"]` + readiness PASS → `{action:"reply", selected:["定稿（按现稿交付）"]}`；hitl1_plan options `["按计划开跑（推荐）", "按计划开跑（保守版）"]` → 自动 reply 第一个。契约（BUG-1122 判据）说「不唯一或含歧义时 mustAskUser: true」。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / pure（hitl-resolver.ts）
- DSH 不变量：fail-loud
- 触及面：none — MCP HITL 自动代答
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-mcp — 同源：选项歧义 auto-reply（承接 BUG-1122）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：mcp / pure（hitl-resolver.ts）
```
node --import tsx/esm runtime/bughunt8/mcp/probe-ambiguous-anchor.ts
hitl2 two finalize anchors -> auto reply 定稿（按现稿交付）
hitl1_plan two anchors -> auto reply 按计划开跑（推荐）
```

## 根因（假设 → 已证）
`mcp/src/hitl-resolver.ts:139-162` 的 `allowed.find(...)` 取 first hit，无唯一性检查；:165-176 buildAnchoredAnswers 与 :317-345/:416-435 的 hitl1_plan/hitl2_delivery 高险路径都用它。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1122）｜处置：类修 — matcher 求出候选集合，|候选|>1 一律 mustAskUser，不留 first-wins

## 修法
让 matcher 返回全部命中；仅当恰好 1 个时 reply，0/多 个 → suspend/mustAskUser；anchor regex 也同判。

## 修复判据
两个命中都 mustAskUser=true（不 reply）；唯一命中正常自动回复；hitl1_intake 现有兜底不受影响。

## 修复关联
none — 机械/局部修复（round8-wave4）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/round8-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round8-wave4.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 8 failed (8)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round8-wave4.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round8-wave4.spec.ts"
  }
}
```
