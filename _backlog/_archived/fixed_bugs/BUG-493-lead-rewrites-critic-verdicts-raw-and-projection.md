---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-493：lead 汇编 verdicts-r1.json 改写 critic 裁决原文（raw 重排 + 投影缩写改写）

> 状态：已修 — 两轮 verdicts 按 child 终文逐字重建（r2 围栏原样保留），verdicts[] 从 raw 机械派生，schema 外 note 字段删除；raw-reparse/not-verbatim 全清；守卫 verdict-audit.spec 增三向漂移用例。C1/C9 轮覆盖缺口已拆 BUG-504（去向：none — 机械修复，审查：agent）（2026-12-01）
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
- 授权：实例修自授权（P1 修理型；用户 2026-12-01 批量指示「准备一个一个修」）；类修（synthesis §5 逐字纪律句）随 W3 拍板批。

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

## 修法（实例修）

两轮同病（r2 在拆掉 schema 外 `note` 字段、判据不再短路后暴露同款 raw 重排 + 投影改写）：按
child 会话终文**逐字**重落 `batches[].raw`（r2 原文带 ```json 围栏，逐字保留、解析剥一层——
审计 FENCE_RE 口径）；`verdicts[]` 从 raw 重解析机械派生（六字段投影 + batch 注记），
不再手改一字。r2 的 schema 外顶层 `note` 字段（记录「C1/C9 沿用 r1」的意图——schema 无此
形态）一并删除；其内容是过程语境，正路是 journal/review.md 叙述。

## 修复判据

- 报告例：verdict-audit 的 `raw-reparse`（r1 C6–C10 + r2 C2–C7/C10）与 `not-verbatim`
  （r1 batch[1] + r2 batch[0]）全清——同一命令复跑，仅剩 C1/C9 coverage-gap（= BUG-504，
  机制已拆卡）与 final-missing warn（拍板前预期态）；
- 负控：verdict-audit 判据核的 raw-reparse/not-verbatim 负例在库（verdict-audit.spec），
  手改投影即红——本次修复即靠它咬出 r2 暗病（note 字段曾使形状检查短路、遮住深检）。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-493-lead-rewrites-critic-verdicts-raw-and-projection.md",
    "research-workspace/drt_gaming-gpu-flagship-pick/review/verdicts-r1.json",
    "research-workspace/drt_gaming-gpu-flagship-pick/review/verdicts-r2.json",
    "tests/run/gates/verdict-audit.spec.mjs"
  ],
  "red": {
    "command": "node checks/run-gates/verdict-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick",
    "exit": 1,
    "output": "[raw-reparse] verdicts-r1.json：C6…C10 的解析投影与 raw 原文不一致；[not-verbatim] verdicts-r1.json：batches[1].raw 与该会话第 1 条起的助手正文都不逐字相等（修复前实跑；修复后 raw-reparse/not-verbatim 全清）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/run/gates/verdict-audit.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/verdict-audit.spec.mjs"
  }
}
```

- 实例修为 gitignored 运行区文件（同 BUG-492 口径），随卡记录不进暂存集；红证为修复前实跑。
  守卫资产同 diff 落库：verdict-audit.spec 增 BUG-493 实场形态用例（单行重排 raw → not-verbatim
  + 投影缩写 reason → raw-reparse 双红）。整链 verdict-audit 复跑仅剩 C1/C9 coverage-gap
  （→ BUG-504，独立机制已拆卡）与 final-missing warn（拍板前预期态）。
- 修复中发现并拆卡：r2 覆盖缺口（C1/C9 critical 缺最新轮裁决 + `note` 字段所记「沿用 r1」
  意图为 schema 外形态）→ BUG-504；「每轮全部 critical 重新裁决」的合同只住审计侧
  （verdict-audit-core：只看最新一轮、旧轮不充数），模型可见面（synthesis §5）无此句——
  类修随 W3 拍板批。
