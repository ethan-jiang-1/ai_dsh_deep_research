---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1133：fetch-fallback 缺 normalizeApiKey trim/CRLF 校验、单次调 3 次 resolve、未约束 totalBudgetMs > localTimeoutMs

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.04 契约对齐（对照 vendor `credentials/README.md`）。

## 症状

`resolveCredential` 未做 trim 与控制字符检查，空白/带 `\r\n` 凭据直拼 `Bearer ${key}`；单次回退调用 3 次 `credentials.resolve()`；`config.ts` 未约束 `totalBudgetMs > localTimeoutMs`，可静默禁用回退腿。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack fetch-fallback（src/fetch-fallback/index.ts:80-89,117 · credentials.ts:24-35 · config.ts） / ② 行为
- DSH 不变量：fail-loud — 凭据与预算配置须在入口验证，非法值显式降级/报错
- 触及面：fetch-fallback 安全与可用性
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：仅判断 `value.length > 0`；缺失请求内缓存；schema 缺跨字段约束。

## 牵出的失败类

同机制第 1 次｜处置：实例修。

## 修法

按上游 `normalizeApiKey` 语义执行 trim 与禁用控制字符校验；单次回退复用已解析 key；对 `totalBudgetMs <= localTimeoutMs` 显式 warn 或 schema 拒绝。

## 修复判据

- 空白/带换行凭据判不可用且不拼入 header；单次回退最多调 1 次 `resolve`；预算配置倒挂有显式告警。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/credentials.ts",
    "packages/deep-research-pack/src/fetch-fallback/index.ts",
    "tests/pack/fetch-fallback/fetch-fallback.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1133\" tests/pack/fetch-fallback/fetch-fallback.spec.ts",
    "exit": 1,
    "output": "resolveCredential accepted whitespace-only and CRLF credentials"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1133\" tests/pack/fetch-fallback/fetch-fallback.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/fetch-fallback/fetch-fallback.spec.ts"
  }
}
```
