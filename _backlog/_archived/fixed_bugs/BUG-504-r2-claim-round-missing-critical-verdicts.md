---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-504：r2 轮 claim 复核只覆盖改稿 claim——C1/C9 两条 critical 缺最新轮裁决，verdict-audit 覆盖门红

> 状态：已修 — 类修（synthesis §5「轮覆盖」句 + template-contract 守卫，删句即红）+ 实例修（真实 critic child 3a74c98d 重裁 C1/C9，raw 逐字并入 verdicts-r2.json；`verdict-audit` PASS：claim 10 / critical 9 / covered 9，raw-reparse/not-verbatim 全绿）。（去向：none — 类修+实例修，审查：agent — 语义自审）（2026-12-01）｜严重级：P1
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（修 BUG-493 拆掉 `note` 字段、判据不再短路后暴露）。

**症状：** lead 的第 2 轮 claim 复核（W5.1-r2，改稿后 7 条）只重裁了 C2–C7/C10 八条中变化的 7 条，
C1/C9 两条 critical **没有 r2 轮裁决**——lead 用 schema 外 `note` 字段记「C1/C8/C9 沿用 r1 结论」
（该字段已随 BUG-493 实例修删除，顺带暴露本缺口）。verdict-audit 覆盖门判：

```text
node checks/run-gates/verdict-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick
  [coverage-gap] C1（critical）在最新一轮 r2 没有裁决
  [coverage-gap] C9（critical）在最新一轮 r2 没有裁决
```

该红阻断 run-accept（claim policy = full）。

## 分诊与授权

- 严重级：P1 — 阻断本场交付；且「最新一轮必须覆盖全部 critical」是防旧裁决充数的信任面。
- 表面 / 边界：run 编排（lead 批次范围）+ verdict-audit 覆盖门 / 真实 run bundle × 机械门。
- DSH 不变量：fail-loud（门如实红）。
- 触及面：a) **run 侧原位修** = 补派一批 critic 裁 C1/C9 并入 verdicts-r2.json（模型动作，
  操作侧不可代写——裁决必须出自真实 critic child）；b) **pack 侧类修候选** = synthesis §5 只写
  「每批 3–5 条、串行、合写同轮」，没有「**每轮覆盖全部 critical，未变更的 claim 也要随轮重裁**」
  这句——轮次覆盖合同目前只住审计侧（verdict-audit-core：「只看最新一轮，旧轮是历史不拿来
  充数」）。类修触 pack 公共行为 → 随 W3 拍板批。
- 授权：类修触 pack 公共行为，本轮用户直派「把活跃缺陷全部修好」= 该范围内的类修授权；实例修仍属
  run 侧动作（向 lead 发指令 / 作答），不是操作侧可代笔的。

## 复现

复现状态：稳定 — 同一条 verdict-audit 命令稳定红两条；claims.json 标 C1/C9 critical。

## 根因（假设 → 已证）

「轮 = 全量 critical 重裁」的合同只住审计侧；模型可见面（synthesis §5）只讲批次形态与串行，
没讲轮覆盖范围——lead 按工程直觉只重裁变化项，还发明 `note` 字段记录沿用意图（schema 无此
形态，BUG-493 已收）。与 BUG-492/493/497 同场第四发：**合同只在一侧存在**。

## 牵出的失败类

- 同机制第 N 次：模型可见面缺合同句（类 B，本仓第 4 例同场）。
- 处置：实例修（真实重裁）+ 类修候选（synthesis §5 补轮覆盖句）随 W3 批。

## 实测结论（2026-12-01，代理驱动尝试）

按用户放行尝试代理驱动（`run-kickoff --session --prompt`）：注入指令原文被工具写成一条 HITL2
「决策行」并落 §Decisions，但**会话日志没有任何新事件**（无 user/message、无 turn/start）——HITL2 是
`timeout: -1` 的开放回合，文本注入只会 splice 进 next-turn、永不消费（run-ops §3）。伪造行已删除复原，
工具侧缺陷另立 [BUG-505](BUG-505-run-kickoff-forges-hitl2-decision-row-when-turn-unwoken.md)。

