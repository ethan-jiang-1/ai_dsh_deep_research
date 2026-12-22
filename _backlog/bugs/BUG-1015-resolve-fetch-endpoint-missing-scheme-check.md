---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1015：resolveFetchEndpoint 漏检 HTTP(S) scheme 与 query/fragment/前导空白（漂移 vendor deepseek-auth）

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C2（RE-51 / RE-31）：对照 `vendor/dsh/packages/account/deepseek-auth/src/index.ts:213`；动态复现。

## 症状

`file:`/`javascript:`/`data:` 的 `origin` 同为 `"null"` 通过 `origin === origin` 校验；`ftp:` 也放行；query/fragment 后直接拼 `/fetch`；前导空白未 trim。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：fetch-fallback（src/fetch-fallback/credentials.ts）× vendor `deepseek-auth` / ② 行为
- DSH 不变量：fail-loud — 外发 endpoint 必须严格限定 http/https 且不含 query/fragment/凭据
- 触及面：pack 公共行为 / 安全边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `resolveFetchEndpoint`

```text
resolveFetchEndpoint('file:///etc/passwd')                 // Actual: 'file:///etc/passwd/fetch'
resolveFetchEndpoint('javascript:alert(1)')                // Actual: 'javascript:alert(1)/fetch'
resolveFetchEndpoint('https://api.deepseek.com/v1/tools?foo=bar') // Actual: '.../tools?foo=bar/fetch'
// Expected: undefined for all three
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/fetch-fallback/credentials.ts:44-63` 未检查 `!/^https?:$/u.test(deployment.protocol)`、未拒 `search`/`hash`，也未 trim。

## 牵出的失败类

- 同机制第 1 次（RE-51 vendor 守卫漂移）｜处置：类修。

## 修法

对齐 `deepseek-auth`：校验 `protocol` 仅限 `http:`/`https:`、拒绝非空 `search`/`hash` 与未 trim 空白，失败统一返回 `undefined`。

## 修复判据

- `file:`、`ftp:`、`javascript:`、`data:`、`?foo=bar`、`#frag`、前导空白均返回 `undefined`。
- 负控：`https://api.deepseek.com/v1/tools`（含尾 `/`）返回 `https://api.deepseek.com/v1/tools/fetch`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/credentials.ts",
    "tests/pack/fetch-fallback/fetch-fallback-credentials.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/fetch-fallback/fetch-fallback-credentials.spec.ts -t BUG-1015",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/fetch-fallback/fetch-fallback-credentials.spec.ts -t BUG-1015",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/fetch-fallback/fetch-fallback-credentials.spec.ts"
  }
}
```
