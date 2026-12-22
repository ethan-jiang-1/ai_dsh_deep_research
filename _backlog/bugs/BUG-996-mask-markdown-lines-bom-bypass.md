---
status: 修复落地
severity: P0
opened: 2026-12-22
source: contract
---

# BUG-996：maskMarkdownLines 未剥离 UTF-8 BOM——围栏/注释/标题行首锚点全失效，review-readiness fail-open

> 严重级别：P0｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：对照 `maskMarkdown()` 与 `maskMarkdownLines()` 实现并注入前导 `\uFEFF`；独立 Node 脚本动态复现。

## 症状

输入以 UTF-8 BOM（`\uFEFF`）开头时，`maskMarkdownLines` 未剥除 BOM，导致 `FENCE_RE`、`BLOCK_COMMENT_OPEN_RE` 与 `ATX_HEADING_RE` 的 `^ {0,3}` 锚点全部失效：`review.md` 代码围栏内的 `readiness: PASS` 被判成真 PASS，`question.md` 的 `## Decisions` 被吞空，`研究类型` 被围栏劫持。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/可用性主路径，须优先处理
- 表面 / 边界：pack lib（shared/markdown-mask.ts · review-readiness.ts · domain.ts） / ② 行为
- DSH 不变量：fail-loud — 判据层不得因 BOM 改变语义裁决（RFC 8259 / CommonMark）
- 触及面：pack 公共行为（同时经 `domain.maskMarkdownLines` 暴露给 MCP）
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `readinessOfSources` / `decisionsLines` / `runTypeFromQuestionText`

```text
readinessOfSources({ reviewText: '\uFEFF```\nreadiness: PASS\n```\n', declarationText: null, hasReviewDir: false })
// Actual:   { pass: true, conditional: false, source: 'prose' }  (Expected: pass=false)
decisionsLines('\uFEFF## Decisions\n- HITL2 定稿\n')
// Actual:   []  (Expected: ['- HITL2 定稿'])
runTypeFromQuestionText('\uFEFF```\n研究类型: quick_factual\n```\n研究类型: other\n')
// Actual:   'quick_factual'  (Expected: 'other')
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/lib/shared/markdown-mask.ts:399-401`：`maskMarkdown()` 剥离了前导 `0xfeff`，但 `maskMarkdownLines()` 直接调用 `scanMarkdownStructure(text, true)`，未做 BOM 剥离。`review-readiness.ts:41,138,482,544` 与 `domain.ts:975-977` 均直接调 `maskMarkdownLines()`。

## 牵出的失败类

- 同机制第 2 次（BOM 解析不对称，参考 BUG-415）｜处置：类修 — 在 `scanMarkdownStructure` 入口统一剥离 `0xfeff`。

## 修法

在 `scanMarkdownStructure()`（`markdown-mask.ts`）入口统一剥除前导 `\uFEFF`，使 `maskMarkdown`、`maskMarkdownLines`、`scanMarkdownFences`、`extractFencedBlocks` 四者同源一致。

## 修复判据

- 带/不带 `\uFEFF` 的同一输入在 `maskMarkdownLines`、`readinessOfSources`、`verdictAnalysisOf`、`decisionsLines`、`runTypeFromQuestionText`、`domain.maskMarkdownLines` 输出完全一致。
- 负控：未在围栏内的 `readiness: FAIL` 带 BOM 仍判 FAIL；`\uFEFF<!--\nreadiness: PASS\n-->` 被遮罩。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/shared/markdown-mask.ts",
    "tests/run/gates/readiness-declaration.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/readiness-declaration.spec.ts -t BUG-996",
    "exit": 1,
    "output": "AssertionError: BOM+围栏内的 readiness: PASS 不得 fail-open (true !== false)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/readiness-declaration.spec.ts -t BUG-996",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/readiness-declaration.spec.ts"
  }
}
```
