---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-745：核查清单引文原样显示 `**` markdown

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：ClaimsAuditView blockquote

## 症状

claim quote 渲染 `**中国 10 人、美国 1 人**` 原文（`DIaf3W_claimQuote` BLOCKQUOTE）。

## 复现

claims-bold / text-sweep。

## 根因（已证）

引文按纯文本渲染，未走 markdown 内联或剥强调符。

## 修法

引文/理由统一走安全 markdown 内联渲染或剥离强调标记。

## 修复判据

不得出现裸 `**`；强调可见或纯文本。

## 证据

runtime/exploratory/shots/claims-bold.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/shared/text-fold.ts",
    "packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx",
    "tests/cockpit/lib/shared/text-fold.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/shared/text-fold.spec.ts --test-name-pattern \"BUG-745\"",
    "exit": 1,
    "output": "claim 引文仍含 ** 标记"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/shared/text-fold.spec.ts"
  }
}
```
