---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-829：fetch-fallback endpoint 构造跳过 vendor baseURL 守卫链——坏 base 晚失败且错码，嵌凭据端点被原样回显进模型可见诊断

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；`resolveFetchEndpoint` 复刻 vendor `baseURL` URL parse / origin / userinfo 守卫链，坏 `baseURL` 早拒绝且零凭据外泄；去向：none — 机械对齐 vendor 候选守卫；审查：agent — 单测矩阵 + 真 Socket smoke #5 全绿）

## 症状

`baseURL` 配置为非法形态时（空串 / 嵌 userinfo 等），pack 与 vendor 行为分叉：

- **空串**：endpoint 拼成 `"/fetch"`，provider `available()` 恒 true，失败推迟到首次回退尝试才以
  `WEB_PROVIDER_ERROR "Failed to parse URL from /fetch"` 浮出（transport 错误码 + 端点恢复指引，而非配置错误）；
- **嵌 userinfo**（`http://user:pass@host/`）：fetch 层抛 "Request cannot be constructed from a URL that includes
  credentials"，`searchEndpointError` 把**含 `user:pass@` 的完整端点整串**写进模型可见错误
  （"The web request used endpoint …"）→ 凭据进入会话记录、研究 bundle 等可共享产物。

vendor 对同一输入的正本行为是：`deepseek-auth.candidates()` 返回**无 source** → provider unavailable（早失败），
凭据从不进入任何诊断文本。

## 分诊与授权

- 严重级：P1 — 凭据回显进模型可见文本/可归档产物（vendor 全局原则 "message never contains a credential"，
  `DeepSeekAuthError` JSDoc 明文）+ misconfiguration 不在最早可解析点失败（DSH 纪律）+ 错误分类漂移；触发需用户
  先把 baseURL 配坏（自配自见），不 P0。
- 表面 / 边界：pack src/fetch-fallback（index.ts）/ vendor seam（web-deepseek-api + deepseek-auth）/ ② 行为
  （真 `DeepSeekFetchApiProvider`+transport 假腿 × baseURL 变体矩阵）。
- DSH 不变量：misconfiguration fails loud at load when self-contained, otherwise at the earliest resolvable
  point（baseURL 解析在 `apply()` 即可判定，vendor 在候选绑定面解决，pack 推迟到 dispatch）。
- 触及面：pack 公共行为 — 修复不自授权（P1 修理型可自授权，但与本批 cluster 共享决定，随批走）。
- 授权：自授权（P1/P2 修理型修复）——cluster 内与 BUG-828 同批评审。
- 批：cluster「0.3.0 auth 候选自建面未复用 vendor 正本助手/守卫」— 同批卡：[BUG-828](BUG-828-fetch-fallback-credential-env-fallback-violates-service-authority.md)

## 复现

复现状态：稳定 — 命令（keyless 零外网；本地 127.0.0.1 假腿）。
边界：② 行为 — 真 vendor `DeepSeekFetchApiProvider` + transport，endpoint 按 pack `index.ts:71` 表达式逐字构造。

```bash
node --import tsx/esm runtime/explore/2026-12-16-030-sweep/fetch-auth2/probe-fetch-auth2.ts
```

证据：`runtime/explore/2026-12-16-030-sweep/fetch-auth2/probe-output.log`（§H1）：

- V6 空串 → `endpoint="/fetch"` → throw `WEB_PROVIDER_ERROR: … Failed to parse URL from /fetch`（晚失败；vendor
  应无 source → unavailable）。
- V7 嵌 userinfo → throw 文本含 `http://user:pass@127.0.0.1:<port>/fetch` 整串回显（vendor：username!=="" →
  返回 `[]` 无 source，凭据不进任何文本）。
- 负控全 PASS：V1 尾单斜杠 / V2 尾多斜杠 / V3 带路径前缀 → 恰好一击 `/fetch`·`/v1/tools/fetch`，Bearer 正常
  ——**无 `/fetch/fetch` 双拼回归**。V4（base 自含 `/fetch` → `/fetch/fetch`）与 V5（查询串 base → `/fetch`
  拼进 query、路径丢成 `/`）为 vendor 同形接受集（origin 相等即过），属文档语义「base 含路径前缀」，不在本卡。

## 根因（假设 → 已证）

