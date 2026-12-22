---
status: 排查中
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1108：MCP artifacts/service 与 domain 跨面分裂：summary 取陈旧稿、final symlink 遮蔽旧版、混拼活/持久化态、evidence symlink 报 ok

> 严重级别：P1｜发现：2026-12-23｜状态：排查中

## 抓法

RE-51 Ch.04 多 Runner/跨面差分对比（`mcp/src/artifacts.ts` × `domain.ts` × `mcp/src/service.ts`）。

## 症状

① `final/` 含 `["v2.md", "readable.md"]` 时正文取 `v2.md` 而 `summary` 取陈旧 `readable.md`；② `final/` 未过滤 symlink/目录（存在损坏 `v3.md` 会遮蔽合法 `v2.md`）；③ `research_status` 混拼持久化 `readiness` 与活盘 `claimsSummary`；④ `evidence` 为 symlink/普通文件时 `existsSync` 仍报 `evidenceState: "ok"`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：mcp（mcp/src/artifacts.ts:419-461 · mcp/src/service.ts:852-872） / ② 行为
- DSH 不变量：fail-loud / 投影不编 — 单次响应与跨面不得自相矛盾
- 触及面：mcp 公共行为 / 跨面一致性
- 授权：排查中（本轮用户直派只报不修；转修复就绪后再按授权面执行）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：四处读取策略不一致，且 `artifacts.ts` 未对目录项做 `lstatSync` 普通文件过滤。

## 牵出的失败类

同机制第 2 次（BUG-1074 残留）｜处置：类修。

## 修法

摘要与正文绑定同一选定 `preferred` 源；传入 `selectPreferredFinalFiles` 前仅留常规非空文件；同响应统一快照源；`evidence/` 用 `lstatSync` 校验为真目录（否则报 `unreadable`）。

## 修复判据

- 同一响应内 `summary` 与正文版本一致、坏 `v3.md` symlink 不屏蔽合法 `v2.md`、`evidence` symlink 报 `unreadable`。
