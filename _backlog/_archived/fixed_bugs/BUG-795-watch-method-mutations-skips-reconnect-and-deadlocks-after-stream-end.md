---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-795：`watchMethodLibraryMutations` 跳过全部 `history` 帧且流结束/报错不清理 `followed`，导致重连或切屏后永久失明

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-client-async-resource-lifecycle](../../../notes/implemented/bug-fix/2026-12-13-client-async-resource-lifecycle.md)）

## 症状
在 `packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts`（L68–L104）中，客户端监听在屏会话的方法库写工具完成回执并触发 `onMutated`（刷新 `defaultsStore`），但存在三处耦合状态缺陷：
1. **流正常结束或异常退出后永久死锁**：`watch(sessionId)` 在 L74 判断 `if (followed === sessionId) return`，但 L80–L94 的异步消费循环只在开头设置 `followed = sessionId`，无论是 `follow()` 正常结束还是 `catch` 捕获错误（非取消），都没有把 `followed` 重置为 `undefined`。之后再触发 `mounted.subscribe(sync)` 也会命中 `followed === sessionId` 直接返回，永不再重订；
2. **`history` 帧一律传 `onSuccess = null`**：L83–L85 对每条 `frame.kind === 'history'` 都将 `onSuccess` 设为 `null`。当 WebSocket 载体断线重连或从其它页面/Hub 返回重新挂载时，`follow` 先重放包含已完成 `tool/call` + `tool/result` 的 `history` 帧——watcher 内部消耗并删除了 `trackedCalls`，却绝不通知 `onMutated`；
3. **`mounted === undefined` 立即中断并清空追踪状态**：当用户切回 Hub/设置页等无在屏会话画面时（`mounted.getSnapshot() === undefined`），L98 调 `stop()` 中止 `follow` 并销毁 `trackedCalls`，后台完成的库写入随重连落入 `history` 被静音丢弃，导致 `BUG-781` 修补在跨页/重连路径重新失效。

## 分诊与授权
- 严重级：P1 — `defaultsStore` 方法默认在断线重连或流重启/切页回切后静默失同步，用户面板继续显示旧的默认方法
- 表面 / 边界：client（`defaults/watch-method-mutations.ts`） / watcher 状态机单测边界（`node --import tsx/esm`）
- DSH 不变量：client state convergence（WS 重连/重新挂载不得永久卡死观察通道或吞掉状态收敛事件）
- 触及面：none — 局部修复
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W9 — 批 Note：[2026-12-13-client-async-resource-lifecycle](../../../notes/implemented/bug-fix/2026-12-13-client-async-resource-lifecycle.md)

## 复现
复现状态：稳定 — `follow` 返回 `history`（含完成写工具回执）并自然结束后，`onMutated` 计数为 `0`，再次通知 `mounted` 仍停留在 `followCount === 1`
边界：client 状态机直接调用（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { watchMethodLibraryMutations } from './packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts';
import { SessionId } from './vendor/dsh/packages/core/session/src/index.ts';
const sid = SessionId('s-watch-1');
const listeners = new Set();
const toolCall = { type: 'tool/call', seq: 4, time: 900, data: { callId: 'c1', name: 'method_library_upsert' } };
const toolRes = { type: 'tool/result', seq: 5, time: 1000, data: { message: { source: { toolName: 'method_library_upsert', callId: 'c1' } } } };
let followCount = 0; const mutated = [];
const stop = watchMethodLibraryMutations({
  mounted: { getSnapshot: () => sid, subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); } },
  follow: () => { followCount++; return (async function* () { yield { kind: 'history', events: [toolCall, toolRes] }; })(); },
  onMutated: id => mutated.push(id),
});
await new Promise(r => setTimeout(r, 30));
for (const l of listeners) l();
await new Promise(r => setTimeout(r, 30));
console.log({ mutated, followCount });
stop();
"
```

实测输出：
- `{ mutated: [], followCount: 1 }`：`history` 中的工具完成事件未触发 `onMutated`，流结束后触发重同步亦未重新启动 `follow`。

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts` 仅在显式调用 `stop()` 时清零 `followed` 与 `controller`，未在异步 IIFE `finally` 分支（校验 `if (controller === next)` 后）清除已结束的监视会话指针；同时把「首次装载基准 history」与「重连/重挂后包含增量完成回执的 history」混为一谈，一律不向上游发刷新信号。

根因证据：`packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts` L66–L104，及上方实测输出。
DSH 不变量：客户端流监听退出后必须清理占用句柄以允许重建；连接恢复重放的已提交工具成功回执不得永久丢失同步。

## 牵出的失败类
- 同机制第 2 次（`BUG-781` 后新增 watcher 的生命周期边界漏洞）｜处置：类修（统一所有 client `follow` watcher：finally 清理占用状态；区分未完成 `tool/call` 续接与高水位 `seq` 增量通知 `onMutated`）

## 修法
1. 在 `watchMethodLibraryMutations` 的消费协程加入 `finally` 块，当 `controller === next` 时复位 `controller = undefined` 与 `followed = undefined`，确保流正常退出或报错退出后下一次 `sync()` 可恢复监听（并增加指数退避或由 `sync`/事件唤醒）；
2. 在客户端按会话维护已观察到的最高成功写工具回执 `seq` / `callId` 高水位（或对初次挂载前的既往基线记录基线最大值，之后切回或重连 `history` 中新出现的成功写回执触发一次 `onMutated`）。

## 修复判据
- 报告例：`history` 中出现新于基线的成功 `method_library_*` `tool/result` 时触发 `onMutated`；流正常结束/抛错后再次 `sync` 可重启 `follow`；
- 邻接变体：会话从 `s1 -> undefined -> s1` 切换期间 `method_library_set_default` 在后台完成，切回 `s1` 后立即触发 `onMutated`；
- 负控/互补态：历史已消费过（旧基线 `seq <= watermark`）的重放帧与失败的 `tool/result`（`isError: true`）不会重复触发无谓刷新。

## 修复关联
修复已进树（W9 批）：消费协程 finally 复位 followed/controller；首帧 history 建基线，后续新成功回执按高水位触发一次。去向：implemented — 批 Note [2026-12-13-client-async-resource-lifecycle](../../../notes/implemented/bug-fix/2026-12-13-client-async-resource-lifecycle.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts", "tests/cockpit/client/defaults/defaults-store.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/defaults/defaults-store.spec.ts -t 'BUG-795'（注入旧 finally/history 静音）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/defaults/defaults-store.spec.ts -t 'BUG-795'", "exit": 0 },
  "guard": { "path": "tests/cockpit/client/defaults/defaults-store.spec.ts" }
}
```
