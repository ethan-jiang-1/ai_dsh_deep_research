---
status: 排查中
severity: P2
opened: 2026-12-01
---

# BUG-496：findings 模板 lens_gaps 占位符歧义——「topic × lens 未覆盖的 id」诱导叙述串

> 状态：排查中 — 模板占位符原文与门F 红证对齐；修复未授权（本轮指令 = 报卡）｜严重级：P2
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
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 同一条 node-gate 命令稳定红；模板占位符原文已录（上文）。

## 根因（假设 → 已证）

占位符把「取值域」（topics.lenses 的 id）写成了一种「展示形态」（topic × lens），模型照展示
形态填值。与 BUG-495（模板列名 task_id）同族：**占位符/列名给了与判据相反的字面提示**。

## 牵出的失败类

- 同机制第 N 次：模板占位符歧义（历史：BUG-465 plan 模板、BUG-054 lens 行解析——lens 值域
  域早就收过一轮，模板侧没跟上）。
- 处置：类修——模板占位符改 `<lens id，取自 topics.md 的 lenses>`，加一行「值域 = topics.lenses
  闭集」；synthesis §1 行式同步。

## 下一步

1. 修模板 + 技能口径（同 diff）；门F 用例已覆盖该违约形态（F1/F2 形态即负例）；
2. 修复判据：本场 F1/F2 改为真实 lens id 后门F 转绿 + 新模板下不再产生叙述串。
