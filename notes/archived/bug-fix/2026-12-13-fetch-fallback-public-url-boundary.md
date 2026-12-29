# Agent Note: 抓取回退外发前的公网地址边界（BUG-794）

Status: implemented
Archived: 2026-12-30

## Problem

`fetch-fallback` 的本地腿失败后会调用第三方 DeepSeek Fetch API。旧策略只把
`WEB_BLOCKED_URL` / `WEB_INVALID_URL` 列为绝不回退码，等于假定上游 `HttpFetchProvider`
会替本包拦截内网/本机地址；但 vendor 的 `web-fetch-http` 明确允许访问内网与本机地址，
只校验 scheme/长度/userinfo，不做公网 IP 封锁。

因此只要本地腿因 502、连接拒绝、超时、非文本 MIME 或重定向失败，`127.0.0.1`、
`169.254.169.254`、RFC1918 内网主机以及带 `?token=` 的完整 URL 就会被原样转发给外部 API——
SSRF 元数据泄露与内网拓扑/凭证外发。安全边界不能靠对上游错误码的假设。

## Decision

1. **policy 层新增纯判定**：`fallbackUrlCheck(url)` / `isFallbackSafePublicUrl(url, resolvedIps?)`
   / `isFallbackSafePublicIp(ip)` / `isFallbackSafePublicHost(host)`。
   - 只接受 `http:`/`https:`；主机名拒绝 `localhost`、单标签内网名、`.localhost/.local/.internal/
     .home/.lan/.arpa` 后缀。
   - IPv4/IPv6 用 `node:net` `BlockList` 拒环回、私网、链路本地、CGNAT、未指定、多播、
     保留段、TEST-NET 与 IPv6 ULA/link-local；IPv4-mapped 地址沿 IPv4 规则判。
2. **orchestrate 层外发前强制校验**：本地失败腿与配置状态码腿在调用 `deps.api` 之前都先过
   `fallbackTargetIsSafe`——URL 主机名安全 + （域名时）解析出的**全部** IP 都是公网；任一不满足
   即跳过回退，原样抛本地错误/返回本地结果，并在 trace 记 `reason=non_public_url`。
3. **生产接线注入 DNS**：`index.ts` 的 `resolveHost` = `dns.lookup(host, {all:true})`；DNS 失败或
   空结果视为不可外发（无法证明公网）。测试注入假 resolver，默认不触网。

## Alternatives considered

- **依赖上游 `HttpFetchProvider` 抛 `WEB_BLOCKED_URL`**：正是本 bug；vendor 设计明确允许内网。
  否决。
- **只拦 IP 字面量**：`localhost`、`intranet.internal`、DNS 解析到私网的域名仍会外泄。否决。
- **域名黑名单**：无穷枚举且易绕过；改为「非公网即拒」的允许式判定。否决。
- **在 API 腿 pin 已解析 IP**：`DeepSeekFetchApiProvider` 接收 URL 自行解析，本包没有 pin 缝；
  重新解析会引入同类 TOCTOU。当前修法在每次外发前解析并校验全部结果，残余 rebinding 窗口
  记入卡片，后续若 vendor 提供 IP 固定 seam 再收紧。
- **对公网域名做 allowlist**：研究抓取需要任意公开网页，allowlist 不可维护。否决。

## Consequences

- 非公网目标永不触发第三方 API；trace 的 `fallback_skipped reason=non_public_url` 可直接审计。
- 域名回退增加一次 DNS 解析；DNS 失败按“不可证明公网”拒绝，不静默放行。
- 公网目标（含 502/超时）仍正常回退，来源标记与预算语义不变。
- 安全判定集中在 `policy.ts`，编排只消费；新增外发路径必须复用同一判定。

## Verification

- `node_modules/.bin/vitest run --project spec tests/pack/fetch-fallback/fetch-fallback.spec.ts tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.ts`
  （新增 BUG-794 矩阵；删掉 orchestrate 的 `fallbackTargetIsSafe` 调用后 api 腿计数由 0 变 1，用例转红）。
- 环回/RFC1918/链路本地/CGNAT/IPv6/ULA/mapped/`localhost`/`.local`/`.internal`/单标签主机与
  DNS 解析到私网全部阻断；公网域名/公网 IP 的 502/超时仍回退。
- `node checks/verify/verify.ts` 与 `pnpm test`。

## Related

- BUG-794（`_backlog/_archived/fixed_bugs/BUG-794-fetch-fallback-exfiltrates-non-public-urls-to-api.md`）
