# Agent Note: 客户端异步资源有唯一终态与单调归属（BUG-795 / BUG-797 / BUG-798）

Status: implemented

## Problem

三个客户端资源在生命周期边界上各自 fail-open：

1. **方法库写监听（BUG-795）**：`watchMethodLibraryMutations` 的 `follow` 正常结束/报错后不
   复位 `followed`/`controller`，同会话再次 `sync` 直接命中 `followed === sessionId` 永不重订；
   `history` 帧一律 `onSuccess = null`，断线重连/切屏回来的已完成写回执被静默吞掉。
2. **默认值 store（BUG-797）**：`refresh` 在 `await` 前抓 `current.pending`，晚到的并发 refresh
   把写事务已置 false 的 pending 回写成 true（按钮永久灰）；`phase === 'loading'` 时
   `setPatch`/`unset`/`clear` 静默 return；`dispose()` 不清 `states`/`snapshots`/`writeQueues`，
   在飞写结算后仍触发读盘并写回已销毁快照。
3. **会话流 store（BUG-798）**：`next()` 先吐 `sub.queue` 再查 `closed/aborted/disposed`，
   abort/dispose 后仍返回滞留帧；`cleanup()` 不 `removeEventListener`，长寿命 `AbortSignal`
   累积监听器与事件数组。

共同根因不是三个 store，而是三条异步资源纪律缺失：**终态先于缓冲；退出路径释放占用；
状态合并用单调计数而非旧快照；重连用“已见回执高水位”而不是“history 一律静音”**。

## Decision

1. **终态即时生效**：`next()` 在缓冲之前检查 `closed / signal.aborted / disposed`；上游正常
   `ended` 仍允许先消费已入队尾帧再 `done`。`cleanup()` 同时清队列并
   `removeEventListener('abort', cleanup)`；`dispose()` 经 `finishSub` 逐订阅清队列/监听。
2. **退出复位占用**：watcher 的消费协程 `finally` 在 `controller === next` 时复位
   `controller/followed`，流结束/报错后下一次 `sync` 可重订。
3. **单调状态合并**：defaults store 用独立 `pendingWrites` 计数决定 `pending`；`refresh` 在
   提交点读最新 `stateOf(sessionId)` 的 `outcome`，不再回写 `await` 前快照。
4. **loading 不丢写**：写入口先 `await refresh(sessionId)`；仍不可读时写显式 `error` outcome，
   不再静默 return。
5. **dispose 是终态**：`disposed` 门短路所有后续 `setState`/读盘/写结算；`dispose()` 清空
   states/snapshots/writeQueues/pendingWrites/sequences。
6. **重连增量**：watcher 按会话保留 `seenResults` 高水位；首帧 history 只建基线，之后 history
   中未见的成功写回执触发一次 `onMutated`，旧回执/失败结果/非方法库工具不触发。

## Alternatives considered

- **按组件分别补 `if (aborted) return`**：下一个异步资源仍会犯同类；本批三张卡就是三处同族漏。
  否决。
- **history 一律静音**：断线重连/切屏期间后台写库永远不同步（BUG-781 的回归）。否决。
- **用 `current.pending` 并加锁**：锁不解决“旧快照晚到覆盖新状态”；独立计数才是单调事实。
  否决。
- **loading 写直接报错**：用户首帧点击会看到无谓错误；等待一次 refresh 更符合“写不丢”的合同。
  否决。

## Consequences

- 切会话/HMR/断线重连后旧帧不再污染新视图；父 `AbortSignal` 不再累积监听器。
- 设置面板不会永久卡在保存中；loading 期间的写不会无声消失；dispose 后无后续读盘。
- 重连 history 只补一次增量，旧回执不重复刷新。
- 新增客户端异步资源复用这三条纪律：终态先于缓冲、finally 复位、单调计数/高水位。

## Verification

- `node_modules/.bin/vitest run --project spec tests/cockpit/client/defaults/defaults-store.spec.ts tests/cockpit/client/session-stream-store.spec.ts`
  （新增 BUG-795/797/798 用例；分别注入旧 finally/history 静音、旧 `current.pending`、旧队列优先
  与缺 `removeEventListener` 后转红，还原后绿）。
- `pnpm test`、`pnpm typecheck`、`pnpm lint:staged`。

## Related

- [BUG-795](../../../_backlog/_archived/fixed_bugs/BUG-795-watch-method-mutations-skips-reconnect-and-deadlocks-after-stream-end.md)
- [BUG-797](../../../_backlog/_archived/fixed_bugs/BUG-797-defaults-store-pending-stuck-loading-drop-and-dispose-leak.md)
- [BUG-798](../../../_backlog/_archived/fixed_bugs/BUG-798-session-stream-store-yields-after-abort-and-leaks-listener.md)
