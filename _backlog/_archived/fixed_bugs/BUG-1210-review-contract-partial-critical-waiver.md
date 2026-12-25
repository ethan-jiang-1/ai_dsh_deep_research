---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1210：review-contract 的 resolved-critical 括号否定漏掉「部分/拟」，部分修复仍全量豁免 CRITICAL

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 否定词变异（Node v24.23.0）

## 症状
`resolved-critical: all（待下轮修复）` 已被拒（红），但 `all（部分已修）`、`C1（部分修复）` 仍 `severityIssues(dir,{readinessPass:true}) === []`：未完全关闭的 CRITICAL 被当已关，readiness PASS 下逃过门禁。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / pure（checks/lib/gates/review-contract.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — severityIssues 被 run-accept / node-gate 消费
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-r7-audit — 同源：resolved-critical 豁免（承接 BUG-1187）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：gate / pure（checks/lib/gates/review-contract.ts）
```
node --import tsx/esm runtime/bughunt8/round7-audit/repro.mts
"resolved-critical: all（部分已修）" => []
"resolved-critical: C1（部分修复）" => []
```

## 根因（假设 → 已证）
`checks/lib/gates/review-contract.ts:254` 的括号 deferral 正则只列了 未/待/暂 等，漏了 BUG-1187 卡自己判据里点名的「部分」「拟」；`all` 分支 :255-258 对括号剥掉后直接全豁免。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1187）｜处置：类修 — 否定/部分词表改为「非已修」的闭合判定（未知括号一律不豁免）

## 修法
把 部分/拟/未/待/暂 等非完成态统一视为未豁免；更好的做法是括号内容只有明确「已修/已关闭」白名单才豁免，未知括号 fail-closed。

## 修复判据
`all（部分已修）`、`C1（部分修复）` 仍报 unresolved CRITICAL；`（待下轮修复）` 仍报；明确全量已修的合法形态仍豁免；无括号既有形态不变。

## 修复关联
none — 机械/局部修复（round8-wave2）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/review-contract.ts",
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
