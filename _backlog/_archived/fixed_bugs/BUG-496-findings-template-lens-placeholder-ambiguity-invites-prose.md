---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-496：findings 模板 lens_gaps 占位符歧义——「topic × lens 未覆盖的 id」诱导叙述串

> 状态：已修 — 模板占位符改 lens id 值域 + synthesis §1 闭集句；本场 17 个 finding 的 lens_gaps 全部对齐门算差集，门F PASS；守卫 template-contract.spec（去向：none — 类修，审查：agent）（2026-12-01）
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（门F：F1/F2 两组红）。

**症状：** findings.md 的 F1/F2 块把 `lenses:` / `lens_gaps:` 写成了叙述串：
`T1 × practitioner（无国行用户对该 SKU 的独立实测）`、`T2 × official（NVIDIA 官方规格表未取得`、
`只有二手规格表）`——既不是 topics.lenses 里的真实 lens id，括号还把两个「伪 id」劈成三截
（门F 红点共 7 条）。门F 判据要 `lens_gaps` ∈ topics.lenses 的 id 闭集，且与
topics−evidence 差集一致。

**模板病灶**（`content/templates/run/findings.md`）：

```text
- lenses: [<id>, …]
- lens_gaps: [<topic × lens 未覆盖的 id，或 无>]
```

`<topic × lens 未覆盖的 id>` 的读法二义：人读是「未覆盖的那个 lens 的 id」，模型读成
「把 topic × lens 写成一串」——synthesis 技能 §1 的行式口径（`- lenses：<哪些面支撑>`）
也是散文式占位，两处都没给「值必须是 topics.lenses 里的 id」的硬口径。

**机械红证（已跑）：**

```text
node checks/run-gates/node-gate.mjs research-workspace/drt_gaming-gpu-flagship-pick
  F F1 的 lens「T1 × practitioner（无国行用户对该 SKU 的独立实测）」不是真实 lens id；F1 的 lens_gaps …不在 topics.lenses 集合；…（7 条）
```

## 分诊与授权

- 严重级：P2 — 咬合面在门F（如实红），但每个按模板字面填的 run 都可能踩。
- 表面 / 边界：pack 模板 + run 门判据 / 真实 run bundle × 机械门。
- DSH 不变量：不适用（门如实红；病在模板占位符语义）。
- 触及面：pack 公共行为（改 findings 模板 + synthesis §1 的字段口径）→ 修复走等人拍板。
- 授权：实例修自授权落地（用户 2026-12-01 批量指示「准备一个一个修」）；模板/技能面补句随 W3 拍板批。

实例修（2026-12-01 已落地）：17 个 finding 的 lens_gaps 全部对齐门算差集（叙述串 → 纯 id，说明并入备注）——门F 转 PASS；模板占位符改写随 W3 拍板批。

## 复现

复现状态：稳定 — 同一命令稳定红（立卡时形态）：

```text
node checks/run-gates/node-gate.mjs research-workspace/drt_gaming-gpu-flagship-pick
  F F1 的 lens「T1 × practitioner（…）」不是真实 lens id；…（7 条）
```

## 根因（假设 → 已证）

占位符把「取值域」（topics.lenses 的 id）写成了一种「展示形态」（topic × lens），模型照展示
形态填值。与 BUG-495（模板列名 task_id）同族：**占位符/列名给了与判据相反的字面提示**。

## 牵出的失败类

- 同机制第 N 次：模板占位符歧义（历史：BUG-465 plan 模板、BUG-054 lens 行解析——lens 值域
  域早就收过一轮，模板侧没跟上）。
- 处置：类修——模板占位符改 `<lens id，取自 topics.md 的 lenses>`，加一行「值域 = topics.lenses
  闭集」；synthesis §1 行式同步。

## 下一步

## 修法

1. 实例修（已落地）：17 个 finding 的 lens_gaps 按门算差集逐条对齐（叙述串 → 纯 id；说明并入
   备注）——门F 转 PASS（「gap 四态合法；lens_gaps 与 topics/evidence 差集一致」）；
2. 模板修（W3 拍批后）：占位符改 `<lens id，取自 topics.md 的 lenses>`，synthesis §1 行式口径
   同步补「值域 = topics.lenses 闭集」；门F 负例在库（本卡 7 条红即负例记录）。

## 修复判据

- 报告例（实例面，已满足）：同一命令复跑门F = PASS；
- 模板面（拍板后）：新模板下 findings 不再产生叙述串（纪律句 + 门F 双保险）。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-496-findings-template-lens-placeholder-ambiguity-invites-prose.md",
    "packages/deep-research-pack/content/templates/run/findings.md",
    "packages/deep-research-pack/presets/lead/skills/synthesis/SKILL.md",
    "tests/pack/contract/template-contract.spec.mjs"
  ],
  "red": {
    "command": "node checks/run-gates/node-gate.mjs research-workspace/drt_gaming-gpu-flagship-pick",
    "exit": 1,
    "output": "F F1 的 lens「T1 × practitioner（…）」不是真实 lens id；…（门F 7 条，修复前实跑）"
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

- 修法：模板占位符改 `<lens id，取自 topics.md 该 topic 的 lenses；空集写 无>`；synthesis §1 行式补
  「两字段值域 = topics.lenses 闭集，说明进备注」；template-contract 增 BUG-496 守卫（占位符 + 值域句）。
- 修复后实跑：本场 17 个 finding 的 lens_gaps 全部对齐门算差集（2026-12-01 实例修），门F PASS；
  模板/技能面由守卫钉住。
