---
status: 已修
severity: P0
opened: 2026-12-13
---

# BUG-794：`fetch-fallback` 仅靠 `WEB_BLOCKED_URL` 防外泄，在本地抓取失败或命中回退状态码时将 `127.0.0.1` / `169.254.169.254` / 内网 URL 直接转发至外部 DeepSeek Fetch API

> 严重级别：P0｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-fetch-fallback-public-url-boundary](../../../notes/implemented/bug-fix/2026-12-13-fetch-fallback-public-url-boundary.md)）

## 症状
`packages/deep-research-pack/src/fetch-fallback/policy.ts`（及 `index.ts` 注释）明确承诺安全红线：**非公网地址/内网/本机 URL 绝不能在本地腿失败时外泄给外部第三方 DeepSeek Fetch API**。

但实际实现只把 `NEVER_FALLBACK_ERROR_CODES = new Set(['WEB_INVALID_URL', 'WEB_BLOCKED_URL'])` 作为唯一拦截网；而 DSH 内置的本地提供商 `vendor/dsh/packages/web/web-fetch-http/src/provider.ts`（L37–L38 明示 `can reach intranet and local addresses`）**并不会对 `127.0.0.1` / `localhost` / RFC1918 内网 / `169.254.169.254` 抛出 `WEB_BLOCKED_URL`**！

当本地访问这些内部地址遇到任一如下常见情形时：
- 返回配置状态码（默认 `500/502/503/504`）；
- 返回无/二进制 `Content-Type`（`WEB_UNSUPPORTED_CONTENT_TYPE`）；
- 端口关闭/TLS 失败/不可达（`WEB_PROVIDER_ERROR`）；
- 超时（`WEB_FETCH_TIMEOUT`）；
- 重定向超限或跨域（`WEB_REDIRECT_BLOCKED`）；

`fetchWithFallback` 判定 `!NEVER_FALLBACK_ERROR_CODES.has(code)` 为真，随即将完整内网 URL（包含内网主机名、路径与查询参数中的凭证如 `?token=...`）直接发送至外部 DeepSeek Fetch API。

## 分诊与授权
- 严重级：P0 — 内网/本机/云元数据 URL 及其敏感 query 参数向外泄漏（SSRF 元数据泄露与内网拓扑/Secret 外发边界突破）
- 表面 / 边界：pack plugin (`fetch-fallback`) / 与 `vendor/dsh` `HttpFetchProvider` 真实组合边界
- DSH 不变量：安全边界独立守恒（不得假定上游 `HttpFetchProvider` 替自己拦截非公网目标，实际上上游设计明确允许 `HttpFetchProvider` 访问内网与本机）
- 触及面：pack 公共行为（`fetch-fallback` 网络隐私与外发边界）
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W5 — 单卡（外发前公网地址边界）；批 Note：[2026-12-13-fetch-fallback-public-url-boundary](../../../notes/implemented/bug-fix/2026-12-13-fetch-fallback-public-url-boundary.md)

