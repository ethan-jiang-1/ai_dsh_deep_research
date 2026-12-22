---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1049：followWithCleanEndRetry 的 cleanEnds 收到健康帧后永不归零——长会话 4 次正常重连即永久失联

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C5（RE-51 / RE-31）：走读 `session-follow.ts:155-192` 对照 `session-stream-store.ts:183`（`consecutiveCarrierRetries = 0`）。

## 症状

长研究会话在数小时内经历 4 次无关联的正常断流重连（每次均正常收发帧），`cleanEnds` 只增不减，第 4 次后永久抛错退出；`delivery-watch` 永久停止自动开终稿。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：client（session-follow.ts · delivery-watch.ts） / ② 行为
- DSH 不变量：fail-loud — 重试预算只计“连续无进展”，不计长会话累计正常重连
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需假流注入 4 次 yield+end） — 读码确认 `session-follow.ts:155-192` 全函数无 `cleanEnds = 0`

```text
// session-follow.ts:155-192
let cleanEnds = 0
for (;;) { /* yields frames cleanly, then stream ends -> cleanEnds += 1, never reset! */ }
```

## 根因（假设 → 已证）

已证：缺少“本轮收到至少 1 个有效帧（或驻留超阈）即归零 `cleanEnds`”逻辑。

## 牵出的失败类

- 同机制第 1 次（重试预算漏重置）｜处置：类修。

## 修法

在收到首个合法进展帧（`yield`）时把 `cleanEnds` 归零（仅对“零帧立即 EOF”的连续空断流累计并封顶退避）。

## 修复判据

- 连续 10 次“收到帧后正常 EOF”均不抛错且持续重订；连续 4 次“0 帧立即 EOF”仍按上限熔断。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/session-follow.ts",
    "tests/cockpit/client/session-follow.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/session-follow.spec.ts -t BUG-1049",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/session-follow.spec.ts -t BUG-1049",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/session-follow.spec.ts"
  }
}
```
