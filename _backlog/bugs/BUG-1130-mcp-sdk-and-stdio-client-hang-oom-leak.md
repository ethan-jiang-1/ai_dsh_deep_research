---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1130：sdk-client 断管挂死 30 分钟、exit 早于 close、id:null 误判请求、无界缓冲与仅杀直系 PID；stdio-client notify 抛错

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.03 运输层故障注入审计。

## 症状

`child.stdin.on("error", () => {})` 吞断管错且 `writeFrame` 静默返回，RPC 挂死至 `timeoutMs`（`session/wait` 最长 30 分钟）；监听 `exit` 早于 `close` 丢尾帧；`id: null` 通知被当成服务端请求；`stdoutBuf`/`stderrBuf` 无上限且 `O(n²)`；未设 `detached` 漏杀孤儿孙进程；`stdio-client.notify()` 对死子进程同步抛 `ERR_STREAM_DESTROYED`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：mcp（mcp/src/sdk-client.ts:130-177,196-199,214-216,250-266,305-317 · stdio-client.ts:25-39,91-93） / ② 行为
- DSH 不变量：fail-loud — 断管/崩溃须立刻拒绝 pending 并回收整个子进程组
- 触及面：mcp 公共行为 / 进程生命周期
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：错误回调为空、未判 `frame.id !== null`、无字节上限、未 `detached: true` + kill `-pid`、`notify` 缺 try/catch。

## 牵出的失败类

同机制第 2 次（BUG-1073 残留）｜处置：类修。

## 修法

断管/写失败立刻 reject 所有 `pending`；改监听 `close`；判 `frame.id !== undefined && frame.id !== null`；加缓冲字节上限与游标切片；`detached: true` 杀进程组；`stdio-client.notify()` 安全早退。

## 修复判据

- 断管后 RPC 立即失败不挂死；`id: null` 正确走 `notificationHandler`；超限无换行输出触发有界失败不 OOM。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/sdk-client.ts",
    "mcp/src/stdio-client.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1130\" mcp/tests/unit/service-idempotency.spec.ts",
    "exit": 1,
    "output": "AssertionError: sdk-client 吞 stdin error、id:null 误路由、stdio-client.notify 未保护断管"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1130\" mcp/tests/unit/service-idempotency.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