## 复现
复现状态：稳定 — 使用真实 `HttpFetchProvider` + 本地 `127.0.0.1` HTTP 服务直接复现 `api` leg 被传入 `127.0.0.1` 与 `169.254.169.254` URL
边界：pack `fetch-fallback` + DSH `HttpFetchProvider` 真实组合边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import http from 'node:http';
import { fetchWithFallback, withDeadline } from './packages/deep-research-pack/src/fetch-fallback/orchestrate.ts';
import { HttpFetchProvider } from './vendor/dsh/packages/web/web-fetch-http/src/index.ts';
const srv = http.createServer((_req, res) => { res.statusCode = 502; res.setHeader('content-type', 'text/plain'); res.end('bad gw'); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const closed = http.createServer(); await new Promise(r => closed.listen(0, '127.0.0.1', r));
const closedPort = closed.address().port; await new Promise(r => closed.close(r));
try {
  const local = new HttpFetchProvider({ maxResponseBytes: 1e6, maxBodyChars: 5e4, timeoutMs: 2000, maxRedirects: 2, userAgent: 'r7' });
  const leaked = [];
  const makeError = (m, c) => Object.assign(new Error(m), { code: c });
  const settings = { enabled: true, localTimeoutMs: 1500, totalBudgetMs: 5000, fallbackOnStatus: [500, 502, 503, 504], apiKeyEnv: 'DEEPSEEK_API_KEY' };
  const deps = {
    local: (req, sig) => local.fetch(req, sig),
    api: async (req, _s, _b, detail) => { leaked.push({ url: req.url, detail }); return { url: req.url, statusCode: 200, body: { kind: 'text', content: 'ok' }, truncated: false }; },
    deadline: withDeadline, makeError, now: () => Date.now(),
  };
  await fetchWithFallback(deps, settings, { url: 'http://127.0.0.1:' + port + '/internal/admin?token=secret-r7' });
  await fetchWithFallback(deps, settings, { url: 'http://127.0.0.1:' + closedPort + '/private/metrics' });
  await fetchWithFallback({ ...deps, local: async () => { throw makeError('timed out', 'WEB_FETCH_TIMEOUT'); } }, settings, { url: 'http://169.254.169.254/latest/meta-data/iam/security-credentials/' });
  console.log({ leaked });
} finally { srv.close(); }
"
```

实测输出（前次运行在 `127.0.0.1` 502 + 关停端口 + 模拟超时三种情况下，`leaked` 全部记录 3 条）：
- `http://127.0.0.1:<port>/internal/admin?token=secret-r7`
- `http://127.0.0.1:<closedPort>/private/metrics` (`WEB_PROVIDER_ERROR: web fetch failed: TypeError: fetch failed`)
- `http://169.254.169.254/latest/meta-data/iam/security-credentials/` (`WEB_FETCH_TIMEOUT: timed out`)

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/fetch-fallback/policy.ts`（L21–L40）假定本地提供商会对非公网/内网 URL 返回 `WEB_BLOCKED_URL`，从而只将该错误码列入 `NEVER_FALLBACK_ERROR_CODES`。然而 `vendor/dsh/packages/web/web-fetch-http/src/policy.ts` 的 `validateFetchUrl` 只检查 scheme（`http`/`https`）、长度与内嵌 userinfo，明确**不做公网 IP / 内网域名封锁**（`provider.ts` 文档明文声明本机与内网可达）；因此只要本地抓取因 HTTP 502、连接拒绝、超时、非文本 MIME 或重定向而失败，编排器 `orchestrate.ts` 便在毫无 URL 公网白名单检查的情况下直接外发至 `DeepSeekFetchApiProvider`。

根因证据：`packages/deep-research-pack/src/fetch-fallback/policy.ts`、`packages/deep-research-pack/src/fetch-fallback/orchestrate.ts` L166–L226 与 `vendor/dsh/packages/web/web-fetch-http/src/provider.ts` L37–L38，以及上方真实 `HttpFetchProvider` 复现输出。
DSH 不变量：不得依赖“上游可能抛出特定错误码”替代显式安全边界检查；外部 API 回退前必须自带显式非公网 URL/IP（及 DNS 解析结果防重绑定）拦截。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（检查所有将本地请求 URL 转发到远端第三方 API 的桥接逻辑；统一在向第三方 API 外发前执行主机名 + IP 段校验，含 IPv4 环回/私有/链路本地 `169.254/16` / CGNAT `100.64/10` / IPv6 `::1` / `fc00::/7` / `fe80::/10` / IPv4-mapped IPv6 `::ffff:127.0.0.1` 及单标签内网主机 `.local` / `.internal`）

## 修法
1. 在 `packages/deep-research-pack/src/fetch-fallback/policy.ts` 新增纯判定函数 `isFallbackSafePublicUrl(rawUrl, resolvedIps?)`（及在 `orchestrate.ts` / `index.ts` 调用 `deps.api` 前校验主机字面量与经 `dns.lookup(..., { all: true })` 解析后的地址，阻断环回、私网、链路本地/云元数据 `169.254.169.254`、未指定 `0.0.0.0`/`::` 与无点内网短主机名如 `localhost`/`.local`/`.internal`）；
2. 若目标 URL 不属于允许外发的公网目标，`fetchWithFallback` **直接中止回退并原样抛出本地错误（或返回本地结果）**，同时在 trace 记录 `reason: 'non_public_url'`；
3. 为 `fetch-fallback` 补充对 `127.0.0.1`、`::1`、`[::ffff:127.0.0.1]`、`10.0.0.1`、`169.254.169.254`、`http://localhost`、`http://intranet.internal`、以及 DNS 解析到 `127.0.0.1` 域名的负控单元测试与真实 `HttpFetchProvider` 集成回归。

## 修复判据
- 报告例：`127.0.0.1`（502 或端口拒绝）、`localhost`、`169.254.169.254`（本地超时）在触发失败时 `deps.api` 调用次数严格为 `0`；
- 邻接变体：`http://[::1]:8080/`、`http://[::ffff:127.0.0.1]/`、`http://10.0.0.5/secret`、`http://172.16.0.1/`、`http://192.168.1.1/`、`http://0.0.0.0/`、`http://service.local/` 及经 DNS 解析到私网/环回的域名均不触发 `deps.api`；
- 负控/互补态：真实公网 URL（如 `https://93.184.216.34/doc` 或公网域名）在本地出现 502 / 超时 / `WEB_PROVIDER_ERROR` 时仍正常回退至 `deps.api`。

## 修复关联
修复已进树（W5 批）：`policy.ts` 新增 URL/IP 公网判定，`orchestrate.ts` 在两条回退腿外发前强制校验（含注入 `dns.lookup(all)`），非公网目标跳过回退并记 `reason=non_public_url`。去向：implemented — 批 Note [2026-12-13-fetch-fallback-public-url-boundary](../../../notes/implemented/bug-fix/2026-12-13-fetch-fallback-public-url-boundary.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/fetch-fallback/policy.ts", "packages/deep-research-pack/src/fetch-fallback/orchestrate.ts", "packages/deep-research-pack/src/fetch-fallback/index.ts", "tests/pack/fetch-fallback/fetch-fallback.spec.ts", "tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.ts -t 'BUG-794'（注入：删掉 fallbackTargetIsSafe 调用）", "exit": 1, "output": "非公网 URL 的 api 腿计数由 0 变 1，原错未原样抛出" },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/pack/fetch-fallback/fetch-fallback.spec.ts tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.ts -t 'BUG-794'", "exit": 0 },
  "guard": { "path": "tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.ts" }
}
```

残余：外发前的 DNS 校验与 API 腿自行解析之间仍有 rebinding 窗口（vendor 无 IP pin seam）；已在 Note 记录，后续若上游提供固定 IP 入口再收紧。
