---
status: 排查中
severity: P2
opened: 2026-12-01
---

# BUG-497：protocol.json deviations 用闭集外自由文本（dimension/authority 各 7 项红）

> 状态：排查中 — 机械红证在手；修复未授权（本轮指令 = 报卡）｜严重级：P2
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（protocol-audit RED 7 项）。

**症状：** `protocol.json` 的 `deviations[]` 四条偏离记录里，`dimension` 与 `authority` 用了
protocol-audit 闭集外的自由文本（dimension 须为 method/source_scope/effort/output/gates 或其
子路径；authority 有自己的闭集）。模型可见面（synthesis 技能 §5④）只写了
「凡接受低于 evidence_threshold 的关键源或节结构偏离，须同步追记进 protocol.json 的
deviations[]」——**没钉 dimension/authority 的枚举**，模型只能临场编词。

**机械红证（已跑）：**

```text
node checks/run-gates/protocol-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick
  [deviation-shape] deviations[0].dimension 必须是 method/source_scope/effort/output/gates 或其子路径
  [deviation-shape] deviations[0].authority 不在闭集
  …（共 7 项，deviations[0..3] 分布）
```

## 分诊与授权

- 严重级：P2 — 咬合面在 protocol-audit（如实红）；影响所有「有偏离要记」的 run。
- 表面 / 边界：pack 技能文本 + protocol-audit 闭集 / 真实 run bundle × 机械门。
- DSH 不变量：fail-loud（门如实红；病在模型可见面缺枚举）。
- 触及面：pack 公共行为（synthesis 技能 §5④ 或 protocol 模板补枚举口径）→ 修复走等人拍板。
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 同一条 protocol-audit 命令稳定红 7 项。

## 根因（假设 → 已证）

与 BUG-492/493 同场的「形状契约缺闭集钉死」类：技能让模型追记 deviations，却没给两个枚举的
合法值；门禁侧有闭集、模型面没有——缺口照 spec 惯例该在模板（protocol.json 模板的
deviations 示例）或技能里点明合法值。

## 牵出的失败类

- 同机制第 N 次：模型可见面缺枚举（历史：BUG-437 claims 裁决四值、BUG-140 HITL2 词表——都是
  「门有闭集、模型面没有」的补漏）。
- 处置：类修候选与 BUG-492/493 合并评估（critic/lead 写盘面要不要挂写后校验）。

## 下一步

1. 定枚举正本在哪暴露给模型（protocol 模板示例 or synthesis §5④ 括注），补齐两枚举；
2. 修复判据：本场 deviations 改闭集值后 protocol-audit 转绿 + deviations-shape 用例保持红咬。
