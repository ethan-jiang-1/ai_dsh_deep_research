---
status: 已修
severity: P1
opened: 2026-12-22
source: toolchain
---

# BUG-994：N15「非 quick_factual 缺失/损坏 readiness 必须 fail-closed」的测试没有非 quick 的 absent 输入：放行所有 absent 后原 T0 24/24 仍绿

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/tests/unit/hitl-resolver.spec.ts:167` 的测试标题与 :204-216 只测 quick_factual absent / :173-198 只测 BUG-872 与重复键。体外 mutation 副本：`runtime/classics-round4/mcp-tests/mutants/gate-1/`。

## 症状

变异后 vitest run ... --project mcp-mutant → 4 files / 24 tests passed, exit 0。行为 PoC：baseline finalize_partial，变异后 reply/auto_hitl2_finalize_quick_factual——非 quick_factual 的 absent 本应 fail-closed 却被自动「定稿」。

## 分诊与授权

- 严重级：P1 — 验收写「非 quick_factual 缺失/损坏 readiness 必须 fail-closed」，但测试只覆盖 quick_factual 的豁免与 BUG-872；该分支的负控是空转的，回归可无声落地。
- 表面 / 边界：mcp/tests / ② 行为
- DSH 不变量：fail-loud — 测试标题宣称的判据必须至少有一个会让它红的 mutation/输入
- 触及面：门禁与验收合同 — `mcp/tests/unit/hitl-resolver.spec.ts` 的 N15 测试（hitl-resolver.ts:267-268 被保护的分支）
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node_modules/.bin/vitest run --config runtime/classics-round4/mcp-tests/mutants/gate-1/vitest.config.ts --project mcp-mutant`

```text
Test Files  4 passed (4)
     Tests  24 passed (24)   # exit 0 — 变异（放行所有 absent）未被捕获
$ node ... gate-1-absent-failopen.ts baseline → {"action":"finalize_partial","detail":"readiness_absent_cannot_auto_finalize"}
$ node ... gate-1 → {"action":"reply","detail":"auto_hitl2_finalize_quick_factual"}
```

## 根因（假设 → 已证）

已证：N15 的 test 只有 quick_factual absent 的 d2Quick.action === 'reply' 与 BUG-872 矛盾 PASS/重复键的断言（hitl-resolver.spec.ts:173-216），从未构造 runType !== 'quick_factual' 且 verdict==='absent' 的 resolveHitlQuestion 输入；因此 canAutoFinalize 的 readiness.runType==='quick_factual' 条件被删后无人红。

## 牵出的失败类

- 同机制第 1 次（C7 负控空转 / N15）｜处置：类修 — 给「非 quick 的 absent」加显式 fail-closed 用例，并做实跑 mutation 验证。

## 修法

在 hitl-resolver.spec.ts 加一条 verdict:'absent', runType:'other' → action==='finalize_partial'（不得 reply）的用例；连同 BUG-872 负控一起把 canAutoFinalize 的两条分支都覆盖。

## 修复判据

- 上述 mutation 被新用例击杀（测试红）。
- quick_factual absent 仍豁免（正控）。
- 其它 HITL 矩阵测试保持。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/hitl-resolver.spec.ts` 的 BUG-994 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/tests/unit/hitl-resolver.spec.ts"
  ],
  "red": {
    "command": "bash runtime/classics-round4/fixes/poc-994-mutation.sh",
    "exit": 1,
    "output": "SURVIVED: N15 guard did not kill absent-for-all mutation"
  },
  "green": {
    "command": "bash runtime/classics-round4/fixes/poc-994-mutation.sh",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/hitl-resolver.spec.ts"
  }
}
```
