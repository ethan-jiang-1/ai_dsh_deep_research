---
status: 排查中
severity: P1
opened: 2026-12-09
---

# BUG-751：未绑定状态页签同屏写「未开始/尚未确认」与「研究中，暂无可见动作」

> 严重级别：P1｜发现：2026-12-09｜状态：排查中（探索性第 5 轮；下一轮修复）｜表面：statusNoActivity 文案

## 症状

未绑定/未开始会话：同屏 `未开始`、`尚未确认`、`本会话尚未绑定研究 run` 与「（研究中，暂无可见动作）」；语义自相矛盾。

## 复现

st-undeliv-top / st-undeliv-1280x800.json。

## 根因（已证）

空态文案固定写「研究中」，未按 unbound/idle 分支。

## 修法

unbound/idle 的空态措辞改为「尚未开始/未绑定」，与其它卡一致。

## 修复判据

同一状态页不出现互相否定的状态词。

## 证据

runtime/exploratory/shots/st-undeliv-top.png
