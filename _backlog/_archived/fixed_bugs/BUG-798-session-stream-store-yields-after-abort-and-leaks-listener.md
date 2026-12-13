---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-798：`SessionStreamStore` 在取消或销毁后仍从 `sub.queue` 吐出滞留帧，且 `follow` 正常结束时未卸载 `abort` 监听器造成内存泄漏

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-client-async-resource-lifecycle](../../../notes/implemented/bug-fix/2026-12-13-client-async-resource-lifecycle.md)）

## 症状
在 `packages/deep-research-pack/src/client/contract/session-stream-store.ts`（L257–L299）中：
1. **取消/`dispose()` 后继续产出脏帧**：`next()` 在 L275 优先检查 `if (sub.queue.length > 0) return { value: sub.queue.shift(), done: false }`，而后才在 L282 检查 `if (sub.closed || signal.aborted || disposed || activeEntry.ended)`。当上游已提前推送帧到 `sub.queue`（或新订阅者在有历史时刚入队 `{ kind: 'history' }`），即便调用方已经 `controller.abort()` 或整店调用了 `store.dispose()`，后续 `next()` 仍会把队列里残余帧一个个继续吐给已销毁的消费者；
2. **`AbortSignal` 监听器永久泄漏**：L271 注册 `signal.addEventListener('abort', cleanup, { once: true })`，但 `cleanup()`（L257–L270）从不调用 `signal.removeEventListener('abort', cleanup)`（而同文件 `waitForCarrierReconnect` 在 L139 却记得移除）。如果消费方是长寿命外部 `AbortSignal` 或通过正常退出 / `iter.return()` 结束消费，`cleanup` 闭包（进而连带整个 `activeEntry` 历史 `events` 与 `streams` 闭包）一直滞留在该 `AbortSignal` 上直到宿主退出。

## 分诊与授权
- 严重级：P1 — 切会话或 HMR 销毁后旧会话帧仍可能被消费者折叠污染新视图，同时多次翻页/重订会在父 `AbortSignal` 上累积监听器与事件数组泄漏
- 表面 / 边界：client（`client/contract/session-stream-store.ts`） / AsyncIterator + AbortSignal 边界（`node --import tsx/esm`）
- DSH 不变量：可撤回副作用与生命周期清理（abort/dispose 后即停；退出路径卸干净监听器）
- 触及面：none — 局部修复
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W9 — 批 Note：[2026-12-13-client-async-resource-lifecycle](../../../notes/implemented/bug-fix/2026-12-13-client-async-resource-lifecycle.md)

## 复现
复现状态：稳定 — `abort()` 之后调用 `iter.next()` 仍返回 `done: false` 的缓冲事件帧；`iter.return()` 退出后 `removeEventListener` 调用次数为 `0`
边界：client `SessionStreamStore` AsyncIterator 边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { createSessionStreamStore } from './packages/deep-research-pack/src/client/contract/session-stream-store.ts';
import { SessionId } from './vendor/dsh/packages/core/session/src/index.ts';
let release;
const store = createSessionStreamStore(async function* () {
  yield { kind: 'history', events: [{ seq: 0, type: 'turn/start' }] };
  yield { kind: 'event', event: { seq: 1, type: 'assistant/message' } };
  await new Promise(r => { release = r; });
});
const ac = new AbortController();
let added = 0, removed = 0;
const oa = ac.signal.addEventListener.bind(ac.signal), or = ac.signal.removeEventListener.bind(ac.signal);
Object.defineProperty(ac.signal, 'addEventListener', { value: (...a) => { added++; return oa(...a); } });
Object.defineProperty(ac.signal, 'removeEventListener', { value: (...a) => { removed++; return or(...a); } });
const iter = store.follow(SessionId('s1'), ac.signal)[Symbol.asyncIterator]();
await iter.next();
await new Promise(r => setTimeout(r, 15));
ac.abort();
const afterAbort = await iter.next();
await iter.return?.();
const ac2 = new AbortController();
let add2 = 0, rem2 = 0;
const oa2 = ac2.signal.addEventListener.bind(ac2.signal), or2 = ac2.signal.removeEventListener.bind(ac2.signal);
Object.defineProperty(ac2.signal, 'addEventListener', { value: (...a) => { add2++; return oa2(...a); } });
Object.defineProperty(ac2.signal, 'removeEventListener', { value: (...a) => { rem2++; return or2(...a); } });
const iter2 = store.follow(SessionId('s2'), ac2.signal)[Symbol.asyncIterator]();
await iter2.return?.();
release?.(); store.dispose();
console.log({ afterAbortDone: afterAbort.done, afterAbortVal: afterAbort.value, add2, rem2, added, removed });
"
```

实测输出：
- `{ afterAbortDone: false, afterAbortVal: { kind: 'event', event: { seq: 1, type: 'assistant/message' } }, add2: 1, rem2: 0, added: 1, removed: 0 }`（`follow` 在 `ac2.signal` 注册 1 次监听，在 `return()` 时 `removeEventListener` 调用 `0` 次）。

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/contract/session-stream-store.ts` 的 `next()` 把缓冲读取放在关闭/取消状态守卫之前，且 `cleanup()` 中只在 `waitForCarrierReconnect` 写了 `removeEventListener`，漏掉了 `follow()` 自身的 `signal.removeEventListener('abort', cleanup)` 及 `sub.queue.length = 0`。

根因证据：`packages/deep-research-pack/src/client/contract/session-stream-store.ts` L257–L285，及上方实测输出。
DSH 不变量：已中止或已销毁的流迭代器立即结束 `{ done: true }` 并释放排队缓冲与事件监听引用。

## 牵出的失败类
- 同机制第 1 次｜处置：实例修（审计并统一 `session-stream-store.ts` 内所有订阅清理与队列排空语义）

## 修法
1. 在 `next()` 顶部首先判断 `if (sub.closed || signal.aborted || disposed)`（若满足立即调用 `cleanup()` 并返回 `{ value: undefined, done: true }`；注意区分“上游正常 ended 且未 abort/dispose”时应允许先消费完上游正常完结前已入队的尾帧再返回 `done: true`）；
2. 在 `cleanup()` 中补充 `signal.removeEventListener('abort', cleanup)` 与 `sub.queue.length = 0`。

## 修复判据
- 报告例：`ac.abort()` 或 `store.dispose()` 触发后，哪怕 `sub.queue` 内仍有未取帧，下次 `iter.next()` 也必须立刻返回 `{ done: true }`；`iter.return()` 正常退订后 `removeEventListener('abort', cleanup)` 被配对调用且 `sub.queue` 清空；
- 邻接变体：上游同步推送多帧后立刻正常结束（未触发 abort/dispose）时，订阅者仍可完整读完这几帧尾数据后再收 `done: true`；
- 负控/互补态：未取消的多订阅者共享流、WS 载体 `RemoteStreamCarrierError` 静默重连行为不变。

## 修复关联
修复已进树（W9 批）：next() 终态先于缓冲；上游正常结束才清尾帧；cleanup/finishSub 清队列并移除 abort 监听。去向：implemented — 批 Note [2026-12-13-client-async-resource-lifecycle](../../../notes/implemented/bug-fix/2026-12-13-client-async-resource-lifecycle.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/client/contract/session-stream-store.ts", "tests/cockpit/client/session-stream-store.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/session-stream-store.spec.ts -t 'BUG-798'（注入旧队列优先与缺 removeEventListener）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/session-stream-store.spec.ts -t 'BUG-798'", "exit": 0 },
  "guard": { "path": "tests/cockpit/client/session-stream-store.spec.ts" }
}
```
