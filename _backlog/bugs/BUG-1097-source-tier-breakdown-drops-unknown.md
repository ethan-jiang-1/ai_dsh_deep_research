---
status: 排查中
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1097：sourceTierBreakdownOf 将 unknown 剔出分母，90% 未分级时虚报 100% 一手源

> 严重级别：P1｜发现：2026-12-23｜状态：排查中

## 抓法

RE-51 Ch.03 有损投影审计；node 当场复现。

## 症状

当 `{ primary: 1, secondary: 0, tertiary: 0, weak: 0, unknown: 9 }` 时，`sourceTierBreakdownOf` 返回 `{ total: 1, primaryPct: 100 }`，驾驶舱 `QualityRadar` 顶部直接宣称 100% 一手源，隐去 90% 未分级卡片。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack lib + client（evidence-matrix.ts:340-349 · QualityRadar.tsx:117-146） / ② 行为
- DSH 不变量：model-visible ⟺ logged / 投影不编 — 未知项不得从分母蒸发粉饰指标
- 触及面：pack 公共行为 / 驾驶舱投影
- 授权：排查中（本轮用户直派只报不修；转修复就绪后再按授权面执行）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — `sourceTierBreakdownOf({ primary: 1, secondary: 0, tertiary: 0, weak: 0, unknown: 9 })` 实测返回 `{"total":1,"primaryPct":100,"segments":[{"tier":"primary","count":1,"pct":100}]}`。

## 根因（假设 → 已证）

已证：`KNOWN_TIER_ORDER` 不含 `unknown`，`total` 仅对四个已知等级求和。

## 牵出的失败类

同机制第 1 次（RE-51 有损投影）｜处置：类修。

## 修法

分母计入 `unknown`（或在返回中显式拆分 `totalAll` 与 `unknownCount`/`ungradedPct`，UI 禁止把局部占比标成全量一手源占比）。

## 修复判据

- `{ primary: 1, unknown: 9 }` 不再报告 `primaryPct === 100`；UI 同步显示未分级比例。
