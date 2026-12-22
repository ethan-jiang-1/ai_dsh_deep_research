---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-968：Bearer 认证方案名大小写敏感：RFC 6750/7235 合法的 `bearer <token>` 也得 401

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/http-server.ts:52-53` 的 authHeader.startsWith('Bearer ')；PoC：`runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`（http-1 段）。

## 症状

verifyBearerToken('Bearer ...')=true，verifyBearerToken('bearer ...')=false；HTTP POST 带小写 scheme + 正确 token → 401。RFC 7235 的 auth-scheme 是大小写不敏感的。

## 分诊与授权

- 严重级：P1 — 协议合法的客户端（任一 RFC 兼容 HTTP 栈）拿正确 token 仍被 401 拒；只接受精确 'Bearer ' 前缀。
- 表面 / 边界：mcp/http-server / ② 行为
- DSH 不变量：fail-loud — 认证应接受 RFC 合法的大写/小写 scheme，不能因为拼写差异拒真凭据
- 触及面：none — `mcp/src/http-server.ts:52-53` 的 verifyBearerToken
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`

```text
[http-1] verifyBearerToken(Bearer ...) = true
[http-1] verifyBearerToken(bearer ...) = false
[http-1] POST with lowercase bearer -> HTTP 401
```

## 根因（假设 → 已证）

已证：verifyBearerToken 只做 if (!authHeader.startsWith(prefix)) return false（http-server.ts:52-53），prefix='Bearer ' 大小写敏感；timingSafeEqual 比较的是 scheme 后的 token 部分，scheme 没做归一。

## 牵出的失败类

- 同机制第 1 次（C4 协议边界 / auth-scheme）｜处置：会话头解析 helper 统一做「scheme 大小写不敏感 + 单 SP」。

## 修法

解析 Authorization：split 首个空白，scheme 用 .toLowerCase()==='bearer'，剩余部分按 token 比对。

## 修复判据

- Bearer/bearer 两种 scheme 带对 token 都 200。
- 错 token、缺 header、非 Bearer 依旧 401。
- 常量时间比较保持。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/http-server.spec.ts` 的 BUG-968 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/http-server.ts",
    "mcp/tests/unit/http-server.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-968",
    "exit": 1,
    "output": "× BUG-968：Authorization scheme 大小写不敏感（RFC 7235），Bearer/bearer 带对 token 均 200，错 token/非 Bearer 仍 401 8ms\nAssertionError: Expected values to be strictly equal:\nfalse !== true\nTests  1 failed | 5 skipped (6)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-968",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/http-server.spec.ts"
  }
}
```
