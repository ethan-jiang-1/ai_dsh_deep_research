---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1109：post-execute block 恢复 priorStreakOnSuccess 遇 guard/abort 仍清零、并发下双倍叠加，且漏检 str_replace_editor/multiedit（BUG-1009 未闭环）

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.03/07 复审 Round 5 BUG-1009 修复代码与 `WRITE_TOOLS` 差集。

## 症状

当 `tools/execute` 成功清零连败后 `post-execute` 返回 `kind: "block"`：`downstream.info` 若为 guard/abort 则 `recordFailure` 空转导致计数被抹零；并发调用若在中间已累计 `k` 次失败，循环 `+restored` 会误叠加到 `restored + k + 1` 提前熔断。另 `disposePost` 只检视 `write`/`edit`/`apply_patch`，漏掉 `str_replace_editor`（`args.path`）与 `multiedit`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack guards（src/guards/index.ts:318-323,390,408-420,521） / ② 行为
- DSH 不变量：fail-loud — 连败熔断计数不得被并发/块类型扭曲，写后检视须覆盖全部写工具
- 触及面：pack 公共行为 / 工具守卫
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：用 `for (i < restored) recordFailure(agent, downstream.info)` 而非直设 `Math.max(current, restored)`；写后检视硬编码 3 个工具名而非复用 `WRITE_TOOLS`。

## 牵出的失败类

同机制第 2 次（BUG-1009 未闭环）｜处置：类修。

## 修法

在 `ToolFailureStreakTracker` 提供无条件 `restoreAtLeast(count)`；并发场景下基于执行代际结算；写后检视补齐 `str_replace_editor`（读 `args.path`）与 `multiedit`。

## 修复判据

- `downstream.info` 为 abort/guard 时仍保留此前真实连败计数；并发下不双倍叠加；`str_replace_editor` 写损坏证据卡同样触发纠偏提示。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1109\" tests/pack/guards/guards-effect.spec.ts",
    "exit": 1,
    "output": "AssertionError: restoreAtLeast 必须取 max(current, prior)=3 (1 !== 3)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1109\" tests/pack/guards/guards-effect.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
