---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-967：SdkResearchRunner 每个 health 事件都全量重折事件数组（tracker.health() = evaluateRunHealth(events)）→ O(n²)：8k 事件 7.8s 同步阻塞

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/sdk-runner.ts:261-265` 对每个 HEALTH_EVENT_TYPES 调 tracker.health()，domain.ts:705-724 的 health() 每次 evaluateRunHealth(events) → runHealthOf 全量遍历。PoC：`runtime/classics-round4/mcp-hitl-sdk/poc-06-health-quadratic.ts`。

## 症状

合成 tool/result 流：500→62.5ms、1000→127ms、2000→486ms、4000→2867ms、8000→7799ms；2000→8000 缩放 38.3x（二次）。每个 tool/result 都触发一次全量重折，同步占住 runner 的 notification 处理。

## 分诊与授权

- 严重级：P1 — 长 run 的每个 tool/result 都在同步事件循环上做 O(n) 重折，总成本二次；大的研究 run 事件一多就卡（timeout 可能被拖迟）。
- 表面 / 边界：mcp/sdk-runner / ② 行为
- DSH 不变量：不适用（性能/事件循环）
- 触及面：none — `mcp/src/sdk-runner.ts:261-265` + `packages/deep-research-pack/src/domain.ts:705-724`
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-hitl-sdk/poc-06-health-quadratic.ts`

```text
n      runnerPatternMs  oneFoldMs  ratio
500    62.5             0.27       232
2000   486.2            0.13       3744
8000   7798.7           0.45       17298
scaling 2000 -> 8000: 38.3x (quadratic expects ~16x, linear ~4x)
```

## 根因（假设 → 已证）

已证：createRunTracker.health() 用闭包里累积的 events 整数组调用 evaluateRunHealth → runHealthOf（domain.ts:705-724、health.ts:136-218）全量扫描；sdk-runner 在 HEALTH_EVENT_TYPES 的每个事件（含所有 tool/result）后调用 tracker.health()（sdk-runner.ts:261-265）。push 已增量折叠，health 没有。

## 牵出的失败类

- 同机制第 1 次（C12 性能残余 / 增量状态）｜处置：类修 — health 状态随 push 增量维护，不重折全数组。

## 修法

让 tracker 在 push 时增量维护 health 的 lastActivityAt/lastTurnError/blockedByGuard；或只在需要时（如最终）才求值合并。

## 修复判据

- 事件流 8k 时总耗时不随 n 二次增长（≈线性）。
- health 的既有语义有等价测试。
- no-notification 事件行为不变。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`tests/pack/contract/core-decoupling.spec.ts` 的 BUG-967 用例红→绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/health.ts",
    "packages/deep-research-pack/src/domain.ts",
    "tests/pack/contract/core-decoupling.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/core-decoupling.spec.ts -t BUG-967",
    "exit": 1,
    "output": "AssertionError: BUG-967：health() 不得在查询时重读历史事件，必须使用 push 时增量维护的状态\n7862 !== 0 — createRunTracker.health() 仍对 900 条事件全量重折（core-decoupling.spec.ts:538，1 failed | 8 skipped）"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/core-decoupling.spec.ts -t BUG-967",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/core-decoupling.spec.ts"
  }
}
```
