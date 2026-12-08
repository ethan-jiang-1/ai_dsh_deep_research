---
status: 排查中
severity: P1
opened: 2026-12-09
---

# BUG-748：350px 空白首屏 Hero 标题被裁掉上半截

> 严重级别：P1｜发现：2026-12-09｜状态：排查中（探索性第 5 轮；下一轮修复）｜表面：hero brand / 窄屏布局

## 症状

350×844 空白首页，`Orca Deep Research` 标题上半截不可见（截图 initial-350 / hero350），390 正常。

## 复现

driver initial --viewport 350x844；hero350 系列。

## 根因（已证）

窄屏下 hero 内容高于可用高度，滚动/定位使标题移出容器（待根因确认）。

## 修法

hero 容器最小高度/滚动起点/标题定位修正，保证标题完整可见。

## 修复判据

350×844 标题完整可读且可交互。

## 证据

runtime/exploratory/shots/initial.png（350 run）、hero350-outline.png
