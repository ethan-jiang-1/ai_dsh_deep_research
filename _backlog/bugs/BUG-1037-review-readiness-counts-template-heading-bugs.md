---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1037：review-readiness 三连缺陷：counts 放行非安全整数、ROUND_HEADING 空模板误判 PASS、Research Type 大小写敏感

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：围绕 BUG-991 同文件邻近字段与模板变体注入测试；动态复现。

## 症状

(1) `counts.major: 1e100` / `rechecked_urls: 2^53` 通过 `parseReadinessDeclaration`；(2) `# 第 1 轮：readiness: PASS | FAIL` 被 `verdictAnalysisOf` 判成 `{ value: "PASS" }`；(3) `## Research Type\nquick_factual` 被 `runTypeFromQuestionText` 判成 `"other"`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/review/review-readiness.ts） / ② 行为
- DSH 不变量：fail-loud — 审查判据不得对空模板判 PASS 或接受非安全整数计数
- 触及面：pack 公共行为 / 判据核
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `review-readiness.ts`

```text
parseReadinessDeclaration(JSON.stringify({ version: 2, readiness: 'PASS', counts: { critical: 0, major: 1e100, minor: 0, unverified: 0, rechecked_urls: 9007199254740992 } })) // Actual: ok=true
verdictAnalysisOf('# 第 1 轮：readiness: PASS | FAIL') // Actual: { value: 'PASS', ambiguous: false }
runTypeFromQuestionText('## Research Type\nquick_factual') // Actual: 'other'
```

## 根因（假设 → 已证）

已证：`:359` 仍用 `Number.isInteger`（BUG-991 只修了 `round`）；`:142` `EMPTY_TEMPLATE` 仅锚定 `^readiness`，未覆盖 `ROUND_HEADING` 分支；`:552` 标题正则缺 `/i`。

## 牵出的失败类

- 同机制第 2 次（BUG-991 邻近漏改 + 模板假 PASS）｜处置：类修。

## 修法

`counts.*` 改用 `Number.isSafeInteger` + 上限；`ROUND_HEADING` 同样经过 `PASS\s*\|\s*FAIL` 模板过滤；`:552` 补 `/i` 标志。

## 修复判据

- `1e100` 与 `2^53` 返回 `{ ok: false }`；`# 第 1 轮：readiness: PASS | FAIL` 返回 `{ value: null, ambiguous: false }`；`## Research Type` 返回 `"quick_factual"`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/review/review-readiness.ts",
    "tests/run/gates/readiness-declaration.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/readiness-declaration.spec.ts -t BUG-1037",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/readiness-declaration.spec.ts -t BUG-1037",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/readiness-declaration.spec.ts"
  }
}
```
