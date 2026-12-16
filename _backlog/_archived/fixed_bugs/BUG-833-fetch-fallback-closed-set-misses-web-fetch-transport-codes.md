---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-833：fetch-fallback 可回退码闭集缺 0.3.0 WEB_FETCH_* 拆分码——本地网络失败静默跳过 DeepSeek Fetch API 回退，D31 降级为 local-only

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；`fallbackForError` 改开集语义，保留 `NEVER_FALLBACK_ERROR_CODES` 穷尽黑名单；去向：none — 判定语义收口；审查：agent — 运输码矩阵 + 真 Socket smoke #6 全绿）

## 症状

0.3.0 把本地 `web_fetch` 的网络失败从单一 `WEB_PROVIDER_ERROR` 拆成 7 枚结构化码（`WEB_FETCH_DNS_FAILED` / `WEB_FETCH_CONNECTION_REFUSED` / `WEB_FETCH_CONNECTION_TIMEOUT` / `WEB_FETCH_CERTIFICATE_INVALID` / `WEB_FETCH_CONNECTION_INTERRUPTED` / `WEB_FETCH_NETWORK_UNREACHABLE` / `WEB_FETCH_NETWORK_ERROR`）。本包 D31 回退判据 `FALLBACK_ERROR_CODES` 仍是旧闭集（含 `WEB_PROVIDER_ERROR`，不含任何新码）。`fallbackForError(新码)=false` 且传输错误无 HTTP status → `orchestrate.ts` `canRescue=false` → `fallback_skipped reason=policy` 直接抛本地错误——**最常见的本地失败（DNS 解析不了、连接被拒/重置、证书问题、网络不可达）全部不再回退**，Scout/Analyst/worker 的取证抓取在 0.2.2 能救回的场景现在直接失败。安全拒绝（WEB_BLOCKED_URL 等）行为不变。

## 分诊与授权

- 严重级：P1 — 研究主路径（证据抓取）静默降级；fail-open 方向是「少救」而非外泄，安全边界未破，但 D31 产品承诺（本地取不到才打 API）实质失效。
- 表面 / 边界：pack src/fetch-fallback（policy.ts + orchestrate.ts）/ ② 行为（进程内 fetchWithFallback 假腿矩阵 + vendor classifyTransportFailure 真函数）。
- DSH 不变量：fail-loud（`fallback_skipped` 只进 logger.warn，模型面只看到本地错误，不知道回退被策略跳过）；registrations are effects（provider 注册仍在，效果没了）。
- 触及面：pack 公共行为 + D 号（D31 回退决策）— 修复不自授权。
- 授权：等人拍板 — 触 D31/pack 公共行为；本轮 charter 只查不修。
- 批：cluster「0.3.0 失败码闭集未同步」— 同批卡：[BUG-832](BUG-832-retry-closed-set-misses-invalid-tool-arguments.md)

## 复现

复现状态：稳定 — 命令（keyless，零网络：DNS 用注入 resolveHost 假腿，分类用 vendor 真函数喂合成系统错误）
边界：② 行为 — 进程内 fetchWithFallback 全链（local 抛错 → 判据 → api 腿计数）

```bash
source tools/env.sh
pnpm exec tsx --tsconfig tsconfig.json runtime/explore/2026-12-16-030-sweep/presets-skills-model/probe.ts
```

证据：`runtime/explore/2026-12-16-030-sweep/presets-skills-model/probe-output.txt`（§H3b）：

- vendor `classifyTransportFailure` 真分类：ENOTFOUND→WEB_FETCH_DNS_FAILED、ECONNREFUSED→…REFUSED、ETIMEDOUT→…CONNECTION_TIMEOUT、ECONNRESET→…INTERRUPTED、CERT_HAS_EXPIRED→…CERTIFICATE_INVALID、ENETUNREACH→…UNREACHABLE、未知码→WEB_FETCH_NETWORK_ERROR；7 枚全部 `fallbackForError=false`。
- `fetchWithFallback` 矩阵：7 枚新码全部 `apiCalls=0` + 抛本地错误 + trace `fallback_skipped reason=policy`（RED）。
- 负对照全 PASS：旧码 `WEB_PROVIDER_ERROR` → apiCalls=1 rescued；`WEB_FETCH_TIMEOUT` → rescued；无码传输错误 → rescued；`WEB_BLOCKED_URL`（安全拒绝）→ apiCalls=0 绝不回退。

## 根因（假设 → 已证）

