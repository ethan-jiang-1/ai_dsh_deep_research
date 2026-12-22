---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1073：StdioMcpClient 无 JSON try/catch 与 null 防护、子进程崩溃挂死 30s、stdin 未捕获错误且泄漏定时器

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：对比 `mcp/src/stdio-client.ts:16-60,73-84` 与已加固的 `sdk-client.ts`。

## 症状

(1) `stdout` 出现非 JSON 或 `"null"` 直接抛未捕获异常崩进程；(2) 无 `child.once("exit"/"error")`，子进程崩溃/ENOENT 挂满 30s 超时；(3) 无 `child.stdin.on("error")`，对端退出后写 `EPIPE` 崩进程；(4) RPC `setTimeout` 未 `.unref()` 阻滞退出。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：mcp（mcp/src/stdio-client.ts） / ② 行为
- DSH 不变量：fail-loud — 传输客户端不得因对端异常崩溃进程或无限挂起
- 触及面：mcp 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现 — 读码确认 `stdio-client.ts:16-60,73-84` 零 catch / 零 exit/error/stdin 监听 / 零 `.unref()`

```text
// stdio-client.ts:27 bare JSON.parse(line) without try/catch or object check
// stdio-client.ts:48 setTimeout without .unref()
```

## 根因（假设 → 已证）

已证：`stdio-client.ts` 未同步 `sdk-client.ts` 的健壮性防线。

## 牵出的失败类

- 同机制第 2 次（多传输客户端加固不全）｜处置：类修。

## 修法

对齐 `sdk-client.ts`：安全解析非数组普通对象 JSON-RPC 帧、挂 `exit`/`error` 立即 reject 全部 pending、监听 `stdin` error、给 timer 调 `.unref()`。

## 修复判据

- 对端输出噪声/`null` 不崩溃；对端立即退出后 pending RPC `<200ms` 内 reject；完成后事件循环可干净退出。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/stdio-client.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1073",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1073",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
