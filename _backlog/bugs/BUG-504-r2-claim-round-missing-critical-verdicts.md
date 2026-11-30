---
status: 排查中
severity: P1
opened: 2026-12-01
---

# BUG-504：r2 轮 claim 复核只覆盖改稿 claim——C1/C9 两条 critical 缺最新轮裁决，verdict-audit 覆盖门红

> 状态：排查中 — 修复动作须真实 critic 裁决（操作侧不可代写）；文本注入处方在活等待形态下已实证不可行（见下），只剩浏览器一条路｜严重级：P1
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
- 授权：run 侧修复动作 = 向在飞 lead 会话注入续跑指令（等价用户手打一句）；是否由代理驱动请
  用户拍板（见 ## 下一步 处方）。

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

## 下一步（run 侧原位修处方）

1. **用户在 GUI 对 lead 会话发**（推荐——HITL2 卡保持可答，修完直接拍板）：

   > verdict-audit 红两条：C1、C9 是 critical 但在最新一轮 r2 没有裁决（沿用 r1 不算覆盖）。
   > 请补派一批 critic claim 复核（只给 C1、C9 的原句 + 证据路径 + URL，claim-first），
   > 把 child 原文逐字并进 review/verdicts-r2.json 的 batches[]/verdicts[]（raw 逐字、
   > 投影从 raw 重解析），然后重新呈 HITL2。

2. **或授权代理驱动**：`node --import tsx/esm tools/channel/run-kickoff.mjs --port 3083 --token
   <横幅 token> --session session-71b2cce3-d57e-494f-8c1d-d6f36c8f0977 --prompt '<同上指令>'`
   （续跑模式自带送达对账；修完 verdict-audit 复跑转绿即证）。

修复判据（供翻修复就绪时写就）：coverage-gap 两条转绿 + C1/C9 的 r2 裁决出自真实 critic child
（raw 与该 child 正文逐字相等）。
