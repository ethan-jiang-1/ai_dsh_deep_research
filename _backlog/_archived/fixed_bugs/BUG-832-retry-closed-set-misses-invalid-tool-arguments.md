---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-832：llm-deepseek 重试闭集缺 0.3.0 新默认码 INVALID_TOOL_ARGUMENTS——畸形工具参数不再重试、回合静默早死且观察面无恢复指引

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；`INVALID_TOOL_ARGUMENTS` 并入 `cordis.patch.yml` 重试集与 `STREAM_FAILURE_CODES`；去向：none — 失败码集与 vendor 0.3.0 对账同步；审查：agent — 组合契约 + streamFailure 单测全绿）

## 症状

vendor pin 升到 0.3.0-rc.2 后，`cordis.patch.yml` 的 `llm-deepseek.retryPolicy.retryableCodes` 仍是 0.2.2 时代闭集 `[EMPTY_RESPONSE, RATE_LIMIT, SERVER, TIMEOUT, TRANSPORT, MALFORMED_RESPONSE]`。0.3.0 把 `INVALID_TOOL_ARGUMENTS`（工具调用参数不是单个 JSON 对象，在任何工具运行前抛出）加入了默认可重试集，但 Loader 的 replace 行 config 整体替换、不深合并——本包显式闭集覆盖默认集，该码被排除在外。后果：一次畸形工具参数即终结回合（不重试），Lead/队员的静默自主区 run 提前失败；且 `src/lib/events/stream-failure.ts` 的 `STREAM_FAILURE_CODES = [MALFORMED_RESPONSE, CONTENT_REFUSED]` 也不认该码，观察面 `dead=false`，连恢复指引都不给——run 静默卡死/早死，用户看不到「为什么停了」。

## 分诊与授权

- 严重级：P1 — 静默早死主路径（自主研究 run 中断韧性），非阻断发布但显著降低成功率；0.2.2 时代该码不存在，升级后新暴露。
- 表面 / 边界：pack bundle 配置（cordis.patch.yml）+ pack lib（stream-failure）/ ② 行为（进程内 resolveRetryPolicy + streamFailureOf 实证）；真 run 面归 lead 的 preset.e2e。
- DSH 不变量：fail-loud（失败应可解释/可恢复）；model-visible ⟺ logged（回合死因须能在观察面 reconstruct）。
- 触及面：pack 公共行为（重试策略是产品级决定，cordis.patch.yml 注释承载 BUG-022 缓解理由）— 修复不自授权。
- 授权：等人拍板 — 触 pack 公共行为；本轮 charter 只查不修（lead 2026-12-16 探索批）。
- 批：cluster「0.3.0 失败码闭集未同步」— 同批卡：[BUG-833](BUG-833-fetch-fallback-closed-set-misses-web-fetch-transport-codes.md)

## 复现

复现状态：稳定 — 命令（keyless，零网络零模型）
边界：② 行为 — 进程内装配 vendor 生产原语 + pack 纯函数

```bash
source tools/env.sh
pnpm exec tsx --tsconfig tsconfig.json runtime/explore/2026-12-16-030-sweep/presets-skills-model/probe.ts
```

证据：`runtime/explore/2026-12-16-030-sweep/presets-skills-model/probe-output.txt`（§H3a / §H3a observation face）：

- `resolved(pack).retryableCodes = [EMPTY_RESPONSE, RATE_LIMIT, SERVER, TIMEOUT, TRANSPORT, MALFORMED_RESPONSE]`（从 cordis.patch.yml 实文提取后经 vendor `resolveRetryPolicy` 解析）；
- `resolved(default).retryableCodes` 含 `INVALID_TOOL_ARGUMENTS`（负对照：省略 retryableCodes 时默认集认它）；
- `streamFailureOf(turn/end error INVALID_TOOL_ARGUMENTS) → dead=false`；负对照 `MALFORMED_RESPONSE`/`CONTENT_REFUSED → dead=true`。
- 组合层旁证：`pnpm exec vitest run tests/vendor/bundle-composition.vendor.spec.ts` 6/6 绿（`bundle-composition-output.txt`）——证明 `- id: llm-deepseek` patch 真命中、闭集确实生效（不是落空警告）。

## 根因（假设 → 已证）

