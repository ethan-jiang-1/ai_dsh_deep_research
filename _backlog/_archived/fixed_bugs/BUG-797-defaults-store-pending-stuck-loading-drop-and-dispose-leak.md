---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-797：`client/defaults/store` 并发刷新竞态永久卡死 `pending: true`、`loading` 态静默丢弃写操作且 `dispose()` 泄漏快照与后续读

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-client-async-resource-lifecycle](../../../notes/implemented/bug-fix/2026-12-13-client-async-resource-lifecycle.md)）

## 症状
在 `packages/deep-research-pack/src/client/defaults/store.ts`（L107–L255）中存在三处并发与生命周期状态机缺陷：
1. **并发 `refresh` 与 `runWrite` 竞态导致 `pending: true` 永久卡死**：`refresh()` 在 L116（任何 `await` 之前）快照 `const current = stateOf(sessionId)`，在异步读盘完成后的 L157 用 `pending: current.pending` 覆写整个快照。如果某个 `refresh(sessionId, true)` 在写操作进行中启动（此时 `current.pending === true`），随后写操作结束并把 `pending` 置回 `false`（L185/L197），晚些完成的并发 `refresh` 就会把旧的 `pending: true` 写回状态并**永久锁死为 `pending: true`**（导致前端面板全部写按钮长期灰掉）；反过来，若 `refresh` 先于 `runWrite` 启动，完成时也会把运行中的 `pending: true` 覆盖成 `false`；
2. **`phase === 'loading'` 时静默吞掉用户写指令**：L217、L235、L244 在 `setPatch`/`unset`/`clear` 的入队体内部检查 `if (stateOf(sessionId).phase === 'loading') return`，既未等待初始 `refresh`，也不写入 `outcome`，直接静默丢失用户提交；
3. **`dispose()` 未清空快照/写队列且不拦截在飞写入后的状态落盘**：L249–L254 只 abort 了 `controllers` 并清空 `inFlight`/`listeners`，未清空 `states`/`snapshots`/`writeQueues`，也未设 `disposed` 标识——在飞 `deps.execute` 于 `dispose()` 后结算时，还会继续调用 `refresh(sessionId, true)` 发起新一轮 `deps.readText`/`readLibrary`/`listDir` 并将结果写回已销毁的 `snapshots`。

## 分诊与授权
- 严重级：P1 — 设置面板可能被并发刷新永久卡死在保存中（`pending: true`）、首次加载期间改动无提示丢失、HMR 卸载后持续泄漏读请求与内存快照
- 表面 / 边界：client（`client/defaults/store.ts`） / 状态机并发调度边界（`node --import tsx/esm`）
- DSH 不变量：registrations/disposables clean lifecycle + 状态合并不得回退较新写事务的字段
- 触及面：none — 局部修复
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W9 — 批 Note：[2026-12-13-client-async-resource-lifecycle](../../../notes/implemented/bug-fix/2026-12-13-client-async-resource-lifecycle.md)

## 复现
复现状态：稳定 — 并发 `refresh` + 失败 `setPatch` 复现 `pending: true` 永久锁死；`loading` 态 `setPatch` `outcome === null`；`dispose()` 后 `cachedSessionIds` 仍非空且继续触发 `readText`
边界：client store 并发交错边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { createDefaultsStore } from './packages/deep-research-pack/src/client/defaults/store.ts';
import { SessionId } from './vendor/dsh/packages/core/session/src/index.ts';
const s1 = SessionId('s-def-1');
const store1 = createDefaultsStore({ readText: async () => null, readLibrary: async () => ({ kind: 'absent' }), listDir: async () => [], execute: async () => ({ ok: true, value: { result: { text: 'ok' } } }) });
await store1.setPatch(s1, { effort: 'deep' });
const loadingOutcome = store1.getSnapshot(s1).outcome;

let failCount = 0, releaseRead2, rejectExec;
const store2 = createDefaultsStore({
  readText: async () => { failCount++; if (failCount === 2) await new Promise(r => { releaseRead2 = r; }); return null; },
  readLibrary: async () => ({ kind: 'absent' }),
  listDir: async () => [],
  execute: async () => await new Promise((_res, rej) => { rejectExec = rej; }),
});
await store2.refresh(s1);
const wp = store2.setPatch(s1, { effort: 'standard' });
await new Promise(r => setTimeout(r, 10));
const cr = store2.refresh(s1, { force: true });
rejectExec(new Error('boom'));
await wp;
const rightAfterFail = store2.getSnapshot(s1).pending;
releaseRead2();
await cr;
const stuckPending = store2.getSnapshot(s1).pending;

