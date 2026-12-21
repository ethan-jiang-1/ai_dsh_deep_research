---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-930：保存预检在途（preparing）不受 operationLocked 保护——用户选另一条目确认丢弃草稿后，旧草稿的保存指令仍被派发

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `client/method-library/useDraftState.ts:137-141`（`operationLocked()` 只查 `pendingOperationRef` /
`queuedOperationRef`）、`:215-227`（`selectMine` 唯一拦阻是 `operationLocked()`）、`:143-155`（`switchSegment`）、
`:329-338`（`cancel`）；对照 `useOperationQueue.ts:322-336`（`preparingTokenRef` + `await readLibrary(...)` 期间
只有 `sending=true`，pending/queued 仍为 null）与 `:393-394`（await 后才写 `pendingOperationRef`）。
PoC 真实渲染 `MethodLibraryView`：`pnpm exec vitest run --config runtime/classics-round3/method-lib/vitest.config.ts -t "C1:"`。

## 症状

编辑 Alpha → 点「保存到方法库」→ 预检 `readLibrary` 在途 → 点左侧 Beta 行（`selectMine`，草稿清空、mode 回 read）→
预检 read 返回后 `runOperation` 继续：算 expected、hash、写 `pendingOperationRef`、`sendCoach(旧 coachId, 旧草稿保存指令)`。

```text
C1 observed: {"sendCalls":1,"modeStillEditing":false,
  "sentMarker":"【方法库操作】{\"operationId\":\"…\",\"action\":\"save\",\"name\":\"Alpha\",\"payloadHash\":\"9de8…\"}",
  "sentRequestId":"…","readCalls":2}
✓ C1: selectMine during save pre-flight clears the draft, yet the discarded save is still sent
```

界面已切到 Beta 的 read 视图，旧草稿的保存指令仍发出；Escape/cancel 与 switchSegment 同根路径。`MethodLibraryView.tsx:477`
的 LibraryRow onSelect 没有 `sending` 禁用，而同文件 `:438` 的「新建」按钮按 `sending` 禁用（同一忙态两种口径）。

## 分诊与授权

- 严重级：P1 — 用户已确认「丢弃未保存草稿」后旧草稿仍被发成写库指令；Method Editor 调 `method_library_upsert` 即落盘，且 UI 回执说「已发送/已保存」。
- 表面 / 边界：client（method-library/useDraftState + useOperationQueue + views） / ② 行为
- DSH 不变量：fail-loud — 已确认丢弃的操作必须作废，不能悄悄继续
- 触及面：pack 公共行为 — 方法库保存流程
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `pnpm exec vitest run --config runtime/classics-round3/method-lib/vitest.config.ts -t "C1:"`

边界：② 行为（真实组件 + 真实 hook + 事件流）

```text
sendCalls: 1; modeStillEditing: false; sentMarker: 保存方法「Alpha」
```

## 根因（假设 → 已证）

已证：忙态有 queued → preparing → pending → unknown 四阶段，`operationLocked()` 只认 queued/pending 两个 ref；
preparing 阶段只置了 `sending` state 与 `preparingTokenRef`，两者都没传给 `useDraftState`。`runOperation` 在 await
回来后也不复核 draft 上下文（未比对 `activeDraftKeyRef`），「丢弃」不会取消已发出的预检。

## 牵出的失败类

- 同机制第 1 次（忙态阶段与锁判据不同步）｜处置：类修 — 把 preparing 纳入 busy（`operationLocked` 加
  `sending`/`preparingTokenRef`），或在 await 返回后比对 draft 上下文不一致即 `failOperation('operationInProgress')`。

## 修法

`operationLocked()` 增加 `sending`/`preparingTokenRef`；LibraryRow onSelect / segment 切换 / Escape / cancel 用同一
busy 判据；`runOperation` await 返回后若 `activeDraftKeyRef.current` 已变则放弃派发。

## 修复判据

- 预检在途时点 Beta → 草稿清空，且 `sendCalls === 0`。
- 预检在途时按 Escape → 不派发保存。
- 正常保存路径（不切条目）仍发出一次（负控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/client/method-library/method-library-queue.spec.ts` BUG-930 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/useOperationQueue.ts",
    "tests/cockpit/client/method-library/method-library-queue.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/method-library/method-library-queue.spec.ts -t BUG-930",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/method-library/method-library-queue.spec.ts -t BUG-930",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/method-library-queue.spec.ts"
  }
}
```
