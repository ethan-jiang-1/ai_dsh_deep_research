---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1181：mcp/service.ts reply_question 在同时传 answers[] 时静默丢弃 selected 与 custom

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 ToFu 语义走私审计（BUG-1125 残差，源码核证）

## 症状
调用 `research_answer({ action: "reply_question", answers: [...], selected: ["海外市场"], custom: "CRITICAL EXCLUSION" })` 时无报错返回成功，但 `formatCallerAnswerPrompt` 在 `answers.length > 0` 提前返回，静默丢弃 `selected` 与 `custom`；`abort` 亦静默忽略 `questionId`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F4-mcp-tofu；批 Note：待补

## 复现
复现状态：稳定 — 源码分支核证（待修复前补单测红灯）
边界：mcp / ② 行为
查 `mcp/src/service.ts:391-420,451,1054-1069`：冲突参数禁令仅限 `abort`/`use_recommended` 两组动作，未覆盖 `reply_question` 的 `answers` 与 `selected`/`custom` 混传。

## 根因（假设 → 已证）
`mcp/src/service.ts:1056` 只校验了 `abort` 与 `use_recommended`，遗漏 `reply_question` 内部互斥参数组合。
根因证据：源码核证：`hasEarlyReturn=true`、`checksForbiddenOnlyAbort=true`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1125）｜处置：类修 — 声明式动作参数互斥表

## 修法
为 `reply_question` 拒绝同时传 `answers[]` 与顶层 `selected`/`custom`，为 `abort` 拒绝无关 `questionId`（或按合同显式文档化并验证）。

## 修复判据
混传 `answers`+`selected` 或 `answers`+`custom` 返回明确参数冲突错误，不静默丢弃调用方约束。

## 修复关联
BUG-1125 残差（已归档）（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/round7-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-wave4.spec.ts -t \"BUG-1181\"",
    "exit": 1,
    "output": "AssertionError: conflicting reply args accepted"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-wave4.spec.ts -t \"BUG-1181\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round7-wave4.spec.ts"
  }
}
```
