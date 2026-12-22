---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-971：配了 allowedOrigins 也不能被浏览器用：OPTIONS 预检 401、200 响应无 Access-Control-Allow-Origin

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/http-server.ts:145-229`：整个 handler 没有 OPTIONS 分支也没有 ACAO 头；allowedOrigins 只做 403 判定，不产出 CORS 头。PoC：`runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`（http-4 段）。

## 症状

allowedOrigins 含 https://trusted.example：OPTIONS 预检（带该 Origin）→ 401；POST 带该 Origin → 200 但响应无 access-control-allow-origin。浏览器因预检失败/缺 ACAO 读不到响应——白名单对浏览器客户端形同虚设。

## 分诊与授权

- 严重级：P2 — 文档把 Origin 白名单写成可配能力，但没做 CORS 预检应答与响应头，浏览器场景根本用不了。
- 表面 / 边界：mcp/http-server / ② 行为
- DSH 不变量：fail-loud — 既然暴露 allowedOrigins 就要按 CORS 语义兑现，或明确只支持无 Origin 的非浏览器客户端
- 触及面：none — `mcp/src/http-server.ts` 的 Origin 处理
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`

```text
[http-4] OPTIONS preflight (allowed origin) -> 401 | ACAO: null
[http-4] POST (allowed origin) -> 200 | ACAO: null
```

## 根因（假设 → 已证）

已证：handleRequest 没有任何 OPTIONS 分支，Origin 校验通过后也没有写 Access-Control-Allow-Origin/Allow-Methods/Allow-Headers（http-server.ts:170-183 只做 403 判断）。allowedOrigins 仅能拒绝，不能使浏览器跨域成功。

## 牵出的失败类

- 同机制第 1 次（C11 文档承诺 vs 实现）｜处置：二选一 — 补完整 CORS 或把 allowedOrigins 文档降格为「非浏览器白名单」。

## 修法

OPTIONS 未鉴权按 allowedOrigins 应答 204 + ACAO/ACAM/ACAH；POST 200 加 ACAO + Vary: Origin；或在 README 明说 browser 用法不支持。

## 修复判据

- 白名单 Origin 的 OPTIONS → 204 并带 ACAO；POST 带 ACAO。
- 非白名单 Origin 仍 403。
- 无 Origin 的普通客户端路径不受影响。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/http-server.spec.ts` 的 BUG-971 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/http-server.ts",
    "mcp/tests/unit/http-server.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-971",
    "exit": 1,
    "output": "× BUG-971：白名单 Origin 的 OPTIONS 预检 204 + ACAO，POST 带 ACAO/Vary；非白名单仍 403，无 Origin 不受影响 14ms\nAssertionError: Expected values to be strictly equal:\n401 !== 204\nTests  1 failed | 5 skipped (6)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-971",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/http-server.spec.ts"
  }
}
```
