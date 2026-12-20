---
status: 已修
severity: P1
opened: 2026-12-20
source: contract
---

# BUG-869：`fetch-fallback` IPv6 / 6to4 / 双尾点 / 凭据 URL 绕过外发白名单 + HTML 硬拼 Markdown

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；IPv6 补 fec0/Teredo/6to4、host 剥全部尾点、拒 userinfo、HTML soft_blocked 转 text；去向：none — 机械修复；审查：通过 — agent 自审，fetch-fallback 15 passed）

## 抓法
读 `packages/deep-research-pack/src/fetch-fallback/policy.ts` 的 `ipv6IsPublic` / `isFallbackSafePublicHost` / `fallbackUrlCheck` 与 `orchestrate.ts` 的 `softBlockedOutcome`；用临时 node 脚本调用这些纯函数并构造 deep HTML 触发 `fetchWithFallback`。

## 症状
- `ipv6IsPublic` 黑名单漏 `fec0::/10`、`2002::/16`（6to4 嵌 `127.0.0.1` / `169.254.169.254`）、Teredo `2001:0::/32`。
- `isFallbackSafePublicHost` 只剥单个尾点；`fallbackUrlCheck` 不拒 `user:pass@host`。
- `softBlockedOutcome` 保留 `body.kind:'html'` 却在 HTML 头部拼 Markdown `> soft_blocked：...`，turndown 会转义或深度 >512 整段被吞成 `[HTML content omitted]`。

## 分诊与授权
- 严重级：P1 — 非公网目标可被外发到第三方 API；本地 200 HTML 的提示可被转换吞掉。
- 表面 / 边界：pack lib（`src/fetch-fallback/`） / ② 行为
- DSH 不变量：fail-loud / 外发边界不可猜
- 触及面：pack 公共行为 — fetch-fallback 安全策略
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`fallbackUrlCheck` / `fetchWithFallback`）

```text
D7_FETCH_POLICY: {"fec0":true,"sixToFourLoopback":true,"sixToFourMeta":true,"creds":true,"doubleDot":true}
13_SOFT_BLOCKED_KIND: html STARTS_WITH_MD: > soft_blocked：...
```

## 根因（假设 → 已证）
IPv6 判定用黑名单（保留段不全）；host 后缀只剥一个尾点；URL 未拒 userinfo；`softBlockedOutcome` 未按 body kind 分处理。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「安全白名单用黑名单枚举保留段；跨 kind 硬拼 Markdown」。

## 修法
用白名单（公网单播）或补全保留段；剥全部尾点；拒 userinfo；softBlocked 对 html 用 HTML 注释 / 独立 body 或转 text 后再加说明。

## 修复判据
上述输入 `safe=false` 或 `blocked` 正确；负控：正常公网 URL 通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/pack/fetch-fallback/fetch-fallback.spec.ts` 15 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/fetch-fallback/policy.ts", "packages/deep-research-pack/src/fetch-fallback/orchestrate.ts", "tests/pack/fetch-fallback/fetch-fallback.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback.spec.ts -t BUG-869", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback.spec.ts -t BUG-869", "exit": 0 },
  "guard": { "path": "tests/pack/fetch-fallback/fetch-fallback.spec.ts" }
}
```
