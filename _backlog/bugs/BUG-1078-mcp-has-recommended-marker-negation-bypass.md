---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1078：0f724974 修漏（BUG-965）：hasRecommendedMarker 被 "not the default" / "不是推荐" / "unrecommended" 绕过

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：围绕 BUG-965 构造带冠词/系词/前缀的否定变体；动态复现。

## 症状

`Option A (not the default)` 击败 `Option B (推荐)`；`选项A（不是推荐）` 击败 `选项B（推荐）`；`"not a recommended option"`、`"no longer recommended"`、`"unrecommended"` 同理绕过。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：mcp（mcp/src/hitl-resolver.ts） / ② 行为
- DSH 不变量：fail-loud — 被否定的选项绝不得当成推荐项自动选出
- 触及面：mcp 公共行为（`0f724974` 不完整修复）
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `resolveHitlQuestion`

```text
resolveHitlQuestion({
  questions: [
    { id: 'research_type', question: 'Type', options: [{ label: 'Option A (not the default)' }, { label: 'Option B (推荐)' }] },
    { id: 'effort', question: 'Effort', options: [{ label: '选项A（不是推荐）' }, { label: '选项B（推荐）' }] },
  ],
  hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
})
// Actual: selects 'Option A (not the default)' and '选项A（不是推荐）'!
```

## 根因（假设 → 已证）

已证：`mcp/src/hitl-resolver.ts:90-105` 的 `NEGATED_RECOMMENDATION_PREFIX_RE` 仅匹配紧邻的否定词，未允许中间冠词/副词（`the`/`a`/`longer`/`是`）及 `un-` 前缀。

## 牵出的失败类

- 同机制第 3 次（BUG-965 不完整修复）｜处置：类修。

## 修法

扩展否定前置窗口（如 `\b(?:not|no\s+longer|never)(?:\s+(?:the|a|an|our|your|actually))?\s+`、`\bunrecommended\b`、`(?:不|非|并非|不是|不再)(?:是)?\s*`），并将正负测试矩阵补进 `hitl-resolver.spec.ts`。

## 修复判据

- `"not the default"`、`"not a recommended option"`、`"no longer recommended"`、`"unrecommended"`、`"不是推荐"` 全被排除，正确选中正向 `推荐` 项。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/hitl-resolver.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-1078",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-1078",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/hitl-resolver.spec.ts"
  }
}
```
