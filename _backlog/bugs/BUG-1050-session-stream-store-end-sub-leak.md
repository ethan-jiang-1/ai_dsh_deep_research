---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1050：session-stream-store 的 endSub 完结未调 cleanup()——泄漏订阅者、abort 监听与全量 events[]

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C5（RE-51 / RE-31）：对照 `failSub`（BUG-888）与 `endSub`（`:108-115`）及 JS async-iteration 规范。

## 症状

上游流正常结束时，`endSub` 向等待中的 `for await` resolve `{ done: true }` 但未调 `sub.cleanup?.()`。按 JS 规范 `for await` 在 `done: true` 时**不会**调用 `iterator.return()`，导致 `sub` 滞留 `subscribers`、`abort` 监听挂到调用方 `signal` 结束，并持续锁住整个 `SharedStream.events[]` 历史缓存（随重试叠加泄漏）。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：client（src/client/contract/session-stream-store.ts） / ② 行为
- DSH 不变量：registrations are effects — 流自然完结同样必须回收订阅与监听
- 触及面：pack 公共行为 / 内存泄漏
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需单测断言 subscriber set size 与 abort listener） — 读码确认 `session-stream-store.ts:108-115,194-196`

```text
// session-stream-store.ts:108-115: endSub sets sub.ended=true & resolves {done:true} without calling sub.cleanup?.()
```

## 根因（假设 → 已证）

已证：`endSub` 漏调 `sub.cleanup?.()`（仅 `failSub` 修复了同类泄漏）。

## 牵出的失败类

- 同机制第 2 次（BUG-888 同源：end vs fail 分支不对称）｜处置：类修。

## 修法

当 `endSub` 队列为空并 resolve `{ done: true }`（或在 `next()` 返回 `{ done: true }`）时执行 `sub.cleanup?.()`。

## 修复判据

- 上游正常完结后 `activeEntry.subscribers.size === 0` 且调用方 `signal` 上无残留 abort 监听器。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/session-stream-store.ts",
    "tests/cockpit/client/session-stream-store.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/session-stream-store.spec.ts -t BUG-1050",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/session-stream-store.spec.ts -t BUG-1050",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/session-stream-store.spec.ts"
  }
}
```
