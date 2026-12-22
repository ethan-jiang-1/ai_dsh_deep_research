---
status: 排查中
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1125：assertSelectedLabelsAllowed 未校验 multiSelect: false，且 use_recommended/abort/JSON 工件静默丢弃多余参数

> 严重级别：P1｜发现：2026-12-23｜状态：排查中

## 抓法

RE-31 Ch.02 schema-vs-runtime 契约走私审计。

## 症状

单选问题（`multiSelect: false` 或缺省）可提交 `selected: ["Option A", "Option B"]` 被接受；`AnswerInputSchema` 对 `use_recommended`/`abort` 放行 `answers`/`selected`/`custom` 并在运行时静默丢弃；JSON 工件静默忽略 `section`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：mcp（mcp/src/service.ts:360-373,1332 · schemas.ts:107-125 · tools.ts:365-382） / ② 行为
- DSH 不变量：fail-loud — 拒绝与当前 action/工件不兼容的字段，不静默丢弃
- 触及面：mcp 公共行为
- 授权：排查中（本轮用户直派只报不修；转修复就绪后再按授权面执行）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：`assertSelectedLabelsAllowed` 未查 `question.multiSelect`；schema 未按 `action` 收紧或运行时未拒收冲突字段。

## 牵出的失败类

同机制第 1 次｜处置：类修。

## 修法

非 `multiSelect` 问题强制 `selected.length <= 1`；对 `use_recommended`/`abort` 携带 `answers`/`selected`/`custom` 或 JSON 工件携带 `section` 显式抛 `INVALID_ARGUMENT`。

## 修复判据

- 单选传 2 个标签、非法组合参数均报错拒绝。
