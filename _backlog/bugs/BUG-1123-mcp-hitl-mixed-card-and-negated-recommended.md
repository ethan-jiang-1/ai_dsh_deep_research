---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1123：hitl-resolver 混合卡仍自动应答敏感澄清子题，且 BUG-1078 残留漏掉 isn't recommended 等否定

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.07 混合卡走私与否定词矩阵测试。

## 症状

`hitlCardKindOf` 凭任一标准 ID 归类整卡，随后仍对混合卡中的敏感澄清子题（如 `data_scope: "默认禁止"`）跑 `hasRecommendedMarker`/正则自动应答；且 `"isn't recommended"`、`"don't recommend"`、`"not a good default"`、`"不建议推荐"` 仍被当成推荐。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：mcp（mcp/src/hitl-resolver.ts:89-91,125-131,198-203,263-299） / ② 行为
- DSH 不变量：fail-loud — 永不代猜澄清问题，否定推荐绝不误选
- 触及面：mcp 公共行为 / HITL 安全
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：BUG-1071 仅关了 `fallbackToFirst`，未隔离非标准子题的 marker/regex 匹配；BUG-1078 否定正则缺缩略与修饰词形态。

## 牵出的失败类

同机制第 2 次（BUG-1071/1078 残留）｜处置：类修。

## 修法

混合卡含任意非标准澄清子题时一律挂起交人工；扩充 `NEGATED_RECOMMENDATION_PREFIX_RE` 覆盖英文缩略否与修饰词。

## 修复判据

- 含 `data_scope` 澄清子题的混合卡返回 `mustAskUser: true`；`"isn't recommended"` / `"not a good default"` / `"不建议推荐"` 均返回 `false`。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/hitl-resolver.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1123\" mcp/tests/unit/hitl-resolver.spec.ts",
    "exit": 1,
    "output": "AssertionError: 混合卡含非标准澄清子题 data_scope 未挂起 (reply !== suspend)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1123\" mcp/tests/unit/hitl-resolver.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/hitl-resolver.spec.ts"
  }
}
```
