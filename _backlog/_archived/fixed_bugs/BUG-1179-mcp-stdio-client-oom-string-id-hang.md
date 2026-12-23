---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1179：StdioMcpClient 行缓冲无上限、丢弃字符串 JSON-RPC ID 致挂死且 callTool 强转类型

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 协议级边界探索（Node v24.23.0 动态复现）

## 症状
对端返回合法 JSON-RPC 2.0 字符串 ID（`"id":"1"`）时，`StdioMcpClient.rpc` 忽略响应直到超时挂死；且 `this.buf` 无长度上限（缺换行可 OOM），`callTool` 对 `null`/`[]`/`42` 盲转 `Record<string, unknown>`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F4-mcp-transport；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 动态复现
边界：mcp / ② 行为
```ts
const p = c.rpc("tools/list", {}, 150)
child.stdout.write('{"jsonrpc":"2.0","id":"1","result":{"tools":[]}}\n')
await p // REJECTED: MCP stdio tools/list timed out
```

## 根因（假设 → 已证）
`mcp/src/stdio-client.ts:38-64,107-109` 未同步 `sdk-client.ts`（BUG-1130）的缓冲上限与 ID 校验，`typeof msg.id === "number"` 丢弃字符串 ID。
根因证据：Node v24.23.0 动态复现：`MCP stdio tools/list timed out`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1130）｜处置：类修 — 与 `sdk-client.ts` 对齐帧处理约束

## 修法
为 `stdio-client.ts` 增加 `MAX_LINE_BUF_BYTES` 上限、统一支持 `string | number` 精确匹配 ID（拒对象/数组/布尔）并在 `callTool` 校验 plain object 返回值。

## 修复判据
超长无换行行及时报错关闭；合法数字与字符串 ID 正常匹配；非法 `callTool` JSON 根报错。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/stdio-client.ts",
    "mcp/tests/unit/round7-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-wave4.spec.ts -t \"BUG-1179\"",
    "exit": 1,
    "output": "AssertionError: invalid ID / buffer cap missing"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-wave4.spec.ts -t \"BUG-1179\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round7-wave4.spec.ts"
  }
}
```
