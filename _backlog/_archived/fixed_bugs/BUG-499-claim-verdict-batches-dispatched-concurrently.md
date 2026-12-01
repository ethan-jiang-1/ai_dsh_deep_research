---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-499：claim 复核批次 r1/r2 同 step 并发派发，违反 synthesis §5 串行逐批纪律

> 状态：已修 — 轨迹 smell 按派发语义分桶：claim 复核批次同 step 并发仍咬（本场 step30 实跑命中），Wave 并行不再混报；守卫 run-trajectory.spec 正负例对照（去向：none — 判据形状修，审查：agent）（2026-12-01）
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（lead 会话 step30）。

**症状：** lead 在**同一 step** 里并发派发了两个 critic 复核批次（seq885「批次 r1（5 条）」与
seq886「批次 r2（5 条，与 r1 不重叠）」）。synthesis 技能 §5 明写 claim 复核批次
「每批 3–5 条、**串行等 completion notice 到齐再派下一批**」。两批最终都写进了同一个
verdicts-r1.json（合写纪律反而遵守了）——但 r2 在 r1 收尾前就出发，串行纪律形同虚设。

**证据（已跑）：**

```text
node --import tsx/esm probes/analyze/run-trajectory.mjs research-workspace/drt_gaming-gpu-flagship-pick
  [WARN][orchestration-drift] session-71b2cce3#step30 — 同 step 并发派发 2 个 subagent（违反串行逐批等待约定）
（会话日志：seq885/886 同 step30，两个 subagent 调用相隔一秒内）
```

## 分诊与授权

- 严重级：P2 — 批次间无依赖时实际危害低（两批不重叠、critic 独立），但串行纪律的动机
  （等 completion notice 校准批质量再派下一批）被绕开；且与 Wave 并行派发在 trajectory
  探针里共用同一条 smell 判据，把真违约和设计行为混在一起（见 BUG-500）。
- 表面 / 边界：lead 会话编排 / 真实会话语料 × 轨迹探针。
- DSH 不变量：不适用。
- 触及面：pack 公共行为（synthesis §5 已有明文——这是执行漂移而非文本缺失；是否需要
  更强的「批次=任务串行」机械口径待议）。
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 会话日志 seq885/886 定格；探针 smell 复跑即出。

## 根因（假设 → 待证）

「同一轮多批合写一个 verdicts-rN」与「串行逐批」两条纪律相邻，模型取了并发捷径（省一轮
等待）；无机械面区分「wave 并行（合法）」与「批次并发（违约）」。待证：串行纪律是否仍要
（若批次独立已成事实惯例，改纪律而不是改行为——那本卡转产品讨论，另立 issue）。

## 牵出的失败类

- 同机制第 N 次：散文编排纪律无机械面（与 BUG-491 的静默区纪律同族——本仓刚给静默区立了
  门禁，批次串行是否同享待排查收敛）。

## 下一步

1. 定性：串行逐批的动机是否仍成立（批质量校准 vs 时延），不成立则改技能文本（等人拍板）；
2. 若维持：与 BUG-500 的探针判据拆分一起做（批次并发 vs Wave 并行分开判）。

## 修复判据

- 报告例（已满足）：修复前新用例（claim 批次同 step 并发 → 报 drift）红；修复后同用例绿，本场
  step30 实跑咬出真违约、Wave 并行不误报；
- 负控：去掉 claim 判型 → BUG-499 用例回红（纪律保留、探针面可执行）。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-499-claim-verdict-batches-dispatched-concurrently.md",
    "checks/lib/analyze/run-trajectory-core.mjs",
    "tests/run/analyze/run-trajectory.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/run/analyze/run-trajectory.spec.mjs",
    "exit": 1,
    "output": "修复前 BUG-499 新用例（claim 批次同 step 并发 → 报 drift）红；同 spec 其余用例绿"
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

- 修法：轨迹 smell 的 orchestration-drift 按派发参数判型——claim/复核/裁决/verdict/批次 语义的批次才进
  串行逐批判据（BUG-499 真违约形态保留）；同一修复让 Wave 并行取证不再误报（见 BUG-500）。
  synthesis §5 的串行逐批纪律保留（本卡处置 = 不改变纪律，给真违约一个可执行的探针面）。
- 修复后实跑：本场 step30（r1/r2 批次同 step）稳定咬出，spec 用例（真违约 + Wave 负例）全绿。
