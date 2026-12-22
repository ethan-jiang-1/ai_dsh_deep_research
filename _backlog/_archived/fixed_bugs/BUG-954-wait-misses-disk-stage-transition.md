---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-954：waitForStatusChange 只在持久化字段变化时醒；盘面推导的 stage 变了（review→reader_prep）但 waiter 仍被挂到超时

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/service.ts:630-638` 唤醒谓词 vs :536-542 用 inspectBundleState 盘面算 stage；:1205-1212 的 onProgress 在 slug/stage/guard 相同时直接 return（不看 evidenceCount）。PoC：`runtime/classics-round4/mcp-service/poc-10-wait-misses-disk-stage.ts`。

## 症状

盘面文件使 getStatusView().progress.stage 从 review 变成 reader_prep；正在等 waitForStatusChange(jobId, 20) 的 waiter 不醒（谓词只看 status/liveStage/hitlLog.length，没 persist 就不 notify），直到 job 走向终态（或 25s 超时）。

## 分诊与授权

- 严重级：P1 — 长轮询承诺的「阶段跃迁即时唤醒」在盘面驱动的 stage 变化上不成立（尤其子代理 Critic 写 readiness 等主会话不产生 session.event 的路径）；LLM 白白阻塞到超时。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — wait 的唤醒条件必须覆盖 getStatusView 会显示的同一投影，不能只看持久化 record
- 触及面：none — `mcp/src/service.ts` 的 waitForStatusChange / onProgress 持久化
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-service/poc-10-wait-misses-disk-stage.ts`

```text
stage view now: reader_prep
waiter settled after stage moved review -> reader_prep? false
BUG: disk-derived stage changed but waitForStatusChange is still blocked (no persist -> no listener notify)
waiter eventually woke only on terminal status: failed
```

## 根因（假设 → 已证）

已证：getStatusView 每次从盘面重算 stage（:523-542），而 waiter 的 onChange 只比 updated.status/liveStage/hitlLog.length（:630-638）；service 的 onProgress 又只在 slug/stage/guard 变化时 persist（:1205-1212）。两套投影不同源。

## 牵出的失败类

- 同机制第 1 次（C5 唤醒/投影不同源）｜处置：类修 — wait 的唤醒建立在 getStatusView 的派生摘要上。

## 修法

onProgress 持久化时带上派生摘要（把 stage/evidenceCount/gapCount/readiness verdict 纳入）；wait 的 onChange 比较摘要；或让等待者定时重算并一变更即 cleanup。

## 修复判据

- 盘面 stage 变化（不产生 liveStage 变化）时 waiter 立即醒，返回新 stage。
- 现有 N19 stage 跃迁/abort/超时语义不变。
- 无事件风暴。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-954 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-954",
    "exit": 1,
    "output": "AssertionError: 盘面 stage 变化后等待者必须在 1000ms 内醒来 — service-idempotency.spec.ts:684 (1 failed | 13 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-954",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
