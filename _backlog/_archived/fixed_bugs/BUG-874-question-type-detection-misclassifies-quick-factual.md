---
status: 已修
severity: P1
opened: 2026-12-20
source: contract
---

# BUG-874：`runTypeFromQuestionText` 误判 `quick_factual` 直接豁免 Critic 与终稿门

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；runType 只认中英文字段/节、跳空行，去全文子串兜底；去向：none — 机械修复；审查：通过 — agent 自审，schema-scan 41 passed）

## 抓法
读 `review-readiness.ts` 的 `runTypeFromQuestionText`；用临时 node 脚本喂三种输入：`## 研究类型\n\ncomparative`、英文 `- Research Type: deep_dive` + `无需快速事实核查`、代码块含 `quick_factual`。

## 症状
`## 研究类型` 遇空行即 break 回落全文子串；英文键不认 → 回落全文；不屏蔽代码块、不认中文否定（`无需快速事实核查`）与主题提及（`对比快速事实核查与深度调研`）。实跑三输入全 `quick_factual` → 豁免 Critic / readiness / claims / 读者版门。

## 分诊与授权
- 严重级：P1 — 研究类型误判直接关闭多个交付门。
- 表面 / 边界：run gates（`review-readiness.ts`） / ② 行为
- DSH 不变量：fail-loud — 豁免依据必须是结构化字段
- 触及面：门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`runTypeFromQuestionText`）

```text
POC11_BLANK_LINE: quick_factual
POC11_NEGATION: quick_factual
POC11_CODE_FENCE: quick_factual
```

## 根因（假设 → 已证）
`## 研究类型` 节遇空行即退出；英文键不认；全文子串兜底不 mask 代码块与否定。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「豁免型判定靠全文子串」。

## 修法
研究类型只认明确字段（中英文键）；无字段时不靠全文子串（或至少 mask 代码块 + 否定句 + 引号）。

## 修复判据
三个误判输入返回 `other` / `null`；负控：真实 `quick_factual` 字段仍识别。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/run/gates/schema-scan.spec.ts` 41 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/lib/review/review-readiness.ts", "tests/run/gates/schema-scan.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/run/gates/schema-scan.spec.ts -t BUG-874", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/run/gates/schema-scan.spec.ts -t BUG-874", "exit": 0 },
  "guard": { "path": "tests/run/gates/schema-scan.spec.ts" }
}
```