假设：上游失败码拆分未同步进本包可回退闭集 → 已证。
机制链：
1. `vendor/dsh/packages/web/web-fetch-http/src/transport-failure.ts:30-58` 定义 7 类新码；`provider.ts:259` fetch 传输失败经 `classifyTransportFailure` 抛结构化 WebError（不再是 WEB_PROVIDER_ERROR）。
2. `packages/deep-research-pack/src/fetch-fallback/policy.ts:17-23` `FALLBACK_ERROR_CODES` 闭集只含旧码；`:43-47` `fallbackForError` 对未列码返回 false（undefined 才 true）。
3. `packages/deep-research-pack/src/fetch-fallback/orchestrate.ts:200-204` `canRescue = (code===undefined || !NEVER.has(code)) && (fallbackForError(code) || statusMatches)`——新码无 HTTP status，两条件皆假 → `fallback_skipped reason=policy` 抛本地错误。
根因证据：probe.ts §H3b 全链矩阵（vendor 真分类 + pack 真编排）— 证明「新码 → 判据 false → api 腿零调用」。
DSH 不变量：fail-loud 被违反——跳过只写 warn trace，模型/用户面看不到「本可回退但被策略拒绝」。
迁移 oracle 对照：09-source-diff-audit.md §六「`WEB_PROVIDER_ERROR` 的本地网络失败拆成多枚 `WEB_FETCH_*`」+ §九 `v0.2.2-rc.1/web-fetch-transport-error-codes`（点名「捕获 WEB_PROVIDER_ERROR 的插件/守卫」）——审计已点名，迁移未落到本包闭集。
守卫缺口：`checks/smoke/fetch-fallback.e2e.ts` 只覆盖 WEB_FETCH_TIMEOUT 归一化场景（BUG-488），没有传输失败码矩阵——所以升级后全绿仍漏。

## 牵出的失败类

- 同机制第 1 次（0.3.0 升级批）｜处置：类修 — 与 BUG-832 同族。本卡暴露的类特征：**「可救」用白名单闭集、「绝不」用黑名单闭集，上游新增码默认落进「不救」**——方向性 fail-open（少救）。类级守卫候选：keyless 矩阵「vendor classifyTransportFailure 全部输出码 × fallbackForError」+ 安全拒绝负控；或判据改开集后钉 NEVER 黑名单穷尽。

## 修法

pack 源（src/fetch-fallback/policy.ts）二选一，推荐前者：
1. **开集化**：`fallbackForError(code) = code===undefined || !NEVER_FALLBACK_ERROR_CODES.has(code)`——「绝不回退」黑名单（安全拒绝/取消）保持穷尽且 fail-closed，其余结构化码默认可回退；与既有「undefined → true」语义对齐，上游再拆码不再复发。需同步核对 NEVER 集是否穷尽 vendor 安全码（WEB_BLOCKED_URL/WEB_INVALID_URL/WEB_ABORTED；vendor web-fetch-http policy.ts 的拒绝码）。
2. 保守闭集扩容：把 7 枚 WEB_FETCH_* 运输码加入 FALLBACK_ERROR_CODES（下次上游拆码仍会复发，需配对账守卫）。
不选「在 orchestrate 里特判」：判据唯一家是 policy.ts（纯函数 keyless 可测）。

## 修复判据

- probe.ts §H3b 翻绿：7 枚新码 apiCalls=1 rescued（带 `> 回退：` 来源标记）；负对照不变——WEB_BLOCKED_URL/WEB_INVALID_URL/WEB_ABORTED 绝不回退（apiCalls=0），旧码 WEB_PROVIDER_ERROR/WEB_FETCH_TIMEOUT/无码错误仍 rescued，5xx status 路径不变（邻接变体）。
- 永久守卫（keyless spec，tests/pack/fetch-fallback/）：vendor 分类全码矩阵 + NEVER 黑名单穷尽断言；缺码/破安全拒绝注入先红。真 provider 面搭车 fetch-fallback.e2e 扩一个传输失败场景（lead 排期）。

## 修复关联

已修进树（`src/fetch-fallback/policy.ts` + `fetch-fallback.spec.ts` + `checks/smoke/fetch-fallback.e2e.ts`）；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/policy.ts",
    "tests/pack/fetch-fallback/fetch-fallback.spec.ts",
    "checks/smoke/fetch-fallback.e2e.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback.spec.ts",
    "exit": 1,
    "output": "AssertionError: 0.3.0 WEB_FETCH_* 传输拆分码被旧闭集 FALLBACK_ERROR_CODES 拒绝（fallbackForError=false）"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/fetch-fallback/fetch-fallback.spec.ts"
  }
}
```

同链实证：`probe.ts` §H3b 7/7 rescued + 安全拒绝负控 PASS，`node --import tsx/esm checks/smoke/fetch-fallback.e2e.ts` #6 PASS（exit 0）。
