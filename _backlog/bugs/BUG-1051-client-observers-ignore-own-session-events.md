---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1051：createFollow 丢弃 frame.header 且 ownSessionEventsOf 在 pack/src 零调用——fork/rewind 历史污染全部客户端视图

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C5（RE-51 / RE-31）：全仓检索 `ownSessionEventsOf` 消费方（`packages/deep-research-pack/src/` 内仅定义，0 调用）并对照 vendor `SessionFollowFrame`。

## 症状

fork/rewind 子会话打开后，驾驶舱各组件把 `session/end-seed` 之前的父会话事件全喂给 `bindingTrust`、`foldHitlPending`、`deriveAnchors`、`streamFailureOf`、`latestFinalDeliveryForSlug` 与 `foldResearchRunEvents`，展示假的 `hitl_pending`、假绿 `delivered`、假断流横幅与错绑定。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：client（session-follow.ts · ResearchHeaderPill · useStatusFeed · useGraphFeed · ResearchFinalTab） / ② 行为
- DSH 不变量：fail-loud — 客户端投影必须与 Host `researchRun` 投影一致隔离继承前缀
- 触及面：pack 公共行为 / 双投影一致
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需 seeded fork 客户端夹具） — 静态 grep 确认 `ownSessionEventsOf` 在 `src/` 零调用且 `session-follow.ts:27-41` 丢弃 `frame.header`

```text
// vendor SessionFollowFrame snapshot carries header.isSeeded & header.origin
// session-follow.ts:27-41 drops frame.header; ownSessionEventsOf has 0 callers in packages/deep-research-pack/src/
```

## 根因（假设 → 已证）

已证：BUG-929/940 在 Host 投影和 `journal-wire.ts` 建立了共享裁剪函数，但客户端流与 5 个消费组件从未接入。

## 牵出的失败类

- 同机制第 3 次（深缝层建好了但客户端未接线）｜处置：类修。

## 修法

在 `session-follow` 保留快照 `header`（`isSeeded`/`origin`），统一经 `ownSessionEventsOf`（修复 BUG-1008 后）向客户端消费面提供自有事件切片。

## 修复判据

- seeded/rewind 子会话打开时不再显示父会话继承的 `hitl_pending`、`delivered`、断流告警或束绑定。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/status-types.ts",
    "packages/deep-research-pack/src/client/contract/session-follow.ts",
    "packages/deep-research-pack/src/client/contract/session-stream-store.ts",
    "tests/cockpit/client/session-follow.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/session-follow.spec.ts -t BUG-1051",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/session-follow.spec.ts -t BUG-1051",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/session-follow.spec.ts"
  }
}
```
