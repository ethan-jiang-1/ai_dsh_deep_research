---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1126：http-server 存在 NaN maxBodyBytes 失效上限、Slowloris 无超时、413 连接未关、header 原样透传与 close() 竞态

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.03/04 HTTP 边界健壮性审计。

## 症状

编程传入 `maxBodyBytes: NaN` 令 `Math.max(4_096, NaN) === NaN` 彻底禁用 256KB 限制；无请求/读体超时与连接数上限；413 快拒未 `req.destroy()`/`connection: close`；缓冲后仍原样透传 `transfer-encoding: chunked`；`close()` 先等 `mcpHandler.close()` 再关监听；token 比较提前按长度返回。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：mcp（mcp/src/http-server.ts:62,153,248-270,288-320） / ② 行为
- DSH 不变量：fail-loud — 网络入口须具备有限资源上限与安全关停顺序
- 触及面：mcp 公共行为 / HTTP 安全
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：未校验 `Number.isFinite(options.maxBodyBytes)`；未配置 `requestTimeout`/body timeout；关停顺序反置。

## 牵出的失败类

同机制第 1 次｜处置：类修。

## 修法

校验 `maxBodyBytes` 为有限正整数；设置 `requestTimeout`/body deadline；413 置 `connection: close` 并销毁请求；剥离 `transfer-encoding`/`content-encoding`；先停监听再关 handler；固定长度哈希比较 token。

## 修复判据

- `maxBodyBytes: NaN` 被规范化或抛错拒绝；关停期间拒绝新连接；413 正常关闭连接。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/http-server.ts",
    "mcp/tests/unit/http-server.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1126\" mcp/tests/unit/http-server.spec.ts",
    "exit": 1,
    "output": "AssertionError: maxBodyBytes=NaN 导致 300KB body 绕过 256KB 上限 (400 !== 413)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1126\" mcp/tests/unit/http-server.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/http-server.spec.ts"
  }
}
```
