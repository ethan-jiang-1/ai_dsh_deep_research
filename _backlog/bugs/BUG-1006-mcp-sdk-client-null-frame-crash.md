---
status: 修复落地
severity: P0
opened: 2026-12-22
source: contract
---

# BUG-1006：SdkJsonRpcClient.handleLine 收到合法 JSON 行 null 直接抛未捕获 TypeError 击杀整个 MCP Server

> 严重级别：P0｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：按 RE-31 畸形 JSON-RPC 帧矩阵注入 `"null"`；动态复现。

## 症状

worker stdout 输出一行合法 JSON `null\n` 时，`JSON.parse("null")` 返回 `null` 不抛异常，随后 `frame.id` 同步抛未捕获 `TypeError: Cannot read properties of null (reading "id")`，击杀 MCP 服务进程并中断所有并行任务。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/可用性主路径，须优先处理
- 表面 / 边界：mcp（mcp/src/sdk-client.ts） / ② 行为
- DSH 不变量：fail-loud — 单个畸形/非对象 NDJSON 帧不得击杀整个长驻 MCP 服务进程
- 触及面：mcp 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 调用 `SdkJsonRpcClient.prototype.handleLine("null")`

```text
const client = Object.create(SdkJsonRpcClient.prototype)
client.pending = new Map()
client.handleLine('null')
// Actual:   TypeError: Cannot read properties of null (reading 'id')
// Expected: ignore non-object JSON frame safely
```

## 根因（假设 → 已证）

已证：`mcp/src/sdk-client.ts:201-212`：`handleLine` 包了 `try/catch` 但解析后未检查 `typeof frame === "object" && frame !== null && !Array.isArray(frame)`。

## 牵出的失败类

- 同机制第 2 次（`null`/`[]`/primitive JSON 被当对象访问；见 BUG-1057 `hitl-fold` 同源）｜处置：类修。

## 修法

`handleLine` 在 `JSON.parse` 后强制收窄为非数组普通对象；不合法帧记警告日志后直接返回。

## 修复判据

- 输入 `"null"`、`"123"`、`"true"`、`"[1,2]"`、`"{bad"` 均不抛异常且不中断后续合法 JSON-RPC 响应。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/sdk-client.ts",
    "mcp/tests/unit/deals-guard-compat.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/deals-guard-compat.spec.ts -t BUG-1006",
    "exit": 1,
    "output": "AssertionError: Got unwanted exception: Cannot read properties of null (reading 'id')"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/deals-guard-compat.spec.ts -t BUG-1006",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/deals-guard-compat.spec.ts"
  }
}
```
