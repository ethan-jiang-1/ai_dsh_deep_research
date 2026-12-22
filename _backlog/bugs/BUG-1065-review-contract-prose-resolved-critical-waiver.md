---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1065：review-contract 让散文 "- 尚未 resolved-critical: all（待修）" 清零全部 CRITICAL，且高轮次标题遮蔽旧 CRITICAL

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：构造含 `- CRITICAL: unsupported claim` + `- 尚未 resolved-critical: all（待修）` 文本直调 `severityIssues`；动态复现。

## 症状

`severityIssues` 返回 `[]`，所有 CRITICAL 被静默清空；此外 `activeReviewScope` 在任意标题命中更高 `第 N 轮`/`round N` 即只看该节，隐藏前轮未决 CRITICAL。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：run-gates（checks/lib/gates/review-contract.ts） / ② 行为
- DSH 不变量：fail-loud — 审查豁免只认结构化锚定行，否定散文不得消音 CRITICAL
- 触及面：门禁与验收合同
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `severityIssues`

```text
severityIssues('## Review\n- CRITICAL: unsupported claim\n- 尚未 resolved-critical: all（待修）\n')
// Actual:   []  (ALL CRITICALs waived!)
// Expected: non-empty issues
```

## 根因（假设 → 已证）

已证：`review-contract.ts:44-63,243-250` 未将 `resolved-critical:` 锚定到行首，且无条件剥离末尾括注；`activeReviewScope` 对任意含轮次数字的 `#`/`##` 标题夺权。

## 牵出的失败类

- 同机制第 2 次（RE-51 散文豁免 fail-open）｜处置：类修。

## 修法

将 `resolved-critical:` 锚定行首且拒绝否定前缀；`activeReviewScope` 仅识别规范轮次块标题。

## 修复判据

- 散文 `尚未 resolved-critical: all` 不清空 CRITICAL；汇总标题提及“第 5 轮对比”不遮蔽第 2 轮未决 CRITICAL。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/review-contract.ts",
    "tests/run/gates/review-contract.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/review-contract.spec.ts -t BUG-1065",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/review-contract.spec.ts -t BUG-1065",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/review-contract.spec.ts"
  }
}
```
