---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-509：回合以错误结束时停摆判据仍沉默——`turn/end.reason.error` 没人读

> 状态：已修 — 补 `turn/end.data.reason.error/failure` 信号（字符串或 `{message}`，截断 200 字）+ 新回合清零负控；health.spec 14/14。（去向：none — 机械修复，审查：agent — 交付自审）（2026-12-01）｜严重级：P2（静默死亡的第二形态）

**症状：** 独立实例 `runtime/instances/agent-c` 的第一次 run 因 `llm-deepseek: no API key …`
直接失败：`turn/end` 事件带着 `reason:{kind:'error', error:{message, code}}`，此后 5 分钟无活动，
`watch-run` 报 `TIMEOUT`，而 `health.stalled = false`、`lastTurnError = null`——驾驶舱横幅不会出现，
用户只看到"什么都没发生"。

**盘侧事实（可复判）：**

```text
session-2fbf185d…（agent-c 实例）
turn/end {"turn":1,"reason":{"kind":"error","error":{"message":"llm-deepseek: no API key …","code":"MISSING_CREDENTIAL"}}}
watch-run：quietMs≈338838、lastTurnError:null、stalled:false、STATE: TIMEOUT
```

**根因：** `runHealthOf.failureOf` 只读 `data.error` 与 `llm/retry.data.failure`；而**回合终结错误**
落在 `data.reason.error`（DSH 会话格式的既有形状）。BUG-507 补了 `tool/result` 与悬空回合，
但「回合以错误结束」这一形态仍不在判据内——它既不是悬空（turn 已关），也没有 `data.error`。

**修法（同 diff）：** `failureOf` 增加 `data.reason` 分支（`error` / `failure`，字符串或 `{message}`），
截断 200 字；判据测试新增两例（错误终结 + 静默超阈值 → stalled；新回合清零的负控）。

**判据（实跑）：** 红：删 `reason` 分支 → 「turn/end 的 reason.error…」例 `stalled false` 红；
绿：`tests/cockpit/lib/run/health.spec.mjs` 14/14。

## 修复判据

1. `turn/end` 且 `reason.kind==='error'` 时，`lastTurnError` = 内层 message（截断 200 字）；
2. 静默 ≥ `DEFAULT_STALL_MS` 时 `stalled: true`，横幅走既有 `runStalledBanner`；
3. 负控：错误后新回合 `turn/start` 清零，不翻旧账；
4. `pnpm test:spec` 与 `pnpm verify` 绿。

## 修复落地

```json fix-evidence
{
  "changes": [
    "_backlog/_archived/fixed_bugs/BUG-509-turn-end-error-invisible-to-stall-predicate.md",
    "packages/deep-research-pack/src/lib/run/health.ts",
    "tests/cockpit/lib/run/health.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "node --import tsx/esm --test tests/cockpit/lib/run/health.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-509：turn/end 的 reason.error 计入最后回合错误并触发停摆（lastTurnError null / stalled false）"
  },
  "green": {
    "command": "node --import tsx/esm --test tests/cockpit/lib/run/health.spec.mjs",
    "exit": 0,
    "output": "health.spec 14/14"
  },
  "guard": { "path": "tests/cockpit/lib/run/health.spec.mjs" }
}
```
