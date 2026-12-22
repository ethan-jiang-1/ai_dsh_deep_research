---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1054：RunsView 与 useStatusFeed 忽略 reopenedAt !== null——已重开研究的 run 仍显示绿 delivered

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C5（RE-51 / RE-31）：对比 HeaderPill/Sidebar/Inbox/Anchor 与 `RunsView.tsx:167-181`、`useStatusFeed.ts:485-545`。

## 症状

已交付 run 在后续回合收到实质写入（`reopenedAt !== null`）但尚未改 `question.md` 时，顶栏与侧栏显示重跑，Hub 与 Status 页却继续显示绿色 `delivered` 与 `Open Final`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：client（RunsView.tsx · useStatusFeed.ts） / ② 行为
- DSH 不变量：fail-loud — 同一投影事实在全部观察面展示语义一致
- 触及面：pack 公共行为 / 多视图一致
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现 — 读码确认 `RunsView.tsx:171-181` 与 `useStatusFeed.ts:485-545` 均未读 `reopenedAt`

```text
// research-projection.ts:212 keeps phase==='delivered' when reopenedAt !== null
// RunsView.tsx:171-181 & useStatusFeed.ts never check (reopenedAt ?? null) !== null
```

## 根因（假设 → 已证）

已证：`reopenedAt` 语义散落在消费端各自判断，两处页面漏接。

## 牵出的失败类

- 同机制第 2 次（RE-51 双投影语义分裂）｜处置：类修。

## 修法

抽出统一谓词 `isProjectionReopened(proj)`（或收口进 `phase`/状态视图 helper），在 `RunsView` 与 `useStatusFeed` 同步复用。

## 修复判据

- `reopenedAt !== null` 时 Hub 与 Status 页和 HeaderPill/Sidebar 同样展示重跑态。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "packages/deep-research-pack/src/client/research-hub/RunsView.tsx",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "tests/cockpit/client/research-hub-panel.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-hub-panel.spec.ts -t BUG-1054",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-hub-panel.spec.ts -t BUG-1054",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-hub-panel.spec.ts"
  }
}
```
