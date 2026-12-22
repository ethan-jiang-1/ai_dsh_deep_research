---
status: 已修
severity: P2
opened: 2026-12-22
source: toolchain
---

# BUG-995：N19 的「阶段跃迁即时唤醒」断言只是 dt<2000ms：删掉 liveStage 唤醒条件，原 24 个测试仍绿（任务 120ms 就结束）

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/tests/unit/service-idempotency.spec.ts:130-155`（stepDelayMs 60 → ~120ms 完成，断言 dt < 2_000）；体外 mutation 副本 `runtime/classics-round4/mcp-tests/mutants/gate-2/`（删 service.ts:633 的 liveStage 判断）。

## 症状

变异后同样 vitest ... --project mcp-mutant → 4 files/24 tests passed；用 stepDelayMs=400 的 PoC：baseline 456ms 时以 stage=review/running 返回；变异后拖到 824ms 的 delivered 才返回（错过整个阶段跃迁）。原测试的 2s 阈值分不出两者。

## 分诊与授权

- 严重级：P2 — N19 的「<100ms 阶段即时唤醒」只靠一个会比任务提前结束的松阈值证明；删掉 liveStage 判据的回归会被它放过。
- 表面 / 边界：mcp/tests / ② 行为
- DSH 不变量：fail-loud — 断言必须能区分「阶段跃迁醒来」与「任务结束时顺带醒来」
- 触及面：门禁与验收合同 — `mcp/tests/unit/service-idempotency.spec.ts:130-155` 的 N19 用例
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node_modules/.bin/vitest run --config runtime/classics-round4/mcp-tests/mutants/gate-2/vitest.config.ts --project mcp-mutant`

```text
Test Files  4 passed (4)
     Tests  24 passed (24)   # exit 0 — 删掉 liveStage 唤醒条件仍绿
$ node ... gate-2-wakeup.ts baseline → {"elapsedMs":456,"returnedStage":"review","returnedStatus":"running"}
$ node ... gate-2   → {"elapsedMs":824,"returnedStage":"delivered","returnedStatus":"delivered"}
```

## 根因（假设 → 已证）

已证：N19 的 wait 断言只有 dt < 2_000 与 woken.progress.stage !== undefined（spec 139-140），其 FakeRunner stepDelayMs=60 全程约 120ms 就 delivered——有没有 stage 唤醒都满足 <2s；没有「返回时必须仍是 running/该 stage」与更长 stepDelay 的对照。

## 牵出的失败类

- 同机制第 1 次（C7 负控过松 / N19）｜处置：类修 — 用远长于阈值的 stepDelay 并断言返回时的 stage 不是终态。

## 修法

把 N19 的 runner stepDelayMs 调大（如 400+），断言在 <1s 内以 running + 中间 stage 返回（不是 delivered）；配一条删 liveStage 判据即红的 mutation 留证。

## 修复判据

- 删 liveStage 唤醒判据时新 N19 红。
- 原 N19 的 abort 取消/长等仍过。
- 不引入真实 sleep 长时间。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-995 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "bash runtime/classics-round4/fixes/poc-995-mutation.sh",
    "exit": 1,
    "output": "SURVIVED: N19 did not kill stage-wake-less mutation"
  },
  "green": {
    "command": "bash runtime/classics-round4/fixes/poc-995-mutation.sh",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
