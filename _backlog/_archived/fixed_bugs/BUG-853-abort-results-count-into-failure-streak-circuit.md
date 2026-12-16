---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-853：caller abort 的 tool/result（AbortError / aborted-before-dispatch）计入 failure-streak 连败——一次取消即毒化熔断计数

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；`ToolFailureStreakTracker` 新增 `isAbortToolError` 排除 `AbortError`/`ABORTED`/`TOOL_ABORTED_BEFORE_DISPATCH`，保留 `WorkflowTimeoutError` 真实超时计数；去向：none — 守卫失败记账分型；审查：agent — 单测、真 ToolRuntime 并发链与真 `AgentLoop` 探针全绿）

## 症状
用户/父代理取消一轮进行中的工具批（`agent.cancel({kind:'user'})`）后，未派发/中断的工具调用
以 `isError=true` 落地（文本 `Error: tool call aborted`、`Error: resolve aborted`、
`Error: stat aborted`；vendor 形状见 `vendor/dsh/packages/core/tools/src/pipeline.ts`
`toolAbortedBeforeDispatchResult()`，`error.info.name='AbortError'`）。pack 守卫的
post-execute 记账（`src/guards/index.ts` `result.isError → recordFailure`）只排除
`DeepResearchGuardError`，不排除 abort 类错误——这些「从未真正执行的工具」被计入连败。
实测探针：cancel 后同 agent 下一轮（非人类来源跟进）4 次真失败即让计数冲到 10
（阈值 8）——若非检查侧时序滞后（BUG-854），后续工具将被 `[guard:failure-streak]`
熔断拒绝，模型看到的事实性错误文案「连续工具失败已达到 N 次」（其中 5-6 次是取消伪影）。

## 分诊与授权
- 严重级：P1 — 用户一次正常停止即可毒化熔断；守卫拒绝文案对模型失实（「失败」并未发生）；
  同机制波及 workflow 超时（`WorkflowTimeoutError` 同为非守卫 isError，同被计数）
- 表面 / 边界：pack lib（`src/guards/` 连败记账） / ④ 真挂载（真 AgentLoop × 真守卫 × mock LLM 运行时链）
- DSH 不变量：model-visible ⟺ logged（熔断文案向模型断言了未发生的「工具失败」）
- 触及面：none — pack 守卫记账谓词自身
- 授权：自授权（P1/P2 修理型修复）
- 批：cluster `guards-030-runtime` — 同批卡：BUG-854、BUG-855

## 复现
复现状态：稳定 — 命令
边界：④ 真挂载 — `source tools/env.sh && node --import tsx/esm runtime/explore/2026-12-16-030-sweep/guards-final/run.ts`
（harness：`bootProductionProfile(headless)` + 真守卫 + mock LLM 直注册 provider，keyless 零模型零网络）
最小序列：mock 一次产出 6 个 `read`（缺失文件）tool-call → 首个 `tool/result` 落地时
`agent.cancel({kind:'user'})` → 6 条 isError（1×FsError + 5×AbortError）→ 下一轮非人类来源
跟进脚本化 4 失败 + 1 读存在 → streak-trace 显示计数 6→10（≥8）。
证据：`runtime/explore/2026-12-16-030-sweep/guards-final/streak-trace.log`
（`agent=a14` 段：`isError=true errorName=AbortError count→4..6`）、`events/h2-abort-pending.jsonl`。

## 根因（假设 → 已证）
`ToolFailureStreakTracker.recordFailure`（`src/guards/policy.ts`）的设计契约只排除
「守卫自身拒绝」（`isDeepResearchGuardError`），注释口径是「连续工具失败」——但 caller abort
产生的 abort 结果（vendor `AbortError` / `TOOL_ABORTED_BEFORE_DISPATCH`，含 mid-execution
中断的 `resolve/stat aborted`，errorName 实测同为 AbortError）不是工具失败，是调用方意图。
记账谓词缺一个 abort 类排除臂，把「停止」当「失败」。
根因证据：trace — `post-execute agent=a14 tool=read isError=true errorName=AbortError count→4..6`
（abort 逐条 +1）；对照 `errorName=DeepResearchGuardError count→4`（守卫拒绝正确不计）。
DSH 不变量：model-visible ⟺ logged 被违反——熔断文案断言的失败史含未执行调用。

## 牵出的失败类
- 同机制第 1 次｜处置：待类排查 — 「记账谓词按 result.isError 二值分类，未对
  非工具性 isError（abort/超时/取消族）分型」。同族嫌疑：workflow 超时
  （`WorkflowTimeoutError`）计入连败是否符合「连续工具失败」语义需一并裁量；
  时序滞后臂另立 BUG-854。

## 修法
pack 侧（`src/guards/index.ts` post-execute 记账处）：新增 abort/取消类错误判据
（`error.info.name === 'AbortError'` 或 vendor `TOOL_ABORTED_BEFORE_DISPATCH` code，
含 mid-execution 中断形状——实测三者 errorName 统一为 AbortError），与
`isDeepResearchGuardError` 并列入 `recordFailure` 的排除臂；不改 vendor。
不选「改 vendor 结果形状」：vendor 只读铁律且 abort 形状对审计/回放有独立价值。

## 修复判据
同一 harness（④ 真挂载）判据：cancel 后 6 条 abort isError 全部**不**使计数递增
（trace `count` 不变）；负控同在——真实 `FsError` 失败仍逐条递增并在阈值 8 后使
下一批调用被 `[guard:failure-streak]` 拒绝（对照事件
`events/h2-streak-open.jsonl`）；邻接变体：workflow 超时是否排除按上节裁量并各有
断言。纯函数单测（`tests/pack/guards` streak tracker）不足以守此缺陷——判据必须落在
真链记账边界（本次 harness 可作为红绿证据母本）。

## 修复关联
已修进树（`packages/deep-research-pack/src/guards/policy.ts` + `index.ts` + `tests/pack/guards/`）；同批真 `AgentLoop` `guards-final/run.ts` 实测 `PASS h2-abort-not-counted` 与 `PASS h2-abort-reset-allow`。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/tool-failure-streak.spec.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/tool-failure-streak.spec.ts tests/pack/guards/guards-effect.spec.ts",
    "exit": 1,
    "output": "AssertionError: abort 类错误不得毒化连败计数 (count=4 instead of 3)"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/guards/tool-failure-streak.spec.ts tests/pack/guards/guards-effect.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/tool-failure-streak.spec.ts"
  }
}
```

真 `AgentLoop` 端到端：`guards-final/run.ts` 在 853+854 修复后复跑确认 `h2-abort-not-counted` 与 `h2-abort-reset-allow` 全 PASS。
