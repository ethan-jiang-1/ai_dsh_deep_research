---
status: 已修
severity: P1
opened: 2026-12-21
source: audit
---

# BUG-925：BUG-909 的 clean-end 重订把 useStatusFeed 的 events 换成了 50 条尾部快照（hasMore 被丢）——更早的 HITL ask 静默消失

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `client/contract/session-follow.ts:24-32`（`createFollow` 只 yield `frame.records.map(...)`，**丢掉
`frame.hasMore`/`frame.cursor`**）、`client/research-status/useStatusFeed.ts:204-206`（history 分支
`events = [...frame.events]` 整组替换）、`:89-127`（BUG-909 的 `followWithCleanEndRetry` 会在 clean end 后重订）。
vendor：`vendor/dsh/packages/api/session-controller/src/history.ts:26` `DEFAULT_MAX_MESSAGES = 50`；`types.ts:488-496`
快照带 `hasMore`/`cursor`。PoC `runtime/classics-round3/events-fold/poc-follow-retry-tail-reset.ts` 用真实
`createFollow`/`followWithCleanEndRetry`/`foldHitlPending` 复现。

## 症状

```text
follow calls = 2
history frame exposes hasMore/cursor = false
pending before retry = true
pending after retry snapshot = false
ask still present in accumulated events = false
```

第一次 history 里有一条 pending `ask_user_question`（折叠后 pending=true）。clean end 后重订拿到的是只含最近
50 条的尾部快照（hasMore:true），`useStatusFeed` 用 `events = [...frame.events]` 整体替换 → 更早的 ask 消失，
`foldHitlPending` 翻成 false。同一 replace 模式也出现在 BUG-909 的其他消费者（`ResearchHeaderPill.tsx:80`、
`ResearchFinalTab.tsx:132`、`useMemberActivity.ts:58`、`useGraphFeed.ts:100`、`ResearchStatusTab.tsx:554`、
`session-stream-store.ts:186`），老 deliver/present/write 事实同样可能被清掉。

## 分诊与授权

- 严重级：P1 — BUG-909 修复引入的新回归：流重订后静默丢失已折叠事实（HITL 挂起从「等你拍板」翻回普通态，交付/绑定状态也可能回退）。
- 表面 / 边界：client（session-follow / useStatusFeed 等 6 消费者） / ② 行为
- DSH 不变量：fail-loud — 有界快照（hasMore）不能冒充完整历史覆盖已累积状态
- 触及面：pack 公共行为 — 驾驶舱多路观察面
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/events-fold/poc-follow-retry-tail-reset.ts`

边界：② 行为（真实 createFollow + followWithCleanEndRetry + foldHitlPending）

```text
follow calls = 2
history frame exposes hasMore/cursor = false
pending before retry = true
pending after retry snapshot = false
```

## 根因（假设 → 已证）

已证：`createFollow` 把 vendor snapshot 帧的 `hasMore`/`cursor` 丢掉，只留下 `events`；消费者把每个
`history` 帧当作完整历史并整体替换。BUG-909 之前 clean end 是可见的停更；现在重订成功却静默丢状态。vendor
默认 `maxMessages=50`，所以尾部窗口覆盖是常态而非边角。

## 牵出的失败类

- 同机制第 2 次（BUG-909 clean-end 重订类）｜处置：类修 — 统一 history 合并策略（首次/空数组才替换；重订快照
  按 seq 合并，hasMore 时按 cursor 翻页），保留 `hasMore`/`cursor` 在 JournalFrame 上。

## 修法

`createFollow` 透传 `hasMore`/`cursor`（或帧级 cursor）；`useStatusFeed` 等消费者在非首次 history 时改为按 seq
合并（保留已有 events），`hasMore:true` 时继续拉取旧页。不要以「整组替换」处理重订快照。

## 修复判据

- 老 ask 在重订快照之后仍存在 → `foldHitlPending` 仍 pending=true。
- 首次 history（空累积）仍整体替换（负控）。
- `hasMore:true` 的快照不被当作完整历史；`hasMore:false` 正常全量替换。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/client/research-status/status-feed-behavior.spec.ts` BUG-925 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/session-follow.ts",
    "packages/deep-research-pack/src/client/contract/status-types.ts",
    "packages/deep-research-pack/src/client/contract/session-stream-store.ts",
    "packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx",
    "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/research-status/useMemberActivity.ts",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts",
    "tests/cockpit/client/research-status/status-feed-behavior.spec.ts",
    "tests/cockpit/client/session-follow.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-status/status-feed-behavior.spec.ts -t BUG-925",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-status/status-feed-behavior.spec.ts -t BUG-925",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/status-feed-behavior.spec.ts"
  }
}
```
