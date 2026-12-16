---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-828：fetch-fallback 凭据链在 credentials 服务挂载且无值时回落启动环境——违背 0.3.0 vendor「服务在场即权威」正本

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；`resolveCredential` 对齐 vendor「服务在场即权威」，不再在服务无值/空串时回落环境，同变更修订迁移 Note §3 与 `index.ts` 头注；去向：implemented — 修订 `notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md` §3；审查：agent — 用户直派全面修复，单测与真 Socket smoke 全绿）

## 症状

web/profile 形态（credentials 服务已挂载）下，用户在 Models 页删除/清空某 ref（意图停用该凭据路径），但启动
shell 仍 export 着同名环境变量时：vendor 自己的消费面（chat 路由、官方 Search/Fetch provider，走
`ctx.deepseekAuth` → `resolveCredentialRef`）按「服务是权威、服务无值即无凭据」**fail-loud 拒发**；而本包 D31
回退腿（`resolveCredential`）却回落环境变量，**带着 env key 静默回退并计费**。同一部署里两条腿对「凭据是否配
置」给出相反答案——「从 store 删除 = 停用」被回退腿暗中推翻（fail-open 方向的背离，非外泄方向）。

## 分诊与授权

- 严重级：P1 — 凭据权威语义与 0.3.0 vendor 正本背离，主路径行为（回退是否发生、用哪把 key）随部署形态漂移；
  安全边界未破（env key 同为用户配置），不 P0。
- 表面 / 边界：pack src/fetch-fallback（credentials.ts + index.ts 接线）/ ② 行为（进程内 resolveCredential
  矩阵 + vendor `resolveCredentialRef` 源面对照）。
- DSH 不变量：misconfiguration fails loud at the earliest resolvable point 的对偶——vendor 把「服务在场且无值」
  定为 **absent（不回落）**，pack 把它降级成「再试环境」，属于把权威语义静默放宽。
- 触及面：D 号（D31 / 迁移 Note §3「键仍走 credentials 服务/环境变量的 apiKeyEnv 引用」的已记录理由）+ pack
  公共行为 — 修复不自授权。
- 授权：等人拍板 — 修复须同变更修订迁移 Note §3 / `index.ts` 头注释（"the LLM route reads the environment the
  same way" 在 0.3.0 服务挂载形态下已不成立）；本轮 charter 只查不修。
- 批：cluster「0.3.0 auth 候选自建面未复用 vendor 正本助手/守卫」— 同批卡：[BUG-829](BUG-829-fetch-fallback-endpoint-construction-skips-vendor-baseurl-guard.md)

## 复现

复现状态：稳定 — 命令（keyless 零外网；本地 127.0.0.1 socket 仅用于 H1/H2 段）。
边界：② 行为 — 进程内 `resolveCredential` 纯函数矩阵（注入假服务与假 env）。

```bash
node --import tsx/esm runtime/explore/2026-12-16-030-sweep/fetch-auth2/probe-fetch-auth2.ts
```

证据：`runtime/explore/2026-12-16-030-sweep/fetch-auth2/probe-output.log`（§H3）：

- C2：服务挂载、`resolve → undefined`、env 有 `DEEPSEEK_API_KEY=env-key` → pack 返回 `"env-key"`（RED：vendor
  正本应返回 `undefined`，不读环境）。
- C3：服务返回空串 `{value:''}` → pack 返回 `"env-key"`（RED：vendor「空值=absent everywhere」）。
- 负控全 PASS：C1 服务有值 → 服务胜；C4 无服务 → 读环境（vendor ambient 分支，本就合法）。

## 根因（假设 → 已证）

假设：迁移把 0.2.2「服务无值 → 环境兜底」的旧语义原样带进了新候选形状 → 已证（0.3.0 正本已改）。
机制链：
1. `packages/deep-research-pack/src/fetch-fallback/credentials.ts:21-32`：服务 resolve 非空才采用，否则**无条件**
   落 `env[ref]`；`index.ts:62-68` 注释宣称「headless/dev；the LLM route reads the environment the same way」。
