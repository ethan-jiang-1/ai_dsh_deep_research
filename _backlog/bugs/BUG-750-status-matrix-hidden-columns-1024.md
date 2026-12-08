---
status: 排查中
severity: P1
opened: 2026-12-09
---

# BUG-750：1024 状态栏议题矩阵右列被隐藏且无可视滚动提示

> 严重级别：P1｜发现：2026-12-09｜状态：排查中（探索性第 5 轮；下一轮修复）｜表面：QualityRadar matrixWrap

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
