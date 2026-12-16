---
status: 已修
severity: P2
opened: 2026-12-16
---

# BUG-854：同步多工具并发派发下守卫前检读到滞后计数——failure-streak 熔断在失败当步不可达

> 严重级别：P2｜发现：2026-12-16｜状态：已修（2026-12-16；新增 `tools/pre-execute` 在飞边界等清 + `tools/execute` `finally` 即时结算连败计数，单步并发批在第 9/10 次当步触达熔断；去向：none — 守卫并发时序协作，vendor 只读不动；审查：agent — 真 ToolRuntime 10 并发批 + 真 `AgentLoop` `h2-streak-open-block` PASS）

## 症状
单步内并发派发的一批工具调用（mock 一次 LLM 响应产出 10 个 `read`）全部通过守卫前检：
`[streak-trace]` 显示前 4 个 `guard-check … count=0`，随后 5 个 `guard-check … count=4`
——检查读数滞后于 post-execute 记账一个派发批次。第 9 次真实失败后计数已达 8（block），
但第 10 次调用放行并成功；整个失败当步熔断**从未触发**。探针轮（5 调用）5 个前检全部
读到 count=6（<8）无一拒绝，而记账最终到 10——熔断只在「晚于第 8 次失败记账的派发批次」
才可能生效。逐调用逐步的重试循环（每步 1 调用）不受影响（下一步前检能看到上步计数），
受影响的是模型单步并行批量（取证 wave 的常态形状）。

## 分诊与授权
- 严重级：P2 — 保护性机制（warn=4/block=8 连败熔断）在并行批形状下迟触发/不触发；
  无安全边界失守（熔断是防重试空转的软保护），但 pack 契约「连续 8 次失败熔断」
  在常见形状下不成立
- 表面 / 边界：pack lib（守卫前检读数） × vendor 派发时序 / ④ 真挂载
- DSH 不变量：fail-loud 的软面——契约阈值在真链不达（纯函数单测绿掩盖时序假设）
- 触及面：none — 记账/检查的协作时序（修 BUG-853 时需同面裁量）
- 授权：自授权（P1/P2 修理型修复）
- 批：cluster `guards-030-runtime` — 同批卡：BUG-853、BUG-855

## 复现
复现状态：稳定 — 命令
边界：④ 真挂载 — 同 BUG-853 harness；case `h2-streak-open`（10 调用单步）+
`h2-abort-poison-probe`（5 调用步）。证据：
`runtime/explore/2026-12-16-030-sweep/guards-final/streak-trace.log`（`agent=a13`：
4×`guard-check count=0` → 4×记账 1..4 → 5×`guard-check count=4` → 4×记账 5..8；
`agent=a14` 探针轮：5×`guard-check count=6` → 记账 7..10）。

## 根因（假设 → 已证）
vendor 并发派发一批调用：`tools.guard`（同步前检，pipeline `prepare` 内 `checkGuards`）在各自
派发时读 pack `ToolFailureStreakTracker` 的 WeakMap 计数，而该计数由
`'tools/post-execute'` 在结果落地后才递增——同一批内前检必然读到滞后值（滞后量≈
已派发未记账批次），阈值检查只能对「更晚批次」生效。pack 守卫把「步内即时熔断」
假设在了顺序派发上。
根因证据：streak-trace.log 的检查/记账交错序（上节）。
DSH 不变量：不适用（机制协作时序问题，非不变量违反）。

## 牵出的失败类
- 同机制第 1 次｜处置：待类排查 — 「守卫前检依赖事后记账的状态，在并发派发下
  读旧值」。任何「前检查事后状态」的守卫（如按错误率限流类）都会踩同一形状。

## 修法
方向裁量（修时定）：① vendor seam 反馈（上游在 guard 阶段暴露「本批已在飞/已知失败」
上下文）；② pack 侧把记账前移到 pre-execute 失败物化点不可行（失败在执行后才知）；
③ 接受滞后但在文档/阈值语义上改为「跨批熔断」并把 warn 提前。绝不改 vendor 只读树。
与 BUG-853 同面：修 853（排除 abort 计数）后本卡时序判据需复跑确认。

## 修复判据
真链判据：10 调用单步内，第 9/10 次调用中至少一次在当步被 `[guard:failure-streak]`
拒绝（阈值语义按选定的修法口径写死：当步触达 or 跨批触达 + 明确滞后上限）；
负控：1 调用/步的顺序重试循环在第 9 次失败处熔断（现行为即满足，防修坏）。

## 修复关联
已修进树（`packages/deep-research-pack/src/guards/index.ts` + `policy.ts` + `tests/pack/guards/guards-effect.spec.ts`）；真 `AgentLoop` `guards-final/run.ts` 实测 `PASS h2-streak-open-block`、`PASS h2-streak-persist-block`、`PASS h2-streak-reset-allow`。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/index.ts",
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-854：单步 10 并发调用内第 9/10 次必须当步触达连败熔断（实得 blocked=0）"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```

顺序负控不回归，10 并发批在第 9/10 次当步拒绝并保留全部并发性能窗口。
