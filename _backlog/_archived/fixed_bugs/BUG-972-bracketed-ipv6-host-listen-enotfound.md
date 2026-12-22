---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-972：`--host [::1]` 被当成 loopback/宽容放行，但 server.listen 用带方括号的串 → ENOTFOUND [::1]

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/http-server.ts:22` 的 LOOPBACK_HOSTS 含 '[::1]'、:120-126 的 buildAllowedHostnames、:244 server.listen(port, host) 与 :251 的 URL 方括号。PoC：`runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`（http-5 段）。

## 症状

startHttpMcpServer({host:'[::1]'}) → getaddrinfo ENOTFOUND [::1]（listen 收到的是带方括号的 host）。host ::1 可起，但文档/常量又暗示 [::1] 是支持的写法。

## 分诊与授权

- 严重级：P2 — IPv6 host 的「方括号写法」在 listen 处失败——支持面与文档/常量不一致，启动直接抛 ENOTFOUND。
- 表面 / 边界：mcp/http-server / ② 行为
- DSH 不变量：fail-loud — 要么接受 bracket 输入并剥掉再 listen，要么明确拒绝；不能让 listen 以 DNS 错误失败
- 触及面：none — `mcp/src/http-server.ts:22,120-126,244,251`
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`

```text
[http-5] host [::1] failed: getaddrinfo ENOTFOUND [::1]
```

## 根因（假设 → 已证）

已证：LOOPBACK_HOSTS 含 '[::1]'、buildAllowedHostnames 对含冒号的 host 会加方括号，但 server.listen(port, host) 原样收到 '[::1]'；Node 的 lookup 不接受 brackets。host='::1' 的 listen 才是可运行的。

## 牵出的失败类

- 同机制第 1 次（C4 host 边界）｜处置：实例修 — 入口把 [::1] 归一为 ::1 再 listen（URL 再拼回方括号）。

## 修法

在 startHttpMcpServer 开头归一 host（strip 外层 []），用 ::1 去 listen；allowedHostnames 仍同时收 bracket/unbracket。

## 修复判据

- host='[::1]' 可启动并在 url 里带 [::1]。
- host ::1 仍起。
- listen 异常给出明确错误。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/http-server.spec.ts` 的 BUG-972 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/http-server.ts",
    "mcp/tests/unit/http-server.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-972",
    "exit": 1,
    "output": "× BUG-972：host=\"[::1]\" 归一后成功 listen 且 url 仍为方括号形式；::1 同样可起，listen 异常带 host:port 上下文 273ms\nError: getaddrinfo ENOTFOUND [::1]\nTests  1 failed | 5 skipped (6)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-972",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/http-server.spec.ts"
  }
}
```
