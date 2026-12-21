---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-938：收件台用「锚点专用」isInternalMethodSession 判据，把已迁入正式研究的 method-coach 报告挡在首屏之外（侧栏书架仍展示）

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `client/start-and-chrome/inbox-model.ts:83-84`：`methodProbe = { id, projectionValues }` →
`isInternalMethodSession(methodProbe)` → `return null`。对照 `lib/workspace/sidebar-partition.ts:88-95`
（`isInternalMethodSession` 无 run 投影豁免，`id.startsWith('method-coach-')` 直接判内部）与 `:98-102`
（`isInternalMethodCoach` 有 `proj !== null && (phase !== 'idle' || slug !== null)` 豁免）；正例合同
`tests/cockpit/lib/workspace/sidebar-partition.spec.ts:167-188` 的 `method-coach-migrated` 必须留在「研究报告」区。
PoC `node --import tsx/esm runtime/classics-round3/workspace-ui/poc-inbox-migrated-coach.ts`。

## 症状

```text
[inbox] groups = {"wait":[],"fresh":[],"running":[]}
[sidebar] delivered = [ 'method-coach-migrated' ] other = []
[predicate] isInternalMethodSession(id=method-coach-migrated) = true
OBSERVED: inboxShows=false sidebarShows=true
```

id 仍是 `method-coach-*` 但已承载正式研究 run（`researchRun.phase=delivered`、有 `deliveredPath`）的会话：侧栏书架显示
已交付报告，首屏收件台「新报告」是空的。同一 delivered 事实两个消费面相反。

## 分诊与授权

- 严重级：P2 — 首屏漏报已交付研究报告（用户看不到收件台条目），侧栏仍可找到。
- 表面 / 边界：client（start-and-chrome/inbox-model） / ② 行为
- DSH 不变量：不适用（双投影一致性）
- 触及面：pack 公共行为 — 收件台
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/workspace-ui/poc-inbox-migrated-coach.ts`

边界：② 行为（真实 partitionInbox + partitionSidebarSessions 对照）

```text
inbox groups fresh=[]; sidebar delivered=[method-coach-migrated]
```

## 根因（假设 → 已证）

已证：收件台复用了为锚点选择写的严格判据 `isInternalMethodSession`（注释说锚点选择没有「先当教练再用作研究」的
过渡态），而不是侧栏分区用的 `isInternalMethodCoach`（带 run 投影豁免）。`methodProbe` 只传了 id 与
projectionValues，没有 live `projectionsBySession` 的 agentPreset；`method-coach-*` 前缀一条就整条被丢。

## 牵出的失败类

- 同机制第 1 次（内部方法会话判据两份：锚点严格版 vs 侧栏豁免版）｜处置：类修 — 收件台改用带 run 投影豁免的
  `isInternalMethodCoach`，并把「是否需要豁免」参数收成单一函数。

## 修法

`inbox-model.ts` 用 `isInternalMethodCoach`（或同源 helper）替代 `isInternalMethodSession`；补 migrated coach 的
收件台正例；不要删侧栏的豁免（会重开 BUG-648）。

## 修复判据

- `method-coach-*` + delivered researchRun → inbox fresh 含该会话。
- 纯 coach（无 researchRun）→ 仍不进收件台（负控）。
- 侧栏 BUG-648 正例不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/client/v60-inbox-contracts.spec.ts` BUG-938 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/start-and-chrome/inbox-model.ts",
    "tests/cockpit/client/v60-inbox-contracts.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/v60-inbox-contracts.spec.ts -t BUG-938",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/v60-inbox-contracts.spec.ts -t BUG-938",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/v60-inbox-contracts.spec.ts"
  }
}
```
