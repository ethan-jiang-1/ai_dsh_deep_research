---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1224：hasRecommendedMarker 把「不推荐（默认项）」「not recommended」「un-recommended」当推荐，HITL1 intake 自动答错选项

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 否定词变异（hitl-resolver 直调 + auto_all 实调，Node v24.23.0）

## 症状
clarification 卡的 unique matcher 里：`不推荐（默认项）`、`Not recommended (default)`、`默认关闭（不推荐）`、`un-recommended option`、`un recommended option` 全被 recommendedAnswers 选中；只有 `unrecommended` 被挡。auto_all HITL1 intake 的 `research_type` options `["标准调研","不推荐（默认项）"]` → 直接 reply 第二个。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / pure（hitl-resolver.ts）
- DSH 不变量：fail-loud
- 触及面：none — MCP HITL 推荐匹配
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-mcp — 同源：否定词/推荐标记（承接 BUG-965 / 1078 / 1144）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：mcp / pure（hitl-resolver.ts）
```
node --import tsx/esm runtime/bughunt8/mcp/probe-recommended-marker-isolated.ts
node --import tsx/esm runtime/bughunt8/mcp/probe-negation-auto-reply.ts
```

## 根因（假设 → 已证）
`mcp/src/hitl-resolver.ts:89-112`：RECOMMENDATION_TOKEN_RE 逐个 token 判（任一非否定 token 即 true），否定只在 token 紧邻局部；`(?<!un)` 只挡无连字符/空格的 `unrecommended`。:188-221 的 matcher 用于 recommendedAnswers。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1144 的中文否定扫描）｜处置：类修 — 以整段 label 的否定语义判 recommended（任何否定短语优先于局部“推荐”）

## 修法
先归一化/否定检测整 label（不推荐/not recommended/un-recommended/un recommended/不|不建议等），任何否定即不算；否则再看推荐 token。不要让局部命中覆盖全局否定。

## 修复判据
上述 5 个否定标签都不进 recommendedAnswers；真正「推荐」标签仍正常；不会因 label 带无关不字误杀。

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
