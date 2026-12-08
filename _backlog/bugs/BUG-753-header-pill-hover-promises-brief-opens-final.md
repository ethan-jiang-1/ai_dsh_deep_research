---
status: 排查中
severity: P1
opened: 2026-12-09
---

# BUG-753：顶栏胶囊 hover 文案「点击直接阅读简报」但点击打开终稿

> 严重级别：P1｜发现：2026-12-09｜状态：排查中（探索性第 5 轮；下一轮修复）｜表面：pillHoverDelivered

## 症状

`报告已就绪` hover 卡写「点击直接阅读简报」，点击实际打开终稿（brief run 除外/或一律终稿）。

## 复现

st-dark-en-05-pillhover + 点击。

## 根因（已证）

hover 文案与点击目标使用两套语义。

## 修法

文案与行为对齐（统一「阅读终稿」或按 brief 存在分流）。

## 修复判据

hover 描述与点击结果一致。

## 证据

runtime/exploratory/shots/st-dark-en-05-pillhover.png
