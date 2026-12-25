---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1225：optionTextMatches 的 function matcher 分支早返回，跳过 HIGH_RISK_CONFLICT_RE → 「推荐，暂缓确认」选项被自动选中

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 守卫旁路变异（hitl-resolver 直调，Node v24.23.0）

## 症状
HITL1 intake research_type options `["comparison（推荐，暂缓确认）","quick_factual"]` → `{action:"reply", cardKind:"hitl1_intake", selected:["comparison（推荐，暂缓确认）"], detail:"auto_hitl1_intake"}`。同一 label 走 regex matcher / anchored 路径会被冲突词过滤拦下。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / pure（hitl-resolver.ts）
- DSH 不变量：fail-loud
- 触及面：none — MCP HITL 选项过滤
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-mcp — 同源：冲突动词守卫（承接 BUG-1122）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：mcp / pure（hitl-resolver.ts）
```
node --import tsx/esm runtime/bughunt8/mcp/probe-function-matcher-conflict.ts
-> auto reply "comparison（推荐，暂缓确认）"
```

## 根因（假设 → 已证）
`mcp/src/hitl-resolver.ts:114-125`：`if (typeof matcher === "function") return matcher(text)` 在 HIGH_RISK_CONFLICT_RE 判定之前早返回；:211 把 hasRecommendedMarker 作为 function matcher 推入（最常见推荐路径）。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1122）｜处置：类修 — 冲突词过滤是所有 matcher 的公共前置/后置，不可被函数类型绕过

## 修法
把 HIGH_RISK_CONFLICT_RE.test(text) 过滤移到 matcher 调用前（或先过滤 uniform），不论 matcher 是 regex 还是 function。

## 修复判据
「推荐，暂缓确认」不被 auto reply；regex/anchor 路径既有行为不变；正常推荐选项仍可通过。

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
