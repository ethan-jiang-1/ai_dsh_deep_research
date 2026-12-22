---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1008：ownSessionEventsOf 在首个 session/end-seed { inherited: true } 处截断——违背 vendor 末位标记契约

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C1（RE-51 / RE-31）：对照 vendor `packages/core/session/src/validation.ts:449-458` 与 `session-persistence-jsonl/src/format.ts:82`；动态复现。

## 症状

多层 fork/rewind 会话含多个 `session/end-seed { inherited: true }` 时，vendor 明确要求取**最后一个**标记；`ownSessionEventsOf` 在正向循环首个匹配处即返回，把 `parent-only` 继承事件泄漏进子会话。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/events/journal-wire.ts）× vendor `validation.ts` / ② 行为
- DSH 不变量：fail-loud — seeded/rewind 边界语义必须与 `vendor/dsh` 严格一致
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `ownSessionEventsOf`

```text
ownSessionEventsOf([
  { type: 'session', isSeeded: true },
  { type: 'user/message', id: 'ancestor' },
  { type: 'session/end-seed', data: { inherited: true } },
  { type: 'user/message', id: 'parent-only' },
  { type: 'session/end-seed', data: { inherited: true } },
  { type: 'user/message', id: 'child-own' },
])
// Actual:   ['parent-only', 'session/end-seed', 'child-own'] (3 events)
// Expected: ['child-own'] (1 event)
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/lib/events/journal-wire.ts:263-278` 正向扫描首个 `session/end-seed` 且 `data.inherited === true` 即 `return events.slice(i + 1)`。

## 牵出的失败类

- 同机制第 1 次（嵌套 fork vendor 契约漂移）｜处置：类修。

## 修法

改为逆向查找（或记录 `lastEndSeedIdx`）返回最后一个 `session/end-seed { inherited: true }` 之后的切片。

## 修复判据

- 含 2 个及以上 `session/end-seed { inherited: true }` 时只返回最后一个之后的事件。
- 负控：单个标记正常截断；`isSeeded: true` 但无标记仍 fail-closed 返回 `[]`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/journal-wire.ts",
    "tests/run/shared/journal-wire.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/shared/journal-wire.spec.ts -t BUG-1008",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/shared/journal-wire.spec.ts -t BUG-1008",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/shared/journal-wire.spec.ts"
  }
}
```
