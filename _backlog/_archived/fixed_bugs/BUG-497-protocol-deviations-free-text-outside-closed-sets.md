---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-497：protocol.json deviations 用闭集外自由文本（dimension/authority 各 7 项红）

> 状态：已修 — synthesis §5④ 补 deviations 两枚举 + 阈值豁免点名要求；本场四条 deviations 收闭集，deviation-shape 7 项全清；守卫 template-contract.spec（去向：none — 类修，审查：agent）（2026-12-01）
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
- 授权：实例修自授权落地（用户 2026-12-01 批量指示「准备一个一个修」）；模板/技能面补句随 W3 拍板批。

实例修（2026-12-01 已落地）：deviations 四条收闭集（dimension → method.channel / source_scope.recency / gates.evidence_threshold / output.length；authority → lead，散文依据并入 why）+ evidence-threshold 例外按豁免口径点名两卡——protocol-audit 的 deviation-shape 7 项全清；模型面补枚举句随 W3 拍板批。

## 复现

复现状态：稳定 — 同一命令稳定红（立卡时形态）：

```text
node checks/run-gates/protocol-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick
  [deviation-shape] deviations[0].dimension 必须是 method/source_scope/effort/output/gates 或其子路径
  …（共 7 项）
```

## 根因（假设 → 已证）

与 BUG-492/493 同场的「形状契约缺闭集钉死」类：技能让模型追记 deviations，却没给两个枚举的
合法值；门禁侧有闭集、模型面没有——缺口照 spec 惯例该在模板（protocol.json 模板的
deviations 示例）或技能里点明合法值。

## 牵出的失败类

- 同机制第 N 次：模型可见面缺枚举（历史：BUG-437 claims 裁决四值、BUG-140 HITL2 词表——都是
  「门有闭集、模型面没有」的补漏）。
- 处置：类修候选与 BUG-492/493 合并评估（critic/lead 写盘面要不要挂写后校验）。

## 下一步

## 修法

1. 实例修（已落地）：四条 deviations 收闭集（dimension → method.channel / source_scope.recency /
   gates.evidence_threshold / output.length；authority → lead，散文依据并入 why）；
   evidence-threshold 例外按豁免口径点名两张 C 级卡（`devs.includes(stem)` 判据）转 warn
   ——protocol-audit 的 deviation-shape 7 项全清；
2. 类修（W3 拍批后）：protocol 模板/synthesis §5④ 补两枚举的合法值句。

## 修复判据

- 报告例（实例面，已满足）：同一命令复跑无 deviation-shape 项；
- 类修面（拍板后）：新 run 的 deviations 直接落闭集值；protocol-core 用例负控在库。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-497-protocol-deviations-free-text-outside-closed-sets.md",
    "packages/deep-research-pack/presets/lead/skills/synthesis/SKILL.md",
    "tests/pack/contract/template-contract.spec.mjs"
  ],
  "red": {
    "command": "node checks/run-gates/protocol-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick",
    "exit": 1,
    "output": "[deviation-shape] deviations[0].dimension 必须是 method/source_scope/effort/output/gates 或其子路径；……（7 项，修复前实跑）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/pack/contract/template-contract.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/template-contract.spec.mjs"
  }
}
```

- 修法：synthesis §5④ 补两枚举闭集（dimension ∈ method/source_scope/effort/output/gates 或其子路径；
  authority ∈ user/library/method/type_default/system/lead）+ 「点名具体 evidence 文件才能豁免阈值门」；
  template-contract 增 BUG-497 守卫（枚举句在模型面）。
- 修复后实跑：本场四条 deviations 收闭集 + 阈值例外点名两卡（实例修，2026-12-01）——deviation-shape
  7 项全清，protocol-audit 仅剩已豁免 warn。
