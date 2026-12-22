---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-969：Host: evil.example@127.0.0.1 通过 validateHostHeader，随后 toWebRequest 抛错变 500（本该 403）

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/http-server.ts:147-152` 的 Host 校验与 :211-228 的 toNodeHandler 调用；PoC：`runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`（http-2 段）。

## 症状

Host: evil.example@127.0.0.1:<port> 被 validateHostHeader 认为 hostname 是 loopback（通过），之后 toWebRequest 构造 URL 时因含 credentials 抛异常 → 500。文档承诺畸形 Host → 403。

## 分诊与授权

- 严重级：P2 — 畸形 Host 漏过白名单检查、命中异常路径返回 500；还可让日志被用户输入的 Host 内容注入。
- 表面 / 边界：mcp/http-server / ② 行为
- DSH 不变量：fail-loud — Host 头必须严格拒绝 userinfo 形式，错误应是 4xx 不能变 500
- 触及面：none — `mcp/src/http-server.ts:147-152` 的 validateHostHeader 信任
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`

```text
dsh-deep-research-mcp http error: Request cannot be constructed from a URL that includes credentials: http://evil.example@127.0.0.1:59741/mcp
[http-2] Host: evil.example@127.0.0.1 -> HTTP 500 | body: 55
{"jsonrpc":"2.0","error":{"code":-32603,"message":"Internal server error"},"id":null}
```

## 根因（假设 → 已证）

已证：validateHostHeader 把 evil.example@127.0.0.1 的 hostname 解析为 127.0.0.1 → allowed；之后 nodeHandler 从 Host 构造 URL，带 credentials 的 URL 抛错，catch 变 500。

## 牵出的失败类

- 同机制第 1 次（C4 Host 解析边界）｜处置：Host 校验前置更严格（userinfo/@、逗号、空白）→ 403。

## 修法

在 validateHostHeader 之前/之后自己拒「含 @、空白、逗号、多 Host」的值；对 hostResult 之后再 catch 回 400/403；补 userinfo/逗号 Host 负控。

## 修复判据

- user@host Host → 403（不是 500）。
- 正常 Host/带端口 Host 200。
- 现有坏 Host N24 断言保持 403。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/http-server.spec.ts` 的 BUG-969 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/http-server.ts",
    "mcp/tests/unit/http-server.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-969",
    "exit": 1,
    "output": "× BUG-969：Host 带 userinfo（evil@127.0.0.1）必须 403 而非 URL 构造 500，正常 Host 仍 200 15ms\nAssertionError: Host with userinfo must be rejected with 403 before URL construction\n500 !== 403\nTests  1 failed | 5 skipped (6)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-969",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/http-server.spec.ts"
  }
}
```