假设：pack 在 `apply()` 自拼 endpoint，未复刻 vendor 的候选绑定守卫链 → 已证。
机制链：
1. `packages/deep-research-pack/src/fetch-fallback/index.ts:71`：`const endpoint = \`${config.baseURL.replace(/\/+$/, '')}/fetch\``
   ——无 URL parse、无 userinfo/origin 校验；`provider.available = () => true`（`:106`）恒可用。
2. vendor 正本 `vendor/dsh/packages/account/deepseek-auth/src/index.ts:188-198`（candidate()）：`new URL(connection.baseURL)`
   抛 → unresolved；absolute destination 且 `destination.username !== '' || destination.password !== ''` → 返回
   `[]`（无 source）。`web-deepseek-api/src/index.ts:217` 注释明文："A base URL that does not parse, or that
   embeds credentials, leaves no source, so the provider is unavailable."
3. `web-deepseek-api/src/transport.ts:269-271` `searchEndpointError` 把 `JSON.stringify(endpoint)` 写进模型可见
   错误——vendor 靠上游守卫保证进不了这段文本的 endpoint 永远不含凭据；pack 自建候选绕过了该保证。

根因证据：probe §H1 V6/V7（RED）对照 vendor candidate() 守卫面 —— 证明「同输入下 vendor 早失败不回显、pack 晚
失败且回显」。
DSH 不变量：earliest-resolvable-point 违反 + 「message never contains a credential」原则被穿透。
迁移 oracle 对照：09-source-diff-audit.md §六（DeepSeek 认证行）——候选形状重写时守卫链未随迁。

## 牵出的失败类

- 同机制第 1 次（0.3.0 迁移批）｜处置：类修 — 与 [BUG-828](BUG-828-fetch-fallback-credential-env-fallback-violates-service-authority.md)
  同族：**自建候选面绕过 vendor 正本助手/守卫**。类级守卫候选：parity 矩阵「vendor `candidates()` 对 baseURL
  变体的接受/拒绝集 == pack endpoint 构造的接受/拒绝集」（V1–V7 固化进 `tests/pack/fetch-fallback/` 或
  `tests/vendor/`）。

## 修法

pack 源（`src/fetch-fallback/index.ts` `apply()`）：构造候选前复刻 vendor 守卫——`new URL(config.baseURL)` 解析
失败或含 username/password → 不构造 api-key 候选（auth.sources 空 → 该腿按 unavailable 走既有 fallback_unavailable
显式降级，或在 `apply()` 直接 fail-loud 指向 `research-fetch-fallback.baseURL`）。守卫范围恰为 vendor 集合（parse +
无 userinfo），不额外拒绝查询串/双拼形态（vendor 同形接受，避免过度收窄）。

## 修复判据

1. V6/V7 场景红→绿：坏 base 在装配/候选构造面即被拒（fail-loud 或显式 unavailable），**任何错误文本不再含
   endpoint 中的 userinfo**；
2. V1–V3 负控不回归：正常 base（尾斜杠变体、路径前缀）仍恰好一击 `/fetch`，Bearer 正常；
3. V4/V5（vendor 同形接受集）行为保持不变——本卡不收窄 vendor 接受集；
4. 邻接变体：守卫进 `tests/` 永久矩阵（空串、仅 scheme 缺 host、嵌 userinfo 三例 + 三负控），只测报告里一个
   字符串 = 回归。

## 修复关联

已修进树（`src/fetch-fallback/credentials.ts` `resolveFetchEndpoint` + `index.ts`），vendor seam 不动；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/credentials.ts",
    "packages/deep-research-pack/src/fetch-fallback/index.ts",
    "tests/pack/fetch-fallback/fetch-fallback-credentials.spec.ts",
    "checks/smoke/fetch-fallback.e2e.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback-credentials.spec.ts",
    "exit": 1,
    "output": "AssertionError: resolveFetchEndpoint 未阻断空串、缺 host 或嵌 userinfo baseURL，导致错误诊断带出凭据"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback-credentials.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/fetch-fallback/fetch-fallback-credentials.spec.ts"
  }
}
```

同链真 Socket smoke：`node --import tsx/esm checks/smoke/fetch-fallback.e2e.ts` #5 对空串与嵌 userinfo `baseURL` 走 `fallback unavailable` 且零 `secret-user`/`secret-pass` 回显，exit 0。
