---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1113：node-gate-delivery-gate 否定句误豁免 Gate A1；review-contract 存在旧表回退、未遮罩脚注与历史轮豁免

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.05 门禁反审（注入否定/陈旧轮/围栏豁免探针）。

## 症状

① `"未决项不需要升级"` / `"暂不升级"` 触发 `escalationNoted=true` 豁免 `readiness: PASS`；② 最新轮缺覆盖表时静默回退 r1 旧表；③ 脚注豁免扫描未遮罩代码块/注释；④ 非标准轮次标题 pairing 下历史轮 `resolved-critical: all` 豁免新轮 CRITICAL。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：run-gates（node-gate-delivery-gate.ts:57-64 · review-contract.ts:99-100,150-156,237-244） / ② 行为
- DSH 不变量：fail-loud — 豁免条款必须严格限定当前轮且仅认肯定式正文
- 触及面：门禁与验收合同
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：否定正则缺 `不需要|暂不|无需|不要`；`coverageTableOf` 回落全量文本；`footnoteAccountsFor` 未走 `maskMarkdownLines`；`activeReviewScope` 仅在 `blocks.length >= 2` 时切片。

## 牵出的失败类

同机制第 2 次（BUG-1065 残留）｜处置：类修。

## 修法

补全否定词拦截；移除旧轮覆盖表回退；脚注豁免先经 `maskMarkdownLines`；`resolved-critical` 仅接受当前终局轮块。

## 修复判据

- 否定升级句不豁免 Gate A1；最新轮缺覆盖表报缺失；围栏内脚注与历史轮 `resolved-critical` 均不豁免当前轮问题。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/node-gate-delivery-gate.ts",
    "checks/lib/gates/review-contract.ts",
    "tests/run/gates/review-contract.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1113\" tests/run/gates/review-contract.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-1113：第 2 轮缺覆盖表时不得回退第 1 轮旧表"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1113\" tests/run/gates/review-contract.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/review-contract.spec.ts"
  }
}
```
