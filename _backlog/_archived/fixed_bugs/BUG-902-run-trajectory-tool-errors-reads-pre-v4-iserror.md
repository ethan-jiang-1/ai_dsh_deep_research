---
status: 已修
severity: P1
opened: 2026-12-21
source: toolchain
---

# BUG-902：`run-trajectory` 的 `toolErrors` 读 `data.isError`（v4 在 `data.message.isError`）——真实 v4 日志上工具错误恒 0

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；run-trajectory toolErrors 读 data.message.isError）

## 抓法

读 `checks/lib/analyze/run-trajectory-core.ts:229`（`if (data?.isError || /^Error:/i.test(txt)) toolErrors += 1`）；真实 v4 日志 `tests/fixtures/agent-eval/replay/retry-masking-session.v4.jsonl` 第 15 行是 `data.message.isError = true`、`data.isError = undefined`。`runtime/classics-round2/lifecycle-hunter/poc-trajectory-iserror.ts` 直调。

## 症状

一个 `tool/result` 带 `data.message.isError=true`：`toolCalls = 1 | toolErrors = 0 | data.message.isError = true | data.isError = undefined`。错误计数只靠英文 `Error:` 文本兜底（该日志碰巧以 `Error:` 开头才被数到）；任何非 `Error:` 开头的结构化错误（或本地化文案）都漏计。`probes/analyze/run-trajectory.ts` 报告的 `toolErrors` 因此在真实 v4 日志上失真。

## 分诊与授权

- 严重级：P1 — 轨迹诊断/评测面的错误统计系统性漏计（同一 v4 形状漂移族）。
- 表面 / 边界：checks lib（`checks/lib/analyze/run-trajectory-core.ts`） / ② 行为
- DSH 不变量：verify the world — `isError` 取 vendor v4 的 `data.message.isError`
- 触及面：工具链（analyze / 评测轨迹）
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/lifecycle-hunter/poc-trajectory-iserror.ts`

边界：② 行为（`runTrajectory` 纯函数 + v4 形状）

```text
toolCalls = 1 | toolErrors = 0 | data.message.isError = true | data.isError = undefined
```

## 根因（假设 → 已证）

已证：v4 `tool/result` 的 `isError` 在 `data.message`（`ToolResultMessage`）；`run-trajectory-core.ts:229` 读 `data?.isError`（恒 undefined）。与 BUG-901 的 `eventSummary` 是同一 v4 形状漂移的第二个消费者。

## 牵出的失败类

- 同机制第 2 次（BUG-901 同族：v4 形状没对齐）｜处置：类修 — 抽一个 v4 `toolResultIsError(data)` helper，所有分析面共用。

## 修法

`const isErr = data?.message?.isError === true || data?.isError === true || /^Error:/i.test(txt)`（以 `data.message.isError` 为主，旧形态 fallback）；补真实 v4 日志的 toolErrors 计数 parity 测试。

## 修复判据

真实 v4 日志（`data.message.isError=true`）→ toolErrors 至少 1；旧 `data.isError` 形态仍计（负控）；正常结果不误计。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/analyze/run-trajectory.spec.ts BUG-902 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/analyze/run-trajectory-core.ts",
    "tests/run/analyze/run-trajectory.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/analyze/run-trajectory.spec.ts -t BUG-902",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/analyze/run-trajectory.spec.ts -t BUG-902",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/analyze/run-trajectory.spec.ts"
  }
}
```
