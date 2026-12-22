---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1018：fetch-fallback DNS 解析无超时/取消边界，抛错与 5xx 分支错误码不一致，Config 缺预算/状态码校验

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C2（RE-51 / RE-31）：走读 `index.ts:126`、`orchestrate.ts:238-246,281-289`、`config.ts:34-36`（另见 `policy.ts:217` 漏 `/28` 掩码）。

## 症状

(1) `dns.lookup(hostname, { all: true })` 无 deadline/abort，DNS 卡死时无限挂起；(2) 本地抛错分支 abort 时抛裸 `apiError`、失败时用 local `code`，而 5xx 分支相反（`WEB_ABORTED` / `apiCode`）；(3) `Config` 允许 `localTimeoutMs >= totalBudgetMs` 与 `fallbackOnStatus: [200]`（把正常 200 送给付费 API）；(4) `policy.ts:217` 只判 `0x0010`/`0x0020` 漏了 `2001:11::1` / `2001:21::1`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：fetch-fallback（index.ts · orchestrate.ts · config.ts） / ② 行为
- DSH 不变量：fail-loud — 网络腿受 `totalBudgetMs` 与 `AbortSignal` 严格约束
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需可控挂起 DNS 与 Config 注入） — 读码确认 `index.ts:126` 零 timeout/signal、`config.ts:34-36` 零 cross-field/status 校验；判读：与 `orchestrate.ts:238-289` 分支直接对比可见

```text
// fetch-fallback/index.ts:126
resolveHost: async hostname => (await lookup(hostname, { all: true })).map(entry => entry.address) // unbounded!
// fetch-fallback/config.ts:36
fallbackOnStatus: z.array(z.number()).default([500, 502, 503, 504]) // allows 200!
```

## 根因（假设 → 已证）

已证：`resolveHost` 未包装 race/timeout；两腿失败分支重复编写导致语义分叉；`Config` 缺状态码与预算大小约束；IPv6 ORCHID/discard 段未按 `/28` 掩码。

## 牵出的失败类

- 同机制第 1 次（生命周期超时漏接 + 分支漂移）｜处置：类修。

## 修法

给 `resolveHost` 挂 `withDeadline`/`AbortSignal`；抽出统一失败包装函数对齐 `WEB_ABORTED` 与 `apiCode`；`Config` 限制 `fallbackOnStatus` 为 4xx/5xx 整数且校验 `localTimeoutMs < totalBudgetMs`；IPv6 用 `(second & 0xfff0)` 掩码。

## 修复判据

- 挂起 DNS 在剩余预算到达或 caller abort 时准时退出；两分支错误码契约一致；`fallbackOnStatus` 含 200 时配置校验失败；`2001:11::1` 被判非公网。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/policy.ts",
    "packages/deep-research-pack/src/fetch-fallback/config.ts",
    "packages/deep-research-pack/src/fetch-fallback/orchestrate.ts",
    "tests/pack/fetch-fallback/fetch-fallback.spec.ts",
    "tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.ts -t BUG-1018",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.ts -t BUG-1018",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.ts"
  }
}
```
