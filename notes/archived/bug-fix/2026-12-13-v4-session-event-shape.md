# Agent Note: 扩展侧会话事件必须满足 V4 canonical 形状与关系（BUG-790 / BUG-800）

Status: implemented
Archived: 2026-12-30

## Problem

两处 pack 手工会话事件绕过了 DSH V4 的 canonical 形状/关系，而 `Session.append` 在内存期不做
全量关系校验，非法事件静默落盘、恢复期才引爆：

1. **活会话 fallback 标题（BUG-790）**：`appendFallbackSessionTitle` 直接 append
   `session/title { messageSeqs: [], source: { kind: 'fallback' } }`。V4 `relationships.ts` 规定
   `messageSeqs` 必须“当且仅当 `source.kind === 'user'` 时为空”；非 user 的空序列非法，
   会话重载时 `restoreReleasedV4Artifact` 抛 `SessionFormatError`。
2. **冷恢复合成事件（BUG-800）**：`buildProjectionSafeEvents` 在无 turn 事件时合成
   `turn/start` / `turn/end` 均不带 `data`，标题也不带 `messageSeqs`。`methodLibraryOperationProjection`
   与 `turnOutlineProjectionDefinition` 命中 `turn/start` 即读 `event.data.turn` → `TypeError`；
   按 V4 恢复同样失败。

两条都是“扩展侧手工拼核心事件”的同一失败类：把宿主 schema 当可省略的显示字段。

## Decision

1. **活会话 fallback 标题引用真实 human `user/message`**：`appendFallbackSessionTitle` 从
   `session.snapshotEvents()` 取最近一条 `source.kind === 'user'` 的 `user/message` seq，写入
   `messageSeqs: [seq]`；找不到可引用消息时返回 `false`，由调用方回退到 `sessionTitle.rename`
   （user 标题，空 messageSeqs 合法），绝不写非法事件。
2. **冷恢复合成 canonical 事件**：
   - `turn/start` 必带 `{ turn: n }`，`turn/end` 必带 `{ turn: n, reason: { kind } }`；原始日志里
     破损的 turn 事件按编号/`completed` 修补后再输出。
   - `session/title` 的 user 标题清空 `messageSeqs`，非 user 标题引用最近 human user/message seq；
     无可引用消息则丢弃该标题。旧日志里 BUG-790 写坏的 fallback 标题在冷恢复时顺带修复。
   - 合成本身不再新增第二套事件工厂：所有形状以 `vendor/dsh` V4 合同为准，测试用
     `restoreReleasedV4Artifact` 做 oracle。

## Alternatives considered

- **fallback 标题改走 `sessionTitle.refresh/rename`**：`rename` 会 supersede 在途 LLM 命名，
   正是 BUG-631 修掉的回归；`refresh` 是异步 provider 路径，不适合 `turn/end` 同步微任务。
  保持 non-pinning fallback 事件、只把关系补合法。否决。
- **放宽/跳过 V4 恢复校验**：vendor 只读，且会让所有旧会话恢复面失去唯一事实；否决。
- **在投影消费侧兜 `data?.turn ?? 1`**：只救两个已知投影，下一个消费方仍会崩；且事件仍是非法
  落盘。根因在生产者，修生产者。否决。
- **冷恢复时把缺失 turn 事件整段丢弃**：`turnOutline`/里程碑需要 turn 边界；丢事件会让投影
  少一段而不是合法。否决。

## Consequences

- 活会话与冷恢复两条路径都只产出 V4 合法事件；`restoreReleasedV4Artifact` 成为回归 oracle。
- 无 human 消息的会话不会写入 fallback 标题（交给 user rename 兜底），不再制造无法恢复的日志。
- 冷恢复会修复旧日志中的非法标题/破损 turn 事件；这是只读投影路径的修复，不改写磁盘日志。
- 新增事件形状若再手工拼装，必须先过同一 V4 restore 用例。

## Verification

- `node_modules/.bin/vitest run --project spec tests/pack/contract/host-title-state-machine.spec.ts`
  （新增 BUG-790/800 用例；注入旧 `messageSeqs: []` / 无 data turn 后转红，还原后绿）。
- 原样复现：`appendFallbackSessionTitle` → `restoreReleasedV4Artifact` 通过；`buildProjectionSafeEvents`
  的 `turn/start`/`turn/end`/`session/title` 逐条 append 到真 `Session` 后 restore 通过。
- `node checks/verify/verify.ts` 与 `pnpm test`。

## Related

- BUG-790（`_backlog/_archived/fixed_bugs/BUG-790-fallback-session-title-breaks-v4-relationships.md`）
- BUG-800（`_backlog/_archived/fixed_bugs/BUG-800-projection-safe-events-emits-dataless-turn-start-crashing-projections.md`）
