---
status: 已修
severity: P2
opened: 2026-12-22
source: audit
---

# BUG-955：只要 onHitlEvent 报过一次，outcome.hitlLogDelta 里剩下的条目就被整包丢弃

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/service.ts:1244-1246`（也 :1259、:1273）：liveHitlCount > 0 ? latest.hitlLog : [...latest.hitlLog, ...hitlLogDelta]。PoC：`runtime/classics-round4/mcp-service/poc-11-hitl-log-delta-dropped.ts`。

## 症状

runner 通过 onHitlEvent 报 live-one，又通过 outcome 的 hitlLogDelta 返回 [live-one, delta-two]：最终 job.hitlLog 只有 ['live-one']——delta-two 消失。

## 分诊与授权

- 严重级：P2 — RunnerOutcome 的两条上报通道（live 回调 + delta 数组）的合并规则有漏洞：一旦有 live 就无条件丢弃 delta，导致 HITL 记录缺条目。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — 两条上报都算数，不能因为一条存在就废弃另一条
- 触及面：none — `mcp/src/service.ts` 的 outcome 合并；SdkResearchRunner 当前把每条 delta 都同步 onHitlEvent
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-service/poc-11-hitl-log-delta-dropped.ts`

```text
hitlLog details: [ 'live-one' ]
hitlLogDelta entries returned by runner: live-one, delta-two
BUG: delta-two is dropped because any live event flips the merge switch
```

## 根因（假设 → 已证）

已证：三处 outcome 合并都是 liveHitlCount > 0 ? latest.hitlLog : [...latest.hitlLog, ...hitlLogDelta]（service.ts:1244-1246 等）。liveHitlCount 只统计 onHitlEvent 期间到达的条数；不会把 outcome 里的 delta 做去重合并。

## 牵出的失败类

- 同机制第 1 次（C5 事件合并 / seam 契约）｜处置：类修 — 合并两条通道并去重，不要二选一。

## 修法

改为把 live 已写进 latest 的条目按身份与 hitlLogDelta 做并集；在类型/注释里写清不变量并补用例。

## 修复判据

- 同时含 live 与 delta 的 runner：最终 hitlLog 含全部、无重复。
- 仅 live / 仅 delta / 两者皆空三种现有路径保持。
- hitlStepsCompleted 与 hitlLog.length 一致。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-955 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-955",
    "exit": 1,
    "output": "AssertionError: Expected values to be strictly deep-equal: actual ['live-one'] vs expected ['live-one','delta-two'] — onHitlEvent 报过 live-one 后，outcome.hitlLogDelta 的 delta-two 被整包丢弃（service-idempotency.spec.ts:1153，1 failed | 19 skipped）"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-955",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
