---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1011：collectPostExecuteNotices 忽略 apply_patch operations[].status——误检 skipped 文件且部分失败清零熔断

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C1（RE-51 / RE-31）：对照 `vendor/dsh/packages/fs/tool-fs/src/apply-patch-output.ts:69-81` 与 `patch/execute.ts:102-122` 及 `guards/index.ts:258-281`。

## 症状

`apply_patch` 中途失败或取消时，vendor 仍可能返回 `isError: false` 的 `PatchToolValue`（含各 op 的 `status: completed | skipped | ...`）。`collectPostExecuteNotices` 无视 `operations[].status` 直接扫描所有参数声明路径，对未动的 `skipped` 文件误发 `[guard:evidence-format]`，同时 `recordOutcome` 把部分失败当成功清零连败计数。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack guards（src/guards/index.ts）× vendor `tool-fs` / ② 行为
- DSH 不变量：model-visible ⟺ logged — 写后提示必须与实际磁盘写入结果一致
- 触及面：运行态硬边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需 mock `PatchToolValue` 挂 `guards`） — 读码对照 `guards/index.ts:258-281` 与 vendor `patch/execute.ts:102-122`；判读：函数体零处读取 `result.value.operations`

```text
// guards/index.ts:261 reads args.input ops only; ignores result.value.operations[].status and result.value.cancelled
```

## 根因（假设 → 已证）

已证：`collectPostExecuteNotices` 未从 `result.value` 读取 `operations[].status` 与 `cancelled`。

## 牵出的失败类

- 同机制第 1 次（参数意图与执行回执分裂）｜处置：类修。

## 修法

当 `result.value.operations` 存在时仅检查 `status === "completed"`（或部分写入的目标）路径；若 `cancelled === true` 或含失败 op，不作为成功清零连败计数。

## 修复判据

- op1 失败、op2 `skipped`（目标为既有畸形证据卡）时不发射 op2 的 `[guard:evidence-format]`。
- 负控：op 正常 `completed` 的畸形证据卡仍发射写后纠偏提示。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1011",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1011",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
