---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1218：JSON 棘轮只认 `JSON.parse` 字面：空白/换行/可选链/方括号/注释/Unicode 转义写法全部漏检（worktree + 索引同源）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 拼写变异（jsonRatchetViolations 直调 + 索引扫描共用，Node v24.23.0）

## 症状
`JSON .parse(s)`、`JSON.\nparse(s)`、`JSON?.parse(s)`、`JSON.parse?.(s)`、`JSON["parse"]` 调用、`JSON./*x*/parse(s)`、`JSON.p\u0061rse(s)` 等与 `JSON.parse(s)` 是同一运行时调用，但 `jsonRatchetViolations` 全部返回 []（漏检）；只有字面的 `JSON.parse` 与 `globalThis.JSON.parse` 被计数。worktree test 与 staged-index scanner 调的是同一个函数，所以两条门都绿。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / pure（checks/lib/harness/json-parse-ratchet.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — JSON 棘轮（tests/checks/harness/no-raw-json-parse.test.ts + checks/lib/harness/json-ratchet-index.ts）
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-json-ratchet — 同源：裸 JSON.parse 静态识别；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：gate / pure（checks/lib/harness/json-parse-ratchet.ts）
```
node --import tsx/esm runtime/bughunt8/json-ratchet-routing/probe-regex.ts
plain       -> CAUGHT
space-before-dot / newline / optional-chain / optional-call /
bracket / comment / destructure / unicode-escape -> MISSED
```

## 根因（假设 → 已证）
`checks/lib/harness/json-parse-ratchet.ts:37` 的计数正则 `\bJSON\.parse\s*\(` 只容忍 parse 后的空白。注释/换行/可选链是同一个调用表达式的合法写法（非别名），note 仅承认「语义别名仍未受保护」，不能覆盖这些形态。
根因证据：probe-regex.ts 逐变体输出；索引 scanner（json-ratchet-index.ts:79）复用同一函数。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 用语法级（TS AST）或等价归一化识别 member/call 表达式，别再用裸字面正则

## 修法
用 TypeScript AST 扫描（全仓已有 ts 编译器依赖）或构造宽容的词法/表达式匹配（允许空白、注释、`?.`、方括号字符串、Unicode 转义）；worktree 与 index 两条 scanner 共用。

## 修复判据
上述 7 种变体全部被计为违规；真正安全的 `parseStrictJson` / 注释里的字面不误报；已有 baseline 与豁免 shape 不变；no-raw-json-parse 与索引扫描都红。

## 修复关联
none — 机械/局部修复（round8-wave6）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/json-parse-ratchet.ts",
    "tests/contracts/round8-wave6.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 9 failed (9)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave6.spec.ts"
  }
}
```
