---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1010：workflow-depth 守卫漏读 agent.options.subagentDepth——击穿 BUG-878 递归限制

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C1（RE-51 / RE-31）：对照 `vendor/dsh/packages/subagent/subagent/src/depth.ts:29-37` 与 `guards/index.ts:410`；动态复现 `validateWorkflowRecipeGuard`。

## 症状

vendor `delegationDepthOf(agent)` 取 `Math.max(header.delegationDepth ?? 0, options.subagentDepth ?? 0)`（因为 `options.subagentDepth` 可加深深度）。`guards/index.ts:410` 只传入 `header.delegationDepth`，导致 `header.delegationDepth = 1` 且 `options.subagentDepth = 2` 的子代理仍获准调用 `workflow`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack guards（src/guards/index.ts）× vendor `subagent/src/depth.ts` / ② 行为
- DSH 不变量：fail-loud — 深度计算须与 vendor `delegationDepthOf(agent)` 同源
- 触及面：运行态硬边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 验证 `validateWorkflowRecipeGuard({ delegationDepth: 1 }) === null` + vendor 源码对照

```text
// guards/index.ts:410
delegationDepth: exec.agent?.session.header.delegationDepth, // ignores agent.options.subagentDepth!
// vendor depth.ts:29-37 computes Math.max(header.delegationDepth ?? 0, options.subagentDepth ?? 0)
```

## 根因（假设 → 已证）

已证：只读会话头快照 `session.header.delegationDepth`，未并入运行期 `agent.options.subagentDepth`。

## 牵出的失败类

- 同机制第 1 次（vendor 运行期深度字段漂移）｜处置：类修。

## 修法

在 `guards/index.ts` 计算 `Math.max(headerDepth, optionsSubagentDepth)` 再传入 `validateWorkflowRecipeGuard`。

## 修复判据

- `header.delegationDepth = 1`（或 `undefined`）+ `options.subagentDepth = 2` 调 `workflow` 被 `[guard:workflow-depth]` 拒绝。
- 负控：两者均为 `1` 且配方原样仍放行。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1010",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1010",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
