---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-973：重复 Host 头（第一个合法、第二个 evil）被接受并返回 200——RFC 9110 要求 400

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/http-server.ts:147` 的 firstHeader(req.headers.host)：Node 合并同名头为数组时只取第 0 个。PoC：`runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`（http-6 段）。

## 症状

手工 HTTP 帧带 Host: 127.0.0.1:<port> 再带 Host: evil.example → 校验只看第一个（合法），返回 200。RFC 9110 要求多 Host 头必须以 400 拒。

## 分诊与授权

- 严重级：P2 — 重复 Host 的原始帧被接受（用第一个值通过白名单），多 Host 走私/缓存键混淆类路径没被防。
- 表面 / 边界：mcp/http-server / ② 行为
- DSH 不变量：fail-loud — 多个 Host 头必须 400，不能选一个当没看见
- 触及面：none — `mcp/src/http-server.ts:147` 的 firstHeader 只取第一个
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/poc-http-transport.ts`

```text
[http-6] duplicate Host valid-then-evil -> HTTP 200
```

## 根因（假设 → 已证）

已证：firstHeader(req.headers.host)（http-server.ts:147）在 req.headers.host 是数组时只取 [0]，validateHostHeader 收到第一个值即通过；没有 rawHeaders 的 Host 计数检查。

## 牵出的失败类

- 同机制第 1 次（C4 Host 头布局）｜处置：类修 — 任何多值 Host 直接 400。

## 修法

用 req.rawHeaders 统计 host 出现次数 >1 → 400；不要 firstHeader 静默择一。

## 修复判据

- 双 Host 的任意组合 → 400。
- 单 Host 各类正常值仍绿。
- 无 Host 仍按现规则 403。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/http-server.spec.ts` 的 BUG-973 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/http-server.ts",
    "mcp/tests/unit/http-server.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-973",
    "exit": 1,
    "output": "× BUG-973：重复 Host 头（任意顺序）→ 400，单 Host 仍 200 69ms\nAssertionError: duplicate Host (valid then evil) must be 400\n200 !== 400\nTests  1 failed | 5 skipped (6)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/http-server.spec.ts -t BUG-973",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/http-server.spec.ts"
  }
}
```
