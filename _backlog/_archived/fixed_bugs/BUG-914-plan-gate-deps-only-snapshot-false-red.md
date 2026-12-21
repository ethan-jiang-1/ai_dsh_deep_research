---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-914：planGate 的 factsOf 漏 deps（及 question/output/owner_role/task_id）——只改依赖的 v2 计划重写被当成「同图快照」误红

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `checks/lib/gates/plan-gate.ts:106-111` 的 `factsOf`：只序列化 `[id, acceptance, budget, lifecycle, kind]`；
`planDiffOf` 把 `dependencyChanges` 当作一等结构差异。PoC
`runtime/classics-round3/run-gates/poc-plan-snapshot-deps.ts` 在临时 bundle 里构造 `plan.md` 为 `图版本：v2`、
`plan/v1.md` 快照与当前图仅差一条依赖边的计划。

## 症状

```json
{
  "gateStatus": "RED",
  "gateDetail": "plan/v1.md 与当前图的节点/验收/预算无差异——快照必须是旧图（BUG-328）",
  "planDiffDependencyChanges": [{"id": "W2.1", "from": [], "to": ["W1.1"]}],
  "snapshotDeps": [],
  "currentDeps": ["W1.1"]
}
```

`planDiffOf` 明确报告依赖边变化，但 `planGate` 因为 factsOf 不含 deps 而认为「同图快照」，把合法的 v1→v2
计划重写判红；把快照的 `acceptance` 改一点（factsOf 包含的字段）反而通过。这是一个 gate 假红（阻塞合法重写）。

## 分诊与授权

- 严重级：P1 — planGate 是计划版本链门禁；只改依赖的合法重写被误判「快照与当前图相同」而阻断。
- 表面 / 边界：checks/lib/gates（plan-gate） / ② 行为
- DSH 不变量：fail-loud — 判据必须基于完整图身份，不能用不完整投影冒充「同图」
- 触及面：门禁与验收合同 — `checks/lib/gates/plan-gate.ts` 的 `factsOf`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/run-gates/poc-plan-snapshot-deps.ts`

边界：② 行为（真实 planGate + planDiffOf）

```text
gateStatus: RED
gateDetail: plan/v1.md 与当前图的节点/验收/预算无差异——快照必须是旧图（BUG-328）
planDiffDependencyChanges: [{"id":"W2.1","from":[],"to":["W1.1"]}]
```

## 根因（假设 → 已证）

已证：`factsOf` 的投影字段是 `[id, acceptance, budget, lifecycle, kind]`（plan-gate.ts:108-110），缺 `deps`
（也缺 `question`、`output`、`owner_role`、`depth`、`task_id`）。依赖变化在 factsOf 序列化后完全不可见，于是
BUG-328 的「同图快照」分支命中。`planIndex`/`planIssuesOf` 与 `planDiffOf` 都把 deps 当图的一部分，这里是第三份
不完整的图投影。

## 牵出的失败类

- 同机制第 1 次（facts 投影字段子集）｜处置：类修 — factsOf 以「完整解码节点」为事实源（至少含 deps 排序去重），
  加 deps-only 与 question/output 变更的负控。

## 修法

`factsOf` 加入 `deps`（排序去重）以及 `question`/`output`/`owner_role`/`task_id`；或直接比较 `planIndex` 解码出的
完整节点结构。

## 修复判据

- 仅依赖边变化的 v1→v2 计划重写 → planGate PASS。
- 真正同图快照 → 仍 RED（BUG-328 负控）。
- acceptance/budget 变化仍按现状处理，不因扩充字段反而误放。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/run/gates/plan-gate.spec.ts` BUG-914 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/plan-gate.ts",
    "tests/run/gates/plan-gate.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/plan-gate.spec.ts -t BUG-914",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/plan-gate.spec.ts -t BUG-914",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/plan-gate.spec.ts"
  }
}
```