⟹ **本卡的可执行修复路径只剩一：真浏览器驱动**（`hitl-answer` 形态的浏览器，但此处需要的是
「向 lead 发自由文本」而非「选项作答」）——即用户在 GUI 里发那两句，或操作侧用 cdp-probe 的
`--ask` 在真浏览器里发。前者最省事。

## 下一步（实例修，run 侧）

> 类修已收口（见下 `## 修复落地`）；以下只剩真实 bundle 的实例修，须真实模型动作。

1. **用户在 GUI 对 lead 会话发**（唯一可执行路径——HITL2 卡保持可答，修完直接拍板）：

   > verdict-audit 红两条：C1、C9 是 critical 但在最新一轮 r2 没有裁决（沿用 r1 不算覆盖）。
   > 请补派一批 critic claim 复核（只给 C1、C9 的原句 + 证据路径 + URL，claim-first），
   > 把 child 原文逐字并进 review/verdicts-r2.json 的 batches[]/verdicts[]（raw 逐字、
   > 投影从 raw 重解析），然后重新呈 HITL2。

2. **代理驱动路径已关闭**：BUG-505 修复后 `run-kickoff --session` 对该活等待（`timeout: -1`）在发送前
   拒绝（exit 2、bundle 零改动），文本注入结构上不会被消费——不要再走这条路。

## 修复判据

1. **A · 类修（已满足）**：synthesis §5 写明「最新轮必须覆盖全部 critical claim、未变更的 critical 也要
   随轮重裁、旧轮裁决不得充数」；删除该句 → `template-contract.spec` 的 BUG-504 例红；
2. **B · 实例修（已满足，2026-12-01 23:20）**：`node checks/run-gates/verdict-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick`
   → `PASS（claim 10 / critical 9 / covered 9）`；C1/C9 的 r2 裁决来自真实 critic child `3a74c98d`，`batches[1].raw`
   与该 child 关闭消息逐字相等（`not-verbatim`/`raw-reparse` 均绿）；仅余 `final-missing` warn（HITL2 未拍板、无交付副本，预期态）。

## 修复落地

```json fix-evidence
{
  "changes": [
    "_backlog/_archived/fixed_bugs/BUG-504-r2-claim-round-missing-critical-verdicts.md",
    "packages/deep-research-pack/presets/lead/skills/synthesis/SKILL.md",
    "tests/pack/contract/template-contract.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "node --import tsx/esm --test --test-name-pattern=BUG-504 tests/pack/contract/template-contract.spec.mjs",
    "exit": 1,
    "output": "删 §5 轮覆盖句后 1 红：synthesis §5 轮覆盖句缺席"
  },
  "green": {
    "command": "node --import tsx/esm --test --test-name-pattern=BUG-504 tests/pack/contract/template-contract.spec.mjs",
    "exit": 0,
    "output": "1/1 绿（轮覆盖三段句全在场）"
  },
  "guard": { "path": "tests/pack/contract/template-contract.spec.mjs" }
}
```

**实例修轨迹（操作侧记录，2026-12-01）：** 首次用 `hitl-answer` 试图把修红指令作为 custom 答复送进挂起卡时，
工具在 custom 未进答复批的情况下仍提交了预选推荐项「定稿」，lead 随之进入交付；操作侧随即 `session/cancel`
中止该回合（未 present、未落交付），steer 更正 + 重发恢复指令，lead 删除误记、回滚 run.md/journal、
重派 critic `3a74c98d` 重裁 C1/C9 并重写 verdicts-r2。该误触暴露的工具缺陷已在同批修复：
`hitl-answer` 现在**在提交前**填 custom，填不进去则拒绝提交（exit 3），不再把预选项当答复
（守卫 = `tests/checks/shared/hitl-answer-custom-order.test.mjs`）。

**边界：** 类修证「模型可见面有合同句且删句会红」；实例修证「本 bundle 的 C1/C9 已由真实 critic 重裁且 raw 逐字」。
不证真实 run 的 lead 在更长上下文里一定遵守轮覆盖句（那要新 run 的行为证据；同一模型层面的证据见 BUG-508 复测）。
