---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1209：review-contract 的轮次标题正则漏掉「第2轮（复审）/：终局/终局审查」，回退整篇致第1轮覆盖表夺权

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 标题语法变体差分（repro，Node v24.23.0）

## 症状
`## 第 2 轮审查 — 终局` 已识别，但 `## 第 2 轮（复审）`、`## 第 2 轮：终局`、`## 第 2 轮 终局审查` 不命中 roundRe → activeReviewScope 的 blocks.length<2 分支返回整篇 → coverageTableOf 取到第1轮的 `["T1","1 卡"]`；同一漏洞使 deliveryGate 的 BUG-1185 escalationNoted 扫描也读到第1轮文本（旧轮豁免可覆盖本轮 FAIL）。review-readiness 本身文档化的轮次标题就是 `# 第 2 轮（复审）—— readiness: PASS`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / pure（checks/lib/gates/review-contract.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — review-contract 被 delivery gate 消费
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-r7-audit — 同源：轮次作用域（承接 BUG-1187）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：gate / pure（checks/lib/gates/review-contract.ts）
```
node --import tsx/esm runtime/bughunt8/round7-audit/repro.mts
"## 第 2 轮（复审）" => table= ["T1","1 卡"] scopeStillHasR1= true
```

## 根因（假设 → 已证）
`checks/lib/gates/review-contract.ts:45` 的 roundRe 只枚举少数尾缀（修 BUG-1187 时补的固定形状），没有按「第 N 轮」标题的文档形态通用判定，也没有在出现多个候选轮次却识别不了时 fail-closed。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1187）｜处置：类修 — 共用 review-readiness 的轮次解析正本，未知形态 fail-closed

## 修法
放宽轮次标题识别到文档/实际使用的邻近写法（「第 N 轮」后任意短尾缀/分隔），或在无法唯一识别最新轮次时直接报红；与 review-readiness 的 ROUND_HEADING 单一正本。

## 修复判据
上述 3 种标题均只取第2轮覆盖表；旧轮豁免不跨越；真正一段只有第1轮的旧档不误红；混合/歧义标题 fail-closed。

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
