---
status: 已修
severity: P1
opened: 2026-12-21
source: audit
---

# BUG-909：follow 流 clean-end 后多路消费者静默停更（watchDelivery 已执行复现；useStatusFeed / HeaderPill / FinalTab / MemberActivity / GraphFeed 同型）

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；followWithCleanEndRetry 有界退避重订（1s/2s/4s，max 3），耗尽抛错；6 消费者接入）

## 抓法

读各 client follow 消费者：`delivery-watch.ts:60`、`useStatusFeed.ts:198`、`ResearchHeaderPill.tsx:78`、`ResearchFinalTab.tsx:131`、`useMemberActivity.ts:56`、`useGraphFeed.ts:98`——`for await` 正常结束（clean end）时循环退出、既不 dispatch 错误也不重订。对照 BUG-888（`watch-method-mutations` 已加 clean-end 退避/上限，`session-stream-store` 补 cleanup）。`runtime/classics-round2/lead/poc-watchdelivery-clearend.mjs` 用立即结束的 fake follow 直调 `watchDelivery`。

## 症状

`watchDelivery`：fake follow 正常结束一次后 `followCalls=1`；`finally` 把 `followed=undefined` 但**没有任何重订触发器**（只有 mounted 通知才触发 `sync()`），于是该会话的交付监听停更——后续 present 不再自动开终稿页签。再发一次 mounted 通知才 `followCalls=2`。

其它消费者同型：`useStatusFeed` 的 journal 流、`ResearchHeaderPill` 的 events 流、`ResearchFinalTab` 的 HITL 流、`useMemberActivity` 的队员流、`useGraphFeed` 的 journal 流（有 catch 重试，但 clean end 不进 catch）在 clean end 后都不会重订/不会进错误态，界面静默停在旧状态。BUG-888 只修了 `watch-method-mutations` 与 `session-stream-store`。

## 分诊与授权

- 严重级：P1 — 流 clean end 后观察面静默停止更新（不再报错，也不重连）——交付/状态页/图/队员卡永久停在旧快照直到切会话。
- 表面 / 边界：client（`delivery-watch.ts`、`useStatusFeed.ts`、`ResearchHeaderPill.tsx`、`ResearchFinalTab.tsx`、`useMemberActivity.ts`、`useGraphFeed.ts`） / ② 行为
- DSH 不变量：fail-loud — 流结束必须可见（错误/重订），不得静默停更
- 触及面：pack 公共行为 — 驾驶舱多路观察面
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/lead/poc-watchdelivery-clearend.mjs`

边界：② 行为（fake follow 立即结束 + watchDelivery 直调）

```text
after clean end: followCalls = 1 followEnded = true
after mounted notify: followCalls = 2
```

## 根因（假设 → 已证）

已证：`watchDelivery` 的 `finally` 复位 `controller`/`followed`，但只有 `mounted.subscribe(sync)` 能再次调用 `watch`；流结束后没有任何调度（无 backoff 重订、无状态提示）。`useStatusFeed` 等连 finally 复位都没有（依赖 effect 重跑）。这是 BUG-888 同一失败类的剩余消费者（上一轮只修了 2 个）。

## 牵出的失败类

- 同机制第 2 次（BUG-888 的 clean-end 类）｜处置：类修 — 一个「follow 流终态」helper/loop 包装：clean end = 可观察事件 + 有界退避重订；所有消费者迁过去。

## 修法

为 `follow` 消费提供统一 loop helper（normal end → 记录 + 有界退避重订；error → 可见错误态 + 重试；abort → 静默退出）；`watchDelivery` 用 `sync()` 重订或 helper；`useStatusFeed`/`HeaderPill`/`FinalTab`/`useMemberActivity`/`useGraphFeed` 同步迁移。

## 修复判据

fake follow 立即 clean end → 自动重订（有上限/退避，非死循环）并在界面上可见状态；abort 不重订（负控）；error 仍有错误态；BUG-888 的 watch-method-mutations 行为不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/cockpit/client/session-follow.spec.ts BUG-909 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/session-follow.ts",
    "packages/deep-research-pack/src/client/contract/delivery-watch.ts",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx",
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/research-status/useMemberActivity.ts",
    "packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts",
    "tests/cockpit/client/session-follow.spec.ts",
    "tests/cockpit/client/delivery-watch.spec.ts",
    "tests/cockpit/lib/events/status-feed.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/session-follow.spec.ts -t BUG-909",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/session-follow.spec.ts -t BUG-909",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/session-follow.spec.ts"
  }
}
```