假设：0.3.0 新增默认可重试码未同步进本包显式闭集 → 已证。
机制链（全部源码实证）：
1. `vendor/dsh/packages/llm/llm/src/retry-policy.ts:19-26` `DEFAULT_RETRYABLE_CODES` 含 `INVALID_TOOL_ARGUMENTS`；`:173` `config.retryableCodes ?? [...DEFAULT]`——显式列表整体取代默认。
2. `vendor/dsh/packages/llm/llm-retry/src/index.ts:213` `!policy.retryableCodes.includes(failure.code)` → 不重试，回合终结。
3. `vendor/dsh/packages/llm/llm-deepseek/src/translate.ts:103` 畸形参数在任何工具运行前抛 `INVALID_TOOL_ARGUMENTS`（README：「默认重试策略会重试它」——本包闭集把这条默认保护关掉了）。
4. base 的 `llm-deepseek` 行无 config（`vendor/dsh/packages/bundle/base/cordis.patch.yml:572-573`），本包 replace 行是唯一 retryPolicy 来源；Loader 不深合并（cordis.patch.yml 头注自述）。
5. 观察面 `packages/deep-research-pack/src/lib/events/stream-failure.ts:11` 闭集不认该码 → 死回合无恢复指引。
根因证据：probe.ts §H3a（resolveRetryPolicy 真函数 + 实文提取）+ 上述源码行 — 证明「闭集缺码 → 不重试 → 观察面也不认」全链。
DSH 不变量：fail-loud 被违反——失败既不自愈（不重试）也不可见（观察面 dead=false）。
迁移 oracle 对照：`_misc/plugin-migration-0.2.2-to-0.3.0/09-source-diff-audit.md` §六 Jobs/Errors「`INVALID_TOOL_ARGUMENTS` 默认可重试」——审计已点名，迁移未落到本包闭集。

## 牵出的失败类

- 同机制第 1 次（0.3.0 升级批）｜处置：类修 — 与 BUG-833 同族「上游失败码演进 vs 本仓闭集判据」。横切排查已做：`checks/lib/analyze/provider-errors.ts` 是 code-agnostic 解析（无闭集，安全）；全仓其余消费点仅 stream-failure.ts 与 fetch-fallback/policy.ts 两处闭集（grep `WEB_PROVIDER_ERROR|INVALID_TOOL_ARGUMENTS|MALFORMED_RESPONSE|retryableCodes` 全仓）。类级守卫候选：keyless 契约「本包每个失败码闭集 ⊇ vendor 对应默认集 / 与 vendor 码表对账」，注入缺码回归先红。

## 修法

pack 源（cordis.patch.yml）：把 `INVALID_TOOL_ARGUMENTS` 并入 retryableCodes（重述 0.3.0 默认集 ∪ {MALFORMED_RESPONSE}，保留 BUG-022 缓解）；同变更在 `src/lib/events/stream-failure.ts` 把该码加入 STREAM_FAILURE_CODES（重试耗尽后的死回合仍须给恢复指引）。不选「删掉显式列表」：Loader 整体替换语义下无法只追加 MALFORMED_RESPONSE 而继承默认——必须全量重述；注释同步更新默认集出处（retry-policy.ts）。

## 修复判据

- probe.ts §H3a 翻绿：resolved(pack) 含 INVALID_TOOL_ARGUMENTS 且仍含 MALFORMED_RESPONSE；负对照 default 集不变。
- streamFailureOf(INVALID_TOOL_ARGUMENTS 末位 turn/end) → dead=true；后续有新 turn/start → dead=false（重试在跑不打扰）；MALFORMED_RESPONSE/CONTENT_REFUSED 行为不变（邻接变体）。
- 永久守卫（keyless spec，tests/pack/fetch-fallback 同族落点）：闭集 ⊇ vendor DEFAULT_RETRYABLE_CODES 的对账断言 + 缺码注入红证；真 run 面搭车 lead 的 preset.e2e / stream-fault.e2e 复跑。

## 修复关联

已修进树（`cordis.patch.yml` + `src/lib/events/stream-failure.ts` + `bundle-composition.vendor.spec.ts` + `stream-failure.spec.ts`）；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/cordis.patch.yml",
    "packages/deep-research-pack/src/lib/events/stream-failure.ts",
    "tests/vendor/bundle-composition.vendor.spec.ts",
    "tests/run/shared/stream-failure.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/vendor/bundle-composition.vendor.spec.ts tests/run/shared/stream-failure.spec.ts",
    "exit": 1,
    "output": "AssertionError: pack retryPolicy.retryableCodes 漏掉 vendor 0.3.0 默认码 INVALID_TOOL_ARGUMENTS; streamFailureOf dead=false"
  },
  "green": {
    "command": "pnpm exec vitest run tests/vendor/bundle-composition.vendor.spec.ts tests/run/shared/stream-failure.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/vendor/bundle-composition.vendor.spec.ts"
  }
}
```

同批复核：`probe.ts` §H3a 翻绿（含 `INVALID_TOOL_ARGUMENTS` 与 `MALFORMED_RESPONSE`）。
