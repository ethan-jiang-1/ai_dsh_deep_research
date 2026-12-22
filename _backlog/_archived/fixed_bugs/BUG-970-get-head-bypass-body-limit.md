---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-970：GET/HEAD 走 nodeHandler 前不读 body 也不限长：chunked GET 983,040 字节从未 413（返回 405）

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/http-server.ts:198-201`：if (method === 'GET' || method === 'HEAD') { await nodeHandler(...); return } 跳过了 readBoundedBody 与 Content-Length 检查。PoC：`runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`（http-3 段）。

## 症状

对 /mcp 发 GET + chunked body 983,040B（> 256KB）：写完全部字节，server 回 405，从未 413。POST 同样量（chunked）会 413。声明「单次有界流读取强制拦截」但 GET/HEAD 完全绕过。

## 分诊与授权

- 严重级：P1 — 声明的 256KB body 上限只在 POST 路由生效；GET/HEAD 可送任意大 body 且服务端不拒（文档/安全口径不一致）。
- 表面 / 边界：mcp/http-server / ② 行为
- DSH 不变量：fail-loud — 有上限就必须对所有 method 同判（或在入口拒带 body 的 GET/HEAD 413）
- 触及面：none — `mcp/src/http-server.ts:198-201` 的 GET/HEAD 分支
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`

```text
[http-3] GET /mcp with chunked 983040 bytes body -> HTTP 405 | wroteAll= true (no 413)
```

## 根因（假设 → 已证）

已证：handleRequest 的 method === 'GET' || method === 'HEAD' 分支（http-server.ts:198-201）在 readBoundedBody（:203-208）与 Content-Length 检查（:187-195）之前直接 nodeHandler(req,res)，没有经过任何限长；POST 才被 413。

## 牵出的失败类

- 同机制第 1 次（C1 安全限流边界）｜处置：类修 — 在 method 分流前统一处理声明长度/读取上限。

## 修法

对所有带 content-length/transfer-encoding 的请求（含 GET/HEAD）先做同类限长；GET/HEAD 若带 body 就 413 或 consume/destroy；统一入口。

## 修复判据

- GET/HEAD 带 >256KB body → 413（或 400/405 且不读入）。
- POST 的 Content-Length/chunked 413 仍绿。
- 正常 GET（无 body）仍走既有路径。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/http-server.spec.ts` 的 BUG-970 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/http-server.ts",
    "mcp/tests/unit/http-server.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-970",
    "exit": 1,
    "output": "× BUG-970：GET/HEAD 的 chunked body 与 POST 同过 256KB 上限 → 413，正常无 body GET 仍 405 25ms\nAssertionError: GET + 983040-byte chunked body must hit the body limit\n405 !== 413\nTests  1 failed | 5 skipped (6)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-970",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/http-server.spec.ts"
  }
}
```
