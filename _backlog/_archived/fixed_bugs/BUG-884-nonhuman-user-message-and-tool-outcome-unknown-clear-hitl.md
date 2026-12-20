---
status: 已修
severity: P1
opened: 2026-12-20
source: audit
---

# BUG-884：非人类 `user/message` 与 `TOOL_OUTCOME_UNKNOWN` 双清待决 HITL + 失败写锁协议 + 停止重开态永久转圈

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；HITL 只认真人 source、unknown 保持 pending、失败 write 回滚 writeSlug/pendingWrite、dot 看 isLiveRunning；去向：none — 机械修复；审查：通过 — agent 自审，4 spec 53 passed）

## 抓法
读 `research-projection.ts` 的 `user/message` 分支与 `hitl-fold.ts` 的 `lastAskStateMachine`，对照 vendor `user-questions/src/projection.ts` 的 `TOOL_OUTCOME_UNKNOWN` 处理；临时 node 脚本喂 time-context message / crash result。

## 症状
- 两处 `user/message` 均不查 `source.kind==='user'` → time-context / guard / 子代理通知到达即清空 pending HITL（`7_AFTER_SYS: {"proj":null,"phase":"idle","hitl":{"pending":false}}`）。
- DSH 0.3.0-rc.4 崩溃恢复的 `error.code==='TOOL_OUTCOME_UNKNOWN'` 保持提问活跃，但两折叠器都清 pending（`E7c_CRASH_HITL: {"hitl":{"pending":false},"proj":null,...}`）。
- 护栏拒绝的失败 write 仍设 `writeSlug` / `isSessionProtocolLocked: true`（`8_PROJ: locked: true`）。
- `resolveSessionDotState` 在 `reopenedAt !== null` 时先于 `isLiveRunning` 返回 `ongoing` → 停止后的重开会话永久转圈。

## 分诊与授权
- 严重级：P1 — 待决 HITL 被非人类事件静默清掉（漏审批）；协议锁 / 状态点错误。
- 表面 / 边界：pack lib（`lib/events/research-projection.ts`、`hitl-fold.ts`） / ② 行为
- DSH 不变量：fail-loud — 待决状态不得被无关事件清除
- 触及面：pack 公共行为 — 投影状态机
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`foldResearchRunEvents` / `foldHitlPending`）

```text
7_AFTER_SYS: {"proj":null,"phase":"idle","hitl":{"pending":false}}
8_PROJ: {"slug":"beta","deliveredPath":null,"reopenedAt":null,"phase":"running","locked":true}
E7c_CRASH_HITL: {"hitl":{"pending":false},"proj":null,"dot":"ongoing"}
```

## 根因（假设 → 已证）
`user/message` 分支缺 source.kind 判定；`TOOL_OUTCOME_UNKNOWN` 未特判；failed write 也推进 writeSlug；dot 状态优先级写反。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「投影把任意 user/message 当真人；错误结果照常推进状态」。

## 修法
`user/message` 只认 `source.kind==='user'`；`TOOL_OUTCOME_UNKNOWN` 不清 pending；失败 `tool/result` 不推进 `writeSlug`；dot 先看 `isLiveRunning`。

## 修复判据
上述四例正确；负控：真人消息 / 正常写仍按原逻辑。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；research-projection / hitl-fold / sidebar-partition / host-projection 四 spec 53 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/lib/events/research-projection.ts", "packages/deep-research-pack/src/lib/events/hitl-fold.ts", "packages/deep-research-pack/src/index.ts", "tests/cockpit/lib/events/research-projection.spec.ts", "tests/run/channel/hitl-fold.spec.ts", "tests/cockpit/lib/workspace/sidebar-partition.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts tests/run/channel/hitl-fold.spec.ts tests/cockpit/lib/workspace/sidebar-partition.spec.ts -t BUG-884", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts tests/run/channel/hitl-fold.spec.ts tests/cockpit/lib/workspace/sidebar-partition.spec.ts -t BUG-884", "exit": 0 },
  "guard": { "path": "tests/cockpit/lib/events/research-projection.spec.ts" }
}
```
