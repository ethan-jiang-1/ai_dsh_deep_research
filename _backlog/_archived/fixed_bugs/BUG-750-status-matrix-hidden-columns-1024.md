---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-750：1024 状态栏议题矩阵右列被隐藏且无可视滚动提示

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：QualityRadar matrixWrap

## 症状

343px 栏内 table 493 > 321，右两列隐藏；matrixWrap 有 overflow-x:auto 但静止无滚动条/无提示。

## 复现

st-narrow-1024-bottom；量 table scrollWidth。

## 根因（已证）

矩阵表不响应容器窄宽，overflow 滚动不可见。

## 修法

窄栏矩阵提供可见滚动提示/列折叠/横向滚动条。

## 修复判据

1024 栏内可发现并到达所有列。

## 证据

runtime/exploratory/shots/st-narrow-1024-bottom.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/status.module.css",
    "packages/deep-research-pack/src/client/research-status/QualityRadar.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-750\"",
    "exit": 1,
    "output": "矩阵无横向滚动提示，用例红"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  }
}
```