let gate, disposedFlag = false, readsAfterDispose = 0;
const store3 = createDefaultsStore({
  readText: async () => { if (disposedFlag) readsAfterDispose++; return null; },
  readLibrary: async () => ({ kind: 'absent' }),
  listDir: async () => [],
  execute: async () => { await new Promise(r => { gate = r; }); return { ok: true, value: { result: { text: 'ok revision=2' } } }; },
});
await store3.refresh(s1);
const wp3 = store3.setPatch(s1, { effort: 'quick' });
await new Promise(r => setTimeout(r, 10));
disposedFlag = true;
store3.dispose();
const cachedAfterDispose = store3.cachedSessionIds();
gate();
await wp3;
console.log({ loadingOutcome, rightAfterFail, stuckPending, cachedAfterDispose, readsAfterDispose });
store1.dispose(); store2.dispose();
"
```

实测输出：
- `{ loadingDroppedOutcome: null, pendingRightAfterWriteFail: false, stuckPendingAfterConcurrentRefresh: true, cachedIdsAfterDispose: [ 's-def-1' ], readsAfterDispose: 1 }`。

## 根因（假设 → 已证）
已证：`refresh()` 合并新旧快照时取用的是异步 `Promise.all` 开始前抓取的 `current.pending` 与 `current.outcome`，而不是合并写入时刻最新 `stateOf(sessionId)`（实际应只保留写状态由 `pendingWriteCount` 单调计数维护，互不覆盖）；`enqueueWrite` 也未区分初始 `loading`（应先等待当前 `inFlight`/`refresh` 或返回明确 `error`/`loading` outcome）；`dispose()` 缺失 `disposed` 守卫与 `states`/`snapshots`/`writeQueues` 清理。

根因证据：`packages/deep-research-pack/src/client/defaults/store.ts` L116、L157、L180–L198、L217/235/244、L249–L254，及上方交错复现输出。
DSH 不变量：异步并发状态转移只能基于提交点最新状态或独立计数器合成；`dispose()` 之后所有后续效应与状态写入必须短路中止。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（引入 `disposed` 标记与 `pendingWrites` 计数、`refresh` 提交点读取最新 `stateOf(sessionId)` 保留活动写标记、排查同类 `store` 的并发交错与 `dispose()` 清理）

## 修法
1. 在 `refresh()` 结算 `setState` 时，从最新 `stateOf(sessionId)`（或独立 `activeWrites` 计数 > 0）读取 `pending` 与 `outcome`，绝不读取 `await` 前的陈旧 `current.pending`；给 `runWrite` 包裹 `try/finally` 确保任何路径退出都正确归零写计数；
2. 写操作遇到 `phase === 'loading'` 时先 `await refresh(sessionId)` 或在 `disposed` / 读失败时写出明确错误 `outcome`，不再静默丢弃；
3. 增加 `disposed` 布尔门并在 `dispose()` 清空 `states`/`snapshots`/`writeQueues`，所有异步回归前校验 `if (disposed) return`。

## 修复判据
- 报告例：写失败与并发 `refresh` 任意顺序交叉，结束后 `pending` 必为 `false`；`loading` 态调用 `setPatch` 要么先等待加载再写入要么返回显性 `outcome`；`dispose()` 后 `cachedSessionIds()` 为 `[]` 且在飞写结算不会再触发 `readText`/`setState`；
- 邻接变体：`runWrite` 中 `await refresh(sessionId, true)` 抛出或被 abort 时 `pending` 同样恢复 `false`；
- 负控/互补态：串行 `setPatch` → `unset` → `clear` 正常顺序下 `revision`、`outcome` 与缓存行为保持不变。

## 修复关联
修复已进树（W9 批）：pending 用独立写计数；refresh 提交点读最新状态；loading 写等待加载；dispose 终态。去向：implemented — 批 Note [2026-12-13-client-async-resource-lifecycle](../../../notes/implemented/bug-fix/2026-12-13-client-async-resource-lifecycle.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/client/defaults/store.ts", "tests/cockpit/client/defaults/defaults-store.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/defaults/defaults-store.spec.ts -t 'BUG-797'（注入旧 current.pending 与无 disposed 清理）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/defaults/defaults-store.spec.ts -t 'BUG-797'", "exit": 0 },
  "guard": { "path": "tests/cockpit/client/defaults/defaults-store.spec.ts" }
}
```
