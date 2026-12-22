---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1059：hitl2RowGate 漏检 reply.time >= ask.time，且 approvalLabelOf 放行 "no finalize"/暂缓/副题串扰

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：对照 `:694` 注释与 `:274-309,422-423,693-699` 实现。

## 症状

(1) 尽管注释声明须证事件顺序，代码只判 `reply.latestReply.time` 为有限数，从不判 `reply.time >= ask.time`；(2) `APPROVAL_NEGATION_PREFIX_RE` 漏 `"no finalize"`/`"暂缓定稿"`/`"finalize: false"`；(3) `collectLabels` 扁平化整卡多题，批准题选 `"暂缓定稿"` 而副题含 `"定稿后通知我"` 即通过。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：run-gates（checks/lib/shared/node-gate-session-gates.ts） / ② 行为
- DSH 不变量：fail-loud — 批准时序与语义不得 fail-open
- 触及面：门禁与验收合同
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（可纯函数直验） — 读码确认 `node-gate-session-gates.ts:274-309,422-423,693-699`

```text
// node-gate-session-gates.ts:693-699 checks typeof time === 'number' && Number.isFinite, never >= ask.time
```

## 根因（假设 → 已证）

已证：缺少时序比较与按题号隔离判定；否定/推迟词表不完整。

## 牵出的失败类

- 同机制第 2 次（否定词漏配 + 整卡扁平化）｜处置：类修。

## 修法

强制 `reply.time >= ask.time`；扩充推迟/否定词表（`no`、`暂缓`、`推迟`、`defer`、`postpone`、`finalize: false`）；只评估 HITL2 批准题本身。

## 修复判据

- 倒序时间、`"no finalize"`、`"暂缓定稿"` 与“批准题拒绝 + 副题提及定稿”全被拒绝；正常正向批准仍通过。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/node-gate-session-gates.ts",
    "tests/run/gates/node-gate-session.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/node-gate-session.spec.ts -t BUG-1059",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/node-gate-session.spec.ts -t BUG-1059",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/node-gate-session.spec.ts"
  }
}
```
