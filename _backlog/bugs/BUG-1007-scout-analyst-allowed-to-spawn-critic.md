---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1007：scout 与 analyst 的 allowedAgentPresets 均含 critic——子代理可绕过 Lead 派发权伪造 review.md/readiness.json

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C8（RE-51 / RE-31）：逐份核对 `presets/*.patch.yml` 的 `tool-subagent.allowedAgentPresets` 与 `maxDepth` 及 `guards/policy.ts` `artifactOwnerRestriction`。

## 症状

`scout.patch.yml:71-75` 与 `analyst.patch.yml:65-69` 均配置 `maxDepth: 2` 且 `allowedAgentPresets` 包含 `critic`。Lead（depth 0）派发 Scout/Analyst（depth 1）后，后者可自行 `subagent(agent_preset="critic")`（depth 2），新子 Critic 满足 `preset === "critic"`，从而可写 `review.md` 与 `review/readiness.json`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：preset（presets/scout.patch.yml · presets/analyst.patch.yml） / ③ 注册
- DSH 不变量：plugins not loop changes — 独立审查者 Critic 只应由顶层 Lead 派发，不得由被审的 Scout/Analyst 自聘
- 触及面：pack 公共行为 / 角色权责边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定（配置事实） — 检查 `scout.patch.yml:71-75`、`analyst.patch.yml:65-69`、`guards/policy.ts:392-409`

```text
// scout.patch.yml:71-75 & analyst.patch.yml:65-69
allowedAgentPresets:
  - scout
  - analyst
  - critic   // <-- allows Scout/Analyst to spawn their own Critic!
  - research-worker
```

## 根因（假设 → 已证）

已证：角色 preset 配置未收窄 `allowedAgentPresets`，同时 `guards/policy.ts` 的 `artifactOwnerRestriction` 对 `critic` 只看 `preset === "critic"`，未约束其父会话必须是顶层 `lead`（也未阻断 `delegationDepth >= 2` 的子 Critic）。

## 牵出的失败类

- 同机制第 1 次（RES-REM 越权委托）｜处置：类修。

## 修法

从 `scout.patch.yml` 与 `analyst.patch.yml` 的 `allowedAgentPresets` 移除 `critic`（与交叉派发审计核对最小集），并在 `guards` 对非 Lead 直属子 Critic 写审查工件做纵深防御（如需要）。

## 修复判据

- `scout` / `analyst` preset 配置不再包含 `critic`；`presets-wiring` 单测断言只有 `lead` 可派发 `critic`。
- 负控：`lead` 仍可正常派发 `critic` 且其可写 `review.md` / `review/readiness.json`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/presets/scout.patch.yml",
    "packages/deep-research-pack/presets/analyst.patch.yml",
    "tests/pack/contract/presets-wiring.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/contract/presets-wiring.spec.ts -t BUG-1007",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/contract/presets-wiring.spec.ts -t BUG-1007",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/presets-wiring.spec.ts"
  }
}
```
