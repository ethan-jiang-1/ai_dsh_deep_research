---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-977：SdkJsonRpcClient.close() 的 graceMs setTimeout 从不 clear：close 返回后事件循环还被吊 3s（3s→共 6.2s 才 exit）

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/sdk-client.ts:263-278` 的 new Promise<'timeout'>(res => setTimeout(...)) 两个 Promise.race，没有 clearTimeout。PoC：`runtime/classics-round4/mcp-http-boot/explore-sdk-client.ts`（sdk-2 段）。

## 症状

close(3000) 实际 3211ms 返回；进程直到 6207ms 才 exit（close 之后还挂着 ~3s 定时器）。

## 分诊与授权

- 严重级：P2 — 每次 close 都多留一个未清 timer → 进程被延迟 1×graceMs；批量 close/测试会拖尾。
- 表面 / 边界：mcp/sdk-client / ② 行为
- DSH 不变量：不适用（定时器清理）
- 触及面：none — `mcp/src/sdk-client.ts:263-278` 的 race timer
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/explore-sdk-client.ts`

```text
close() returned after 3211 ms; isExited= true
process exited after 6207 ms
```

## 根因（假设 → 已证）

已证：doClose 用 Promise.race([exitPromise, new Promise(res => setTimeout(...))])，timeout Promise 的 timer 从未 clearTimeout（sdk-client.ts:263-278）；即使 exit 已在 3211ms 赢，timer 仍挂到 6.2s。

## 牵出的失败类

- 同机制第 1 次（C5 定时器泄漏）｜处置：类修 — 每次 race 的 timer 都在 finally/早退处 clear。

## 修法

包一个 withTimeout(promise, ms) 并始终 clearTimeout；或用 timer.unref() 使它不吊事件循环（两者都做更稳）。

## 修复判据

- close 返回后事件循环可在 <100ms 内自然退出（无悬挂 timer）。
- close 的超时→SIGTERM→SIGKILL 阶梯行为不变。
- 正常退出无泄漏。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/deals-guard-compat.spec.ts` 的 BUG-977 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/sdk-client.ts",
    "mcp/tests/unit/deals-guard-compat.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/deals-guard-compat.spec.ts -t \"BUG-977\"",
    "exit": 1,
    "output": "AssertionError: close() 返回后事件循环仍被 timer 吊住 1203ms（graceMs=1200 未 clear）\nTests  1 failed | 13 skipped (14)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/deals-guard-compat.spec.ts -t \"BUG-977\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/deals-guard-compat.spec.ts"
  }
}
```
