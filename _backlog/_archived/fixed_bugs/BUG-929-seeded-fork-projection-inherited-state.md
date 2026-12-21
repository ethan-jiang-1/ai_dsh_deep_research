---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-929：BUG-903 只修了 run-state，research-projection 的 seeded fork 仍折叠继承前缀——fork 投影仍报 hitl_pending / delivered

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/lib/events/research-projection.ts:187-206`（`initialResearchRunState` 只存
`isSeeded`）、`:212-386`（`applyResearchRunEvent` 从不跳过 inherited prefix）；对照 BUG-903 的修复只改了
`checks/lib/shared/run-state.ts:188-197` 的 `ownEventsOf`，vendor 的 user-questions projection
（`vendor/dsh/packages/interaction/user-questions/src/projection.ts:324-326`）会 `event.seq < inheritedEventCount`
跳过；`packages/deep-research-pack/src/index.ts:560-561` 的 projection `init` 也忽略 `inheritedEventCount`，`:671`
的 run-anchor 直接用 `foldResearchRunEvents(session.snapshotEvents(), session.header)`。PoC
`runtime/classics-round3/events-fold/poc-seeded-fork-fold.ts`。

## 症状

```text
parent: hitl_pending hitl2 isSeeded= false
seeded fork: hitl_pending hitl2 isSeeded= true
seeded fork delivered view: {"schemaVersion":1,"slug":"x","phase":"delivered",…,"isSeeded":true,…}
```

seeded fork 的 `foldResearchRunEvents` 返回继承来的 `hitl_pending` / `delivered`（与 parent 相同），尽管
`isSeeded:true`。BUG-903 已把 `runStateOf` / `leadHitlCandidate` 的这条判据修掉，但同一事实的 projection 消费者仍
未修（BUG-903 卡的「修法」也写了 foldResearchRunEvents 同样处理，fix-evidence 里没有它）。

## 分诊与授权

- 严重级：P1 — 继承前缀仍让 fork 投影/run-anchor 报父会话的 HITL 挂起与交付态（seeded fork 被当成还在等你拍板）。
- 表面 / 边界：pack lib（lib/events/research-projection.ts + index.ts projection init） / ② 行为
- DSH 不变量：fail-loud — 继承事件不是本会话事实；seeded fork 必须按 inheritedEventCount 过滤
- 触及面：pack 公共行为 — run 投影与 run-anchor
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/events-fold/poc-seeded-fork-fold.ts`

边界：② 行为（真实 foldResearchRunEvents）

```text
parent: hitl_pending hitl2 isSeeded= false
seeded fork: hitl_pending hitl2 isSeeded= true
```

## 根因（假设 → 已证）

已证：projection 的 `init(header, inheritedEventCount)` 没接 `inheritedEventCount`，`applyResearchRunEvent` 也没有
跳过 prefix；`isSeeded` 只是 view 字段，没有参与过滤。BUG-903 只修了 run-state 这一份 reader。

## 牵出的失败类

- 同机制第 2 次（BUG-903 的 seeded-fork 继承类）｜处置：类修 — 把 inheritedEventCount 接进 projection init/apply
  或统一 `ownEventsOf` 的边界，所有读同一会话事实的投影都走它。

## 修法

`index.ts` 的 projection `init(header, inheritedEventCount)` 传入并保存计数；`applyResearchRunEvent` 跳过
`seq < inheritedEventCount`（或 `foldResearchRunEvents` 接受边界/只喂 own events）。run-anchor 调用同步。

## 修复判据

- seeded fork 仅含继承的 ask/write/present → 投影不报 hitl_pending / delivered。
- fork 自己的新 ask/write 仍能正常进入投影（负控）。
- BUG-903 的 run-state 用例不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/pack/contract/host-projection-plugin.spec.ts` BUG-929 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "packages/deep-research-pack/src/index.ts",
    "tests/pack/contract/host-projection-plugin.spec.ts",
    "tests/pack/contract/run-anchor.spec.ts",
    "tests/cockpit/lib/events/research-projection.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/host-projection-plugin.spec.ts -t BUG-929",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/host-projection-plugin.spec.ts -t BUG-929",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/host-projection-plugin.spec.ts"
  }
}
```
