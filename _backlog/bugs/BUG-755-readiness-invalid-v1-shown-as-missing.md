---
status: 排查中
severity: P1
opened: 2026-12-09
---

# BUG-755：readiness v1 旧格式被显示为「声明缺失或不可读」，无非法明细

> 严重级别：P1｜发现：2026-12-09｜状态：排查中（探索性第 5 轮；下一轮修复）｜表面：readinessOfSources / StatusRecoveryBanners

## 症状

sodium run 的 review/readiness.json 是合法 JSON（version 1, PASS, round 3），UI 显示「结构化 readiness 声明缺失或不可读」并 Retry；实际是 version 必须为 2/counts 必填的 schema 非法。

## 复现

sodium-status；对照 readiness.json。

## 根因（已证）

banner 文案把所有 `source: invalid` 折成 missing/unreadable，未透出 parser detail。

## 修法

invalid 分支显示具体非法原因（version/counts），与 missing/unreadable 分流。

## 修复判据

非法 v1 显示「不合法：version 必须为 2…」；缺失/不可读仍各自文案。

## 证据

runtime/exploratory/shots/sodium-status.png
