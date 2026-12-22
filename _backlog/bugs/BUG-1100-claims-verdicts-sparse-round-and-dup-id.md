---
status: 排查中
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1100：readLatestVerdicts 无 list() 回退遇缺 r2 即 break 丢弃 r3，且同文件重复 claim_id 静默后值覆盖

> 严重级别：P1｜发现：2026-12-23｜状态：排查中

## 抓法

RE-31 Ch.02 边界输入矩阵测试。

## 症状

在缺失 `view.list()` 的视图中，若存在 `verdicts-r1.json` 与 `verdicts-r3.json`（缺 `r2`），回退循环直接 `break` 丢弃 r3；同一 `verdicts` 文件内若含两条 `C1`（先 `unsupported` 后 `supported`），`Map.set` 静默覆盖为 `supported`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack lib（src/lib/run/claims-verdicts.ts:81-155,213-225） / ② 行为
- DSH 不变量：fail-loud — 不得静默丢失新审计轮次或覆盖失败裁决
- 触及面：pack 公共行为
- 授权：排查中（本轮用户直派只报不修；转修复就绪后再按授权面执行）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：`decodeClaims`/`decodeVerdicts` 未拒绝重复 ID；无 `list()` 分支在 `round >= 2` 缺文件时过早中断。

## 牵出的失败类

同机制第 1 次｜处置：实例修。

## 修法

`decodeClaims`/`decodeVerdicts` 检测并拒绝重复 ID；无 `list()` 回退至少做有界稀疏探测或显式返回 `unreadable` 提示需 `list()`。

## 修复判据

- 重复 `id`/`claim_id` 返回 `ok: false`；缺 `r2` 时不静默遗漏 `r3`。
