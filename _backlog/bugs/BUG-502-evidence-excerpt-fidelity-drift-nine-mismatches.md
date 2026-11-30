---
status: 排查中
severity: P2
opened: 2026-12-01
---

# BUG-502：证据卡摘录保真漂移——evidence-audit 报 9/699 摘录与来源不符（MAJOR 9）

> 状态：排查中 — 机械审计证据在手；修复未授权（本轮指令 = 报卡）｜严重级：P2
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（65 张证据卡、699 处摘录回溯）。

**症状：** evidence-audit（只读）报：摘录回溯 **676/699**，其中复合 14、**不符 9**——9 处证据卡
`原文摘录` 与实际抓取的来源文本不一致（MAJOR 级，非 CRITICAL：来源 URL 真实、抓取真发生，
但摘录的字面与来源正文有出入）。CRITICAL = 0，交付链未断。

**机械红证（已跑）：**

```text
node checks/run-gates/evidence-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick
  evidence-audit: 65 份证据 · URL 溯源 68/68 · source_url 真抓过 65（未抓 0）· 摘录回溯 676/699（复合 14 / 不符 9）· final 链 122/122
  发现：CRITICAL 0 · MAJOR 9 · INFO 301
```

## 分诊与授权

- 严重级：P2 — 摘录是证据卡的可信字面（「逐字摘录」纪律），9 处不符 = analyst 转写漂移；
  但 URL 与抓取链真实，属质量漂移不是伪造链（CRITICAL 区分是对的）。
- 表面 / 边界：run bundle（evidence 卡）/ 真实 run bundle × 机械审计。
- DSH 不变量：fail-loud（审计如实分级）。
- 触及面：无（run 侧逐卡修摘录即归零；若查出发自技能文本的转写诱导则触 pack 面，待排查）。
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 同一条 evidence-audit 命令稳定报 MAJOR 9；九处不符的逐条清单用 `--write`
落 audit.md 后可逐卡定位（本轮只读未落盘）。

## 根因（假设 → 待证）

三种候选：a) analyst 手改摘录求「通顺」（转写漂移——手册明令摘录逐字，执行漂移）；
b) 抓取时点差异（页面对比基线 vs 卡片落盘时点）；c) 复合摘录拼接处的标点/省略处理。
待 evidence-audit --write 的逐条定位分型。

## 牵出的失败类

- 同机制第 N 次：证据面保真漂移（历史：BUG-466 web_fetch spill / 行内噪音剥离、BUG-148 短引文
  不审计——审计面一直在收窄漏报；本卡是**模型面**的新一笔存量）。
- 处置：先逐条分型（9 处不多），再定是不是类（若 9 处全是一种转写手癖，值得在 analyst 技能
  或摘录模板加一行硬纪律）。

## 下一步

1. `evidence-audit --write` 落 audit.md 逐条定位 9 处不符的分型；
2. 修复判据：9 处摘录按来源逐字修回（复跑 MAJOR 归零）；类修与否按分型结果另议。
