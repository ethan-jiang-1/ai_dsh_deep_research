---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1094：导出辅助函数 isFallbackSafePublicHost 对非规范 IPv4（0177.0.0.1/127.1/0x7f.0.0.1）返回 true

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地（Wave 1 F1 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.02 SSRF 边界矩阵测试；node 当场复现。

## 症状

`isFallbackSafePublicHost` 对八进制 `0177.0.0.1`、短格式 `127.1`、十六进制 `0x7f.0.0.1` 全部返回 `true`（目前 `fallbackUrlCheck` 经 `new URL()` 规整尚安全，但该导出函数自身存在 fail-open 陷阱）。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack fetch-fallback（src/fetch-fallback/policy.ts:281-291） / ② 行为
- DSH 不变量：fail-loud — 导出 SSRF 判定原语自身必须对非规范 IP 字面量 fail-closed
- 触及面：fetch-fallback 安全原语
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — `isFallbackSafePublicHost("0177.0.0.1")`、`("127.1")`、`("0x7f.0.0.1")` 实测均返回 `true`。

## 根因（假设 → 已证）

已证：`parseIpv4` 返回 `null` 后直接回落 `return host.includes(".")`。

## 牵出的失败类

同机制第 1 次｜处置：实例修。

## 修法

在 `isFallbackSafePublicHost` 内识别非规范数字/十六进制/八进制 IPv4 候选并拒绝（或先经 `new URL` 规整后再判）。

## 修复判据

- `0177.0.0.1`、`127.1`、`0x7f.0.0.1`、`2130706433`、`169.254.169.254` 均返回 `false`；公网域名与公网 IP 仍返回 `true`。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/policy.ts",
    "tests/pack/fetch-fallback/fetch-fallback.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/fetch-fallback/fetch-fallback.spec.ts -t \"BUG-1094\"",
    "exit": 1,
    "output": "true !== false"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/fetch-fallback/fetch-fallback.spec.ts -t \"BUG-1094\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/fetch-fallback/fetch-fallback.spec.ts"
  }
}
```
