---
status: 已修
severity: P1
opened: 2026-12-21
source: toolchain
---

# BUG-901：`eventSummary` 读 v3 字段路径（`data.isError` / `data.message.content` / `data.agentPreset`）——v4 真日志上错误/用户文本/preset 三处全静默错

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；eventSummary 读 v4 形状（message.isError / data.content / event.agentPreset））

## 抓法

读 `checks/lib/analyze/session-events-core.ts:60-61,70,77-79`；对照真实 v4 日志（`tests/fixtures/agent-eval/replay/retry-masking-session.v4.jsonl`：`tool/result` 的 `isError` 在 `data.message`，`user/message` 的 `content` 直接在 `data`，header `agentPreset` 在顶层）。`runtime/classics-round2/lifecycle-hunter/poc-event-summary.ts` / `-user.ts` 直调 `eventSummary`。

## 症状

- `tool/result` `data.message.isError = true`：`eventSummary` 输出 `result ok Error: fetch timeout`（把错误判成 ok）。
- `session` header `agentPreset: analyst`：`eventSummary(header)` → `session`（preset 丢失）。
- v4 `user/message` 文本存在：`eventSummary` → `user: `（空，读的是不存在的 `data.message.content`）。
- `assistant/message` 走 `data.message.content` 是对的（v4 assistant 仍有 message），所以同一函数里两种消息形状被当成同一种。

## 分诊与授权

- 严重级：P1 — 人读事件摘要（`session-events` 观测面）在真 v4 日志上把错误标成 ok、用户文本为空、preset 丢失。
- 表面 / 边界：checks lib（`checks/lib/analyze/session-events-core.ts`） / ② 行为
- DSH 不变量：verify the world — 事件形状以 vendor v4 类型/真实日志为准，不按旧版记忆读
- 触及面：工具链（analyze 观测面）
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/lifecycle-hunter/poc-event-summary.ts`

边界：② 行为（`eventSummary` 直调，真实 v4 形状）

```text
data.message.isError = true | data.isError = undefined
eventSummary => result ok Error: fetch timeout
header.agentPreset = analyst | data.agentPreset = undefined
eventSummary(header) => session
v4 user/message data.content[0].text = "2026 年 DSH 插件化架构…"
eventSummary => "user: "
```

## 根因（假设 → 已证）

已证：v4 `tool/result` 的 `isError` 在 `data.message.isError`；v4 `user/message` 的 `data` 就是 message（`content` 直接挂 data）；`session` header 的 `agentPreset` 是顶层字段。`eventSummary` 仍按旧形态读 `data.isError`、`data.message.content`、`data.agentPreset`。

## 牵出的失败类

- 同机制第 1 次（v4 形状漂移）｜处置：实例修 + 补真实 v4 日志的 eventSummary parity 测试（同 `run-trajectory` 的 `data.isError`，见 BUG-902）。

## 修法

`tool/result` 读 `data.message.isError`（兼容旧 `data.isError` 作 fallback）；`user/message` 读 `data.content`（缺则回落 `data.message.content`）；`session` 读顶层 `event.agentPreset`（`fieldOf(event, ...)`）。

## 修复判据

真实 v4 日志上：isError=true → `result ERROR …`；user/message → 有文本；session → `session preset=analyst`；旧形态夹具仍可用（负控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/analyze/session-events.spec.ts BUG-901 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/analyze/session-events-core.ts",
    "tests/run/analyze/session-events.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/analyze/session-events.spec.ts -t BUG-901",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/analyze/session-events.spec.ts -t BUG-901",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/analyze/session-events.spec.ts"
  }
}
```
