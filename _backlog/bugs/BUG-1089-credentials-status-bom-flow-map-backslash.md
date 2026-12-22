---
status: 排查中
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1089：doctor credentials-status 对 BOM 版 version:1 误报 FAIL、漏认 YAML flow map refs、尾反斜杠断引号

> 严重级别：P1｜发现：2026-12-23｜状态：排查中

## 抓法

RE-51 Ch.04 跨实现对比（`credentials-status.ts` vs vendor `credentials-local`）。

## 症状

合法 `\uFEFFversion: 1` `.credentials.yaml` 被误判缺 `version:1`；合法 flow map `refs: { DEEPSEEK_API_KEY: "sk-1" }` 漏检假阴性；`stripInlineHash` 未计连续反斜杠导致 `"sk-a\\" # comment` 吞掉注释。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack doctor（src/doctor/credentials-status.ts:28-44,58-66,77-86,138-190） / ② 行为
- DSH 不变量：fail-loud — doctor 凭据判据不得与 vendor YAML 解析器背离
- 触及面：doctor / 启动诊断一致性
- 授权：排查中（本轮用户直派只报不修；转修复就绪后再按授权面执行）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — 传入 `\uFEFFversion: 1\nrefs:\n  DEEPSEEK_API_KEY: "sk-test-123"` 返回 `{ ok: false }`；传入 `refs: { DEEPSEEK_API_KEY: "sk-1" }` 返回 `{ ok: false }`。

## 根因（假设 → 已证）

已证：`readText` 未调用 `stripBom`；`refsScalarCheck` 仅认块级缩进；`stripInlineHash` 仅判 `raw[i - 1] !== "\\"`。

## 牵出的失败类

同机制第 2 次（BUG-1021 残留）｜处置：类修。

## 修法

入口剥除 BOM；补齐 flow map 解析或直接校验（含重复键检查）；反斜杠转义改为奇偶计数。

## 修复判据

- BOM `version:1`、flow map `refs`、含 `\\"` 尾缀的凭据文件均与 vendor 同判。
