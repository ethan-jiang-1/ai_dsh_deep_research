---
status: 排查中
severity: P2
opened: 2026-12-09
---

# BUG-748：350px 空白首屏 Hero 标题被裁掉上半截

> 严重级别：P1｜发现：2026-12-09｜状态：排查中（P2 复核；原 P1 证据与正常空白首屏不复现，降级）｜表面：hero brand / 窄屏布局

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


## 复现复核（2026-12-09）

正常 `session-*` 空白会话 350x740 实测 hero 品牌标题 y=24（可见）；y=-35 只出现在 `method-coach-*` 内部会话的 hero（且该会话不应作为普通会话展示，属 BUG-737 路径）。原始 `initial-350` 顶部被裁的行更像 topbar tooltip。降级 P2，待正常空白首屏可重放证据再升 P1。