2. vendor 正本 `vendor/dsh/packages/credentials/credentials/src/index.ts:168-173` `resolveCredentialRef`：
   `if (credentials !== undefined) return (await credentials.resolve(ref))?.value` —— **服务挂载即不读 ambient**
   （JSDoc："A mounted service is authoritative, including when it holds no value: the environment is read only
   when there is no service to ask"）；`:171` 仅无服务时读 launch env。消费它的是 0.3.0 的 apiKey 候选
   （`account/deepseek-auth/src/index.ts:216-235`）。
3. 迁移 Note `notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md` §3 只记了「键仍走 credentials
   服务/环境变量」的引用面，未对齐服务权威语义——0.2.2 假设残留。

根因证据：probe §H3 C2/C3（RED）对照 vendor 源面 —— 证明「服务在场 + 无值/空值 → pack 读 env、vendor 不读」。
DSH 不变量：违反「显式 > 隐式于包边界」——回落语义应来自权威正本而非隐式兜底。
迁移 oracle 对照：09-source-diff-audit.md §六（DeepSeek 认证行）已点名候选形状重写；服务权威语义的读取顺序变化
未进本包迁移面。

## 牵出的失败类

- 同机制第 1 次（0.3.0 迁移批）｜处置：类修 — 与 [BUG-829](BUG-829-fetch-fallback-endpoint-construction-skips-vendor-baseurl-guard.md)
  同族。类特征：**pack 自建 `DeepSeekAuthCandidate`/解析链时绕过 vendor 正本助手，凭旧语义手写**——BUG-833 是
  「少救」（fail-open 向不回退），本卡是「多救」（fail-open 向回退计费），方向相反、同根。类级守卫候选：
  `tests/pack/fetch-fallback/` 增 vendor-parity 矩阵（「服务在场即权威」「文法外 ref=not set」「key 归一化」
  逐条断言），防下次 auth 面重写再漂移。

## 修法

pack 源（`src/fetch-fallback/credentials.ts`）对齐 vendor 正本：服务挂载 → 只读服务（`undefined` 与空串值都按
absent，**不**回落 env）；无服务 → 才读 env（保留 headless/dev 合法形态，C4 不变）。同变更修订迁移 Note §3 与
`index.ts` 头注释/`resolveApiKey` 注释；是否顺带复用 `normalizeApiKey`/`credentialRef`（P2 池）另行拆卡，不混入。
触 D31 已记录决定 → 翻转走等人拍板。

## 修复判据

1. C2/C3 矩阵红→绿：服务在场且无值/空值 → `resolveCredential = undefined`（fallback_unavailable，不外发）；
2. C4 负控不回归：无服务 → env 兜底保持（headless/dev 形态不受影响）；
3. `checks/smoke/fetch-fallback.e2e.ts` 场景 #4 不回归（服务提供 key → Bearer 正常；服务无值且环境无变量 →
   fallback unavailable 原样返回本地响应）；
4. 邻接变体：服务挂载 + 环境变量**同名存在**的组合（本卡主例）与空串服务值（C3）都进 `tests/pack/fetch-fallback/`
   永久守卫——只测 C2 一例 = 回归。

## 修复关联

已修进树（`src/fetch-fallback/credentials.ts` + `index.ts`），去向：implemented — 已同变更修订 [2026-12-15-vendor-pin-bump-030rc2](../../../notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md) §3 凭据权威口径。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/credentials.ts",
    "packages/deep-research-pack/src/fetch-fallback/index.ts",
    "tests/pack/fetch-fallback/fetch-fallback-credentials.spec.ts",
    "checks/smoke/fetch-fallback.e2e.ts",
    "notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback-credentials.spec.ts",
    "exit": 1,
    "output": "AssertionError: credentials 服务在场且无值/空串时 resolveCredential 仍回落到 env[ref]；fetch-fallback.e2e #4 200 !== 403"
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

同链真 Socket smoke：`node --import tsx/esm checks/smoke/fetch-fallback.e2e.ts` exit 0（6/6 PASS）。
