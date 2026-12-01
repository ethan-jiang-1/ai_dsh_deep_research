---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-500：run-trajectory 的 orchestration-drift 把 Wave 并行派发误报为「违反串行逐批等待约定」

> 状态：已修 — Wave 并行取证（T1/T2/T3 同 step）不再出 orchestration-drift，本场 step44 消除而 step30 真违约保留；守卫 run-trajectory.spec 负例（去向：none — 类修，审查：agent）（2026-12-01）
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（lead 会话 step44，T1/T2/T3 三路 analyst）。

**症状：** lead 在同一 step 派发 3 个 analyst subagent（W2.1 T1 / W2.2 T2 / W2.3 T3）——这是
**plan 设计内的 Wave 2 并行取证**（plan.md 三节点同 Wave、deps 同层；skills §3「cells…
并行」；run 全程叙事「三路并行」）。探针把这步标为
`[WARN][orchestration-drift] 同 step 并发派发 3 个 subagent（违反串行逐批等待约定）`。

「串行逐批等待约定」的正本只住在 synthesis §5 的 **claim 复核批次**语境（每批 3–5 条、串行等
completion notice）——它不覆盖证据 Wave。探针把这条约定当成了普适派发纪律，设计内的 Wave
并行被误报（同场 step30 的批次并发是真违约，见 BUG-499——两条 smell 用同一判据，一真一假）。

**证据（已跑）：**

```text
node --import tsx/esm probes/analyze/run-trajectory.mjs research-workspace/drt_gaming-gpu-flagship-pick
  [WARN][orchestration-drift] session-71b2cce3#step44 — 同 step 并发派发 3 个 subagent（违反串行逐批等待约定）
（盘上事实：step44 = W2.1/W2.2/W2.3 三个并行节点的 subagent 派发，同一 Wave）
```

## 分诊与授权

- 严重级：P2 — show 面误报（fail-soft 警告不拦交付），但它稀释真 smell 的信噪比，且与
  BUG-499 的真违约共用判据——排障者无法从 smell 本身分辨真假。
- 表面 / 边界：probes 判据核（run-trajectory-core 的 orchestration-drift）/ 真实会话语料。
- DSH 不变量：不适用（探针是观察面）。
- 触及面：无（探针判据修正属 show 面机械件，P2 自授权范围内——但本轮未授权修复）。
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 同一条 run-trajectory 命令对盘上会话稳定出该 smell。

## 根因（假设 → 已证）

smell 判据只看「同 step 派发数 ≥N」，没有把「claim-verdict 批次（串行约定管辖）」与
「Wave 证据节点（并行设计）」分开——而 synthesis §5 的串行约定原文只写了前者。

## 牵出的失败类

- 同机制第 N 次：**观察面判据窄于/宽于契约正本**（与 BUG-494 门A 同族，方向相反：那边判据
  过窄假红、这边过宽假警）。
- 处置：类修候选 = smell 按被派发 prompt 的语义分桶（批次词 vs 节点词）或按 plan 的 Wave
  分组对齐后再判；与 BUG-499 一并收口。

## 下一步

1. 修法候选：smell 判据限定「claim/复核批次」语义才触发串行判，Wave 派发不触发；
2. 修复判据：本会话 step44 不再出该 smell，step30（真违约）仍出；探针 spec 负例同 diff。

## 修复判据

- 报告例（已满足）：修复前新用例（3 analyst 同 step → 零 drift）红；修复后绿，本场 step44 消失、
  step30 真违约保留；
- 负控：判据回退到 count>=2 即报 → BUG-500 负例回红。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-500-trajectory-smell-flags-wave-parallel-dispatch-as-violation.md",
    "checks/lib/analyze/run-trajectory-core.mjs",
    "tests/run/analyze/run-trajectory.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/run/analyze/run-trajectory.spec.mjs",
    "exit": 1,
    "output": "修复前 BUG-500 负例（Wave 并行 → 零 drift 期望）红——旧判据必报；同 spec 其余用例绿"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/run/analyze/run-trajectory.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/analyze/run-trajectory.spec.mjs"
  }
}
```

- 修法：同 BUG-499 的判型修复——Wave 并行派发（analyst T1/T2/T3 同 step）不再出 orchestration-drift；
  spec 增 BUG-500 负例（3 个 analyst 同 step → 零 drift）与 BUG-499 正例对照。
- 修复后实跑：本场味盘点 drifts = step30（claim 批次）+ step35（wait_agent 误调，另一机制），step44 消失。
