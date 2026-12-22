---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1009：tools/post-execute 返回 { kind: "block" } 时 ToolFailureStreakTracker 反被清零而非计失败

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C1（RE-51 / RE-31）：对照 `vendor/dsh/packages/core/tools/src/pipeline.ts:482-488,624` 与 `guards/index.ts:518-521,588` 调用时序。

## 症状

Agent 连续失败 7 次后，第 8 次工具体返回 `{ isError: false }` 但下游 `tools/post-execute` 返回 `{ kind: "block" }`（最终结果变为 `isError: true`）。熔断计数未升至 8，反而被提前清零。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack guards（src/guards/index.ts）× vendor `tools/src/pipeline.ts` / ② 行为
- DSH 不变量：fail-loud — 连败熔断必须反映 `tools/post-execute` 裁定后的最终工具结果
- 触及面：运行态硬边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需真 `pipeline.complete` 组合单测） — 读码对照 `guards/index.ts:518,588` 与 `pipeline.ts:482-488`；判读：只要 `tools/execute` 先调 `recordOutcome` 写入 `recordedExecutions`，`post-execute` 就必然被跳过

```text
// guards/index.ts:588 runs inside tools/execute BEFORE post-execute:
recordOutcome(exec, result)          // sees isError:false -> resets streak to 0, adds exec to recordedExecutions
// guards/index.ts:518 runs in post-execute:
recordOutcome(exec, result)          // skipped (recordedExecutions.has(exec)) AND passes pre-block result!
```

## 根因（假设 → 已证）

已证：`tools/execute` 阶段早于 `tools/post-execute` 完成，提前将 `exec` 写入 `recordedExecutions` 并用未含 block 裁决的 `result` 调用 `recordSuccess`。

## 牵出的失败类

- 同机制第 1 次（middleware 生命周期结算早于最终裁决）｜处置：类修。

## 修法

在 `post-execute` 观测到 `downstream.kind === "block"` 时显式记为一次失败（撤销本轮 `execute` 的误清零）；或者把正常结果结算延后到 `post-execute` 完成（`execute` 仅处理抛错/未走 `post-execute` 路径）。

## 修复判据

- 7 次失败后第 8 次工具体成功但被 `post-execute` block → 连败计数 = 8（熔断开启）。
- 负控：未 block 的成功调用仍清零；守卫拒绝仍不计数。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1009",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1009",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
