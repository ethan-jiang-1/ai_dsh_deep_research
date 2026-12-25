---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1220：research_answer 工具在 abort/use_recommended 分支静默丢弃 answers/selected/custom，服务层 INVALID_ARGUMENT 守卫不可达

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-51 双投影（工具入参投影 vs service 守卫）× RE-31 参数变异（MCP tools/call 实调，Node v24.23.0）

## 症状
`research_answer({jobId, action:"abort", answers:[{id:"scope_region",selected:["国内市场"]}], selected:["国内市场"], custom:"ignored constraint"})` 通过 tools/call 成功并返回 `{status:"aborted"}`（无 isError）；`use_recommended` 带 selected/custom 同样成功；而直接 `service.answer(...)` 的同参数抛 `Parameter "selected" is not allowed for action "use_recommended"`。abort 的 questionId 也被丢弃。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / ② 行为（tools.ts → service）
- DSH 不变量：fail-loud
- 触及面：none — MCP 工具投影
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-mcp — 同源：tool 入参投影丢字段（承接 BUG-1125 / 1181）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：mcp / ② 行为（tools.ts → service）
```
node --import tsx/esm runtime/bughunt8/mcp/probe-answer-extras.ts
abort+extras isError: undefined -> {"status":"aborted"...}
use_recommended+extras isError: undefined -> {"status":"running"...}
direct service use_recommended+selected: Parameter "selected" is not allowed...
```

## 根因（假设 → 已证）
`mcp/src/tools.ts:372-386` 的 abort / use_recommended 分支用白名单重建 input，把 answers/selected/custom（abort 还丢 questionId）静默丢掉，再调 service；`mcp/src/service.ts:1054-1065` 的守卫只看到已重建 input；`mcp/src/schemas.ts:113-129` 的 wire schema 本来就允许这些字段（任何 action）。round7 的回归是源码 regex 测试（round7-wave4.spec.ts:72-76），看不到工具路径。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1125 / BUG-1181）｜处置：类修 — 不要在 handler 重建/裁剪参数；同时校验“哪些 action 允许哪些字段”

## 修法
把完整入参（或至少保留未知/额外字段）交给 service 的同一校验；或在工具层复用同一个 action-allowed-field 判据，冲突即 INVALID_ARGUMENT。

## 修复判据
abort/use_recommended 携带 answers/selected/custom/questionId 时 tools/call 返 INVALID_ARGUMENT；合法参数仍成功；service 直调行为不变。

## 修复关联
none — 机械/局部修复（round8-wave4）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "mcp/src/tools.ts",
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
