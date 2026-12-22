---
status: 排查中
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1087：pack 与 mcp 多处权威 JSON 解码器仍使用裸 JSON.parse（重复键走私与 revision 1e100）

> 严重级别：P1｜发现：2026-12-23｜状态：排查中

## 抓法

RE-31 Ch.02 ParseGap 全仓 grep 排查 + node 当场复现。

## 症状

`defaults/command.ts:171`、`research-defaults.ts:232,250`、`method-library-operation.ts:23,58`、`startup/settings.ts:110`、`doctor-core.ts:131` 及 `mcp/src/{http-server,service,sdk-client,stdio-client}.ts` 仍直调裸 `JSON.parse`，重复键静默后值覆盖；`parseDefaults` 另放行 `revision: 1e100`（丢精度破 CAS）。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack + mcp（多处权威解码器） / ② 行为
- DSH 不变量：fail-loud — 与 `json-strict.ts` 单一事实源对齐，拒绝重复/转义重复键与非安全整数
- 触及面：pack 公共行为 / mcp 公共行为
- 授权：排查中（本轮用户直派只报不修；转修复就绪后再按授权面执行）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — `parseDefaults('{"effort":"quick","effort":"deep","revision":1e100}')` 实测 `problems: []`、`revision: 1e+100`；`parseMethodLibraryCommand` 对双 `name` 静默取 `"evil"`。

## 根因（假设 → 已证）

已证：Round 5 `dfbf98dc` 仅迁移了部分文件，未加静态门禁封禁新增/残留权威面裸 `JSON.parse`。

## 牵出的失败类

同机制第 3 次（联动 BUG-1081）｜处置：类修。

## 修法

权威 JSON 解码全部收口至 `parseStrictJson`；`research-defaults.ts` 的 `revision` 改用 `Number.isSafeInteger`；MCP HTTP 在缓冲后进入 `@modelcontextprotocol/server` 前执行重复键预检。

## 修复判据

- 上述各入口对重复键、Unicode 转义重复键与 `revision: 1e100` 均显式拒收。
- 建议同批增加 `no-raw-json-parse` 静态棘轮守卫。
