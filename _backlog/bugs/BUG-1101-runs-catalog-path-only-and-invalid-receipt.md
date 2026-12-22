---
status: 排查中
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1101：scanRunsCatalog 对 path-only 已删终稿仍报 delivered，且将损坏 delivered.json 静默降级为 in_progress（BUG-1055 未闭环）

> 严重级别：P1｜发现：2026-12-23｜状态：排查中

## 抓法

RE-51 Ch.03 投影完整性复核（复审 BUG-1055 修复）。

## 症状

当 `delivered.json` 仅含 `present.path: "drt_x/final/v2.md"`（无 `version` 字段）且 `v2.md` 已被删但旧 `v1.md`/`final.md` 仍在时，`runs-catalog` 仍报 `status: "delivered"`；当 `delivered.json` 为 `"{not json"` 时，`error` 为 `undefined` 且报 `in_progress`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack lib（src/lib/workspace/runs-catalog.ts:166-177,252-254） / ② 行为
- DSH 不变量：fail-loud — 损坏回执与悬空路径型回执不得冒充正常状态
- 触及面：驾驶舱枢纽投影
- 授权：排查中（本轮用户直派只报不修；转修复就绪后再按授权面执行）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（Track C 实测复现 + 源码复核）。

## 根因（假设 → 已证）

已证：`finalOnDisk` 在 `declaredVersion === null` 时回落到任意存在文件检查，未核验 `present.path` 具体文件名；line 173 仅处理 `unreadable`，漏掉 `invalid`/`empty`。

## 牵出的失败类

同机制第 2 次（BUG-1055 未闭环）｜处置：类修。

## 修法

优先校验回执声明的具体目标文件名（`present.path` basename）在盘；`invalid`/`empty` 回执显式记录 `unreadableError`/`receiptError`。

## 修复判据

- path-only 指向缺失 `v2.md` 时 `delivered !== true`；损坏 `delivered.json` 返回明确错误态而非静默 `in_progress`。
