---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1023：buildProjectionSafeEvents 丢弃 session/end-seed 并重编号 seq——fork/rewind 投影被清空

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C2（RE-51 / RE-31）：对照 `journal-wire.ts:266-280` 与 `session-log-fallback.ts:226-346`；动态复现。

## 症状

`session/end-seed` 未列入 `RESEARCH_PROJECTION_SAFE_EVENTS` 且事件被从 `seq: 0` 重编号，导致下游 `ownSessionEventsOf` 对 `isSeeded: true` / `origin: "rewind"` 会话 fail-closed 返回空数组。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：host plugin（src/session-log-fallback.ts） / ② 行为
- DSH 不变量：fail-loud — 降级前缀重建不得抹除 seeded/rewind 边界标记
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `buildProjectionSafeEvents`

```text
buildProjectionSafeEvents(
  { id: 's-fork', createdAt: 1000, cwd: '/ws', agentPreset: 'lead', isSeeded: true },
  [userMsg0, { seq: 1, time: 2, type: 'session/end-seed', data: { inherited: true } }, userMsg2],
  true,
)
// Actual: hasEndSeed=false, types='user/message,user/message,turn/start,turn/end,session/title'
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/session-log-fallback.ts:226-346` 漏白名单 `session/end-seed` 且重编号破坏 `inheritedEventCount` 对齐。

## 牵出的失败类

- 同机制第 1 次（RE-31 isloss 翻译丢关键标记）｜处置：类修。

## 修法

在 `RESEARCH_PROJECTION_SAFE_EVENTS` 中保留 `session/end-seed`（含 `data.inherited`），并保留原相对顺序与 `inheritedEventCount` 一致性。

## 修复判据

- 对 `isSeeded: true` 输入，输出保留 `session/end-seed { inherited: true }`，再经 `ownSessionEventsOf` 可正确切出子会话自有事件。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/session-log-fallback.ts",
    "tests/pack/contract/host-session-titles.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/contract/host-session-titles.spec.ts -t BUG-1023",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/contract/host-session-titles.spec.ts -t BUG-1023",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/host-session-titles.spec.ts"
  }
}
```
