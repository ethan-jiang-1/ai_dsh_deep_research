---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1048：historyEventsAfter 将有界快照补回的旧事件 push 到末尾不按 seq 排序——倒置折叠时序

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C5（RE-51 / RE-31）：构造重连后 `hasMore: true` 快照补回缺失旧 `seq:90/92` 事件；动态复现。

## 症状

`prev` 为 `[95, 96, 97]`，重连快照含 `[90, 92, 95, 96, 97]`，`historyEventsAfter` 返回 `[95, 96, 97, 90, 92]`。依赖数组尾部的 `foldHitlPending`（误复活已答 ask）和 `streamFailureOf`（误弹旧断流横幅）全部错乱。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：client（client/contract/session-follow.ts） / ② 行为
- DSH 不变量：fail-loud — 合并历史事件流必须保持 `seq` 单调递增
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `historyEventsAfter`

```text
historyEventsAfter(prev /* [95,96,97] */, { kind: 'snapshot', hasMore: true, events: [e90, e92, ...prev] }).map(e => e.seq)
// Actual:   [95, 96, 97, 90, 92]
// Expected: [90, 92, 95, 96, 97]
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/client/contract/session-follow.ts:63-88` 在 `hasMore === true` 分支只去重 `out.push(event)` 未按 `seq` 排序。

## 牵出的失败类

- 同机制第 1 次（BUG-925 快照合并漏保序）｜处置：类修。

## 修法

合并后按数值 `seq` 稳定升序排序（保留无 `seq` 事件相对位置）；必要时在 `streamFailureOf` 中同步按 `seq` 比较。

## 修复判据

- 上述输入合并结果为 `[90, 92, 95, 96, 97]`；`foldHitlPending` 为 `pending: false` 且 `streamFailureOf` 为无错误。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/session-follow.ts",
    "tests/cockpit/client/session-follow.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/session-follow.spec.ts -t BUG-1048",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/session-follow.spec.ts -t BUG-1048",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/session-follow.spec.ts"
  }
}
```
