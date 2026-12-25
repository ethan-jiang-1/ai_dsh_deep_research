---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1208：review-readiness 仍把带短尾注的双反引号代码引用当终局判定（BUG-1153 邻接）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 邻接格式变异（Node v24.23.0 直调）

## 症状
`verdictAnalysisOf("``readiness: FAIL``")` 为 null（已修），但 `verdictAnalysisOf("``readiness: FAIL``（引用）")`（及 `（旧轮）`）返回 `{value:"FAIL", ambiguous:false}`：历史引用被当终局 verdict，旧 FAIL 可以挡住 PASS 报告/状态页。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib（review-readiness.ts） / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 审查终局判据正本
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-r7-audit — 同源：review-readiness 引用 vs 判定；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：pack lib（review-readiness.ts） / ② 行为
```
node --import tsx/esm runtime/bughunt8/round7-audit/repro.mts
"``readiness: FAIL``（引用）" => {"value":"FAIL",...}
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/review/review-readiness.ts:184-185` 的 `isCodeQuotedLine` 锚定 trimmed 行尾 `$`，只挡「整行就是双反引号引用」的形态；行尾带一个短括号后它不成立，`stripVerdictDecor` 去掉前导双反引号后由 `VERDICT_LINE` 的 wrapper 路径重新匹配（tail regex 允许括号）。原卡判据「双反引号/三反引号引用……均不误提取 verdict」。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1153）｜处置：类修 — 先扫整行多反引号 code span 排除，而非按行尾形态枚举

## 修法
在任何 verdict 提取之前识别该行上的多反引号 code span（≥2 个反引号定界，按 CommonMark 规则），其在 verdict 词上即排除；或把 wrapper 路径限制为「整行前后仅 wrapper + 尾括号」并显式拒多反引号。

## 修复判据
` ``readiness: FAIL``（引用）`、`（旧轮）` 不再返回 verdict；未加尾注的既有引用仍 null；单反引号整行判定的既有兼容形态与真正粗体/单反引号判定仍通过。

## 修复关联
none — 机械/局部修复（round8-wave2）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/review/review-readiness.ts",
    "tests/contracts/round8-wave2.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 10 failed (10)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave2.spec.ts"
  }
}
```
