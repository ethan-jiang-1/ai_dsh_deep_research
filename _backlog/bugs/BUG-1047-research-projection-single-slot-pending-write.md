---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1047：research-projection 单槽 pendingWrite 被并发写覆盖——两次写全失败后 slug 仍被污染

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C5（RE-51 / RE-31）：按 RE-31 并发交错模型构造两条并行 `write` `tool/call` 随后均失败；动态复现。

## 症状

先后发 `c1(drt_alpha/question.md)`、`c2(drt_beta/question.md)` 再依次收到 `c1`/`c2` 均 `isError: true`，最终 `view.slug === "alpha"`（被拒的 `c1` 永久污染投影）。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/events/research-projection.ts） / ② 行为
- DSH 不变量：fail-loud — 失败的工具调用不得在投影状态留下永久脏写入
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `foldResearchRunEvents`

```text
foldResearchRunEvents([
  { type: 'tool/call', data: { callId: 'c1', name: 'write', arguments: { file_path: 'drt_alpha/question.md' } } },
  { type: 'tool/call', data: { callId: 'c2', name: 'write', arguments: { file_path: 'drt_beta/question.md' } } },
  { type: 'tool/result', data: { message: { toolCallId: 'c1', isError: true }, error: { code: 'GUARD_DENIED' } } },
  { type: 'tool/result', data: { message: { toolCallId: 'c2', isError: true }, error: { code: 'GUARD_DENIED' } } },
], { cwd: '/ws' }).slug
// Actual: 'alpha'  (Expected: null)
```

## 根因（假设 → 已证）

已证：`research-projection.ts:327-366` 的 `pendingWrite` 仅为单槽快照而非按 `callId` 索引的待定队列（回滚还会覆盖后来成功的 `deliverables/presented`）。

## 牵出的失败类

- 同机制第 1 次（BUG-884 回滚单槽设计缺陷）｜处置：类修。

## 修法

改为 `pendingWrites` 有界队列/映射（或只在收到非错误 `tool/result` 时才提交 `writeSlug`/`reopenedAt`/`kickoffSeen`——乐观写仅留给无害字段，关键状态走 commit-on-result！）。

## 修复判据

- 并行 `c1`/`c2` 双败 → `slug === null`；`c1` 败 `c2` 成 → `slug === "beta"`；迟到的失败 `write` 不抹掉先到的 `deliverables/presented`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "packages/deep-research-pack/src/index.ts",
    "tests/cockpit/lib/events/research-projection.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts -t BUG-1047",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts -t BUG-1047",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/events/research-projection.spec.ts"
  }
}
```
