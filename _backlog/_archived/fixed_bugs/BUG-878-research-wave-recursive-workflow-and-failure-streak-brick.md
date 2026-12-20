---
status: 已修
severity: P1
opened: 2026-12-20
source: contract
---

# BUG-878：`research-wave` 子代理无深度上限递归 `workflow` + `failureStreak` 8 次失败永久锁死子代理

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；workflow delegationDepth>=2 拒递归；熔断后 send_message/structured_output 仍可回报；去向：none — 机械修复；审查：通过 — agent 自审，guards-effect 33 passed）

## 抓法
读 `workers/research-wave.patch.yml`、vendor `workflow-ptc/src/host.ts` 的 `startChild`（未传 agentPreset / maxDepth）、`subagent/src/child-agent.ts` 的 `composeFrom`、`guards/index.ts` 的 `failureStreak`；静态追踪。

## 症状
- `PtcWorkflowRun.startChild` 未传 `agentPreset` 与 `maxDepth` → 子代理继承 `research-wave` 与 `tool-workflow`（各自新 `maxTotalAgents:8`）→ 递归 `workflow`。
- 8 个并发 `web_fetch` 失败后 `TOOL_FAILURE_CIRCUIT_OPEN` 同时拦截 `send_message` / `structured_output`；仅当 `source.kind==='user'` 时 reset（不认 Lead 的 agent-message）→ 子代理永久砖化，无法回报失败。

## 分诊与授权
- 严重级：P1 — 递归 workflow 可无限放大；子代理失败后永久锁死无法回报。
- 表面 / 边界：pack preset + guards / ② 行为
- DSH 不变量：fail-loud — 熔断不得拦回话；深度边界必须物理
- 触及面：pack 公共行为 — workflow 子代理与 failureStreak
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：未复现 — 读法协议：读 `host.ts` 的 `startChild` 调用未传 `agentPreset` / `maxDepth`、`child-agent.ts` 的 `composeFrom` 继承、`guards/index.ts` 的 failureStreak 只在 `source.kind === 'user'` reset 即可判定；实跑需真 workflow 子代理链。

## 根因（假设 → 已证）
workflow child 未显式禁 workflow / 限 maxDepth；failureStreak reset 只看用户消息。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「子代理继承父组合未去除 workflow；熔断拦回话」。

## 修法
workflow child 显式禁 workflow / 限制 maxDepth；failureStreak 只在用户消息或明确恢复时重置，或熔断不拦 `send_message` / `structured_output`。

## 修复判据
嵌套 workflow 被拒 / 不继承 tool-workflow；8 次失败后子代理仍能回报。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/pack/guards/guards-effect.spec.ts` 33 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/guards/policy.ts", "packages/deep-research-pack/src/guards/index.ts", "tests/pack/guards/guards-effect.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-878", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-878", "exit": 0 },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
