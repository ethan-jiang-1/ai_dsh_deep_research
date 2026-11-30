---
status: 排查中
severity: P1
opened: 2026-12-01
---

# BUG-493：lead 汇编 verdicts-r1.json 改写 critic 裁决原文（raw 重排 + 投影缩写改写）

> 状态：排查中 — 双机械红证在手；修复未授权（本轮指令 = 报卡）｜严重级：P1
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（lead 会话汇编两批 claim 复核裁决）。

**症状：** `review/verdicts-r1.json` 有两层事实彼此不一致，且都与 critic 子会话的真实输出不一致：

1. **raw 非逐字**：critic r2 子会话（`6365a774`）末条输出是 **4978 字多行 pretty JSON**；落盘的
   `batches[1].raw` 是 **2346 字单行紧凑 JSON**——lead 做了 `JSON.parse → JSON.stringify` 重排，
   不是「原文落盘」。
2. **投影改写**：`verdicts[]` 与 raw 重解析逐字段不一致（C6–C10 五条全中）——
   `reason` 被缩写改写（critic 原文「数值链可核（4K PT 13GB、叠 6×FG 到 14GB…」→ 落盘
   「数值链成立；『最重组合』越界为单作。」）；
   C10 `quote` 被加省略号截断（原文逐字引文 → 「in Ultra HD sind es 3 Prozent … Mit Raytracing …」）；
   `rechecked_urls` 从两条丢成一条。

**机械红证（已跑）：**

```text
node checks/run-gates/verdict-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick
  [raw-reparse] verdicts-r1.json：C6…C10 的解析投影与 raw 原文不一致——手改解析面即红
  [not-verbatim] verdicts-r1.json：batches[1].raw 与该会话第 1 条起的助手正文都不逐字相等——裁决必须原文落盘
```

## 分诊与授权

- 严重级：P1 — 裁决完整性：下游（cockpit / 审计 / 复盘）读 `verdicts[]`，读到的是被 lead
  加工过的 critic 意见；「claim 复核独立于 lead 叙事」的设计意图被汇编环节破坏。
- 表面 / 边界：run bundle（verdicts-r1.json）+ child 会话语料 / 真实 run bundle × 机械审计。
- DSH 不变量：fail-loud（verdict-audit 双红如实咬住——审计面是对的；漂移在汇编写盘）。
- 触及面：pack 公共行为（synthesis 技能 §5 只规定「合写进同一个 verdicts-r1.json 的 batches[]
  与 verdicts[]」的形态，**没有「raw 逐字复制、投影 = raw 重解析、不改一字」的纪律**）。
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 同一条 verdict-audit 命令对盘上 bundle 红；逐字差异已三例点录（reason /
quote / rechecked_urls），child 原文在 `runtime/harness-home/sessions/--…--/6365a774-…`。

## 根因（假设 → 待证）

「汇总原文进 `review/verdicts-r<N>.json`」的「汇总」被模型理解为「整理加工」：重排 JSON、
把 reason 压成一句、把长引文截成带省略号的短引文。待证伪：a) synthesis §5 缺逐字纪律句
（最可能——技能只写了形态不写保真）；b) 即使写了也需机械面（verdict-audit 已是事后咬合，
写时无拦截）。

## 牵出的失败类

- 同机制第 N 次：**契约形状/保真漂移**——与 BUG-492（readiness 自创键）、BUG-496（deviations
  闭集外）同场三发，同一类：模型可见面的形状契约缺「逐字/闭集」硬纪律与写时校验。
- 处置：实例修（run 侧按 child 原文重落 raw 与投影）+ 类修候选（synthesis §5 补逐字纪律；
  是否加写护栏另议）。

## 下一步

1. run 侧修复：从 critic 子会话原文逐字重落 `batches[].raw`；`verdicts[]` 用 raw 重解析生成
   （复跑 verdict-audit 转绿即证）；
2. 类修：synthesis §5 补「raw = child 输出逐字复制（含换行）；verdicts[] = raw 的机械重解析，
   不改一字」；
3. 修复判据（供翻修复就绪时写就）：本场 verdict-audit 转绿 + 新一轮 run 汇编零改写。
