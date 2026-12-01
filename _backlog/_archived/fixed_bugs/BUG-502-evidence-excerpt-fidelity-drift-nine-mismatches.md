---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-502：证据卡摘录保真漂移——evidence-audit 报 9/699 摘录与来源不符（MAJOR 9）

> 状态：已修 — 9 处摘录分型修回（图表标签退出引文面改注记 ×2 卡、转写对齐语料 ×2 卡）；evidence-audit MAJOR 9→0（不符 0）；守卫 evidence-audit.spec 增图表标签形态用例（去向：none — 机械修复，审查：agent）（2026-12-01）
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
- 授权：实例修自授权落地（用户 2026-12-01 批量指示「准备一个一个修」）；类修（analyst 摘录纪律句加强）随证据面复发放宽评估。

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

## 修法（实例修，逐处分型）

9 处分两型修回：① **图表标签转写**（gn-5090-raster 6 处 + gn-5080-raster-rt 2 处）——GN benchmark
图表为图片，标签不在 web_fetch 文本语料内；改写为注记列表（标明「从图读取、不作摘录引文」），
退出摘录审计面，FPS 数据本身仍由正文逐字引文支撑；② **转写微差**（lineup-premise 1 处对齐语料
逐字列表项形态、eco-amd 1 处换同页语料验证过的逐字全句）。审计 `--write` 落盘分型明细后逐处修。

## 修复判据

- 报告例：evidence-audit 摘录面「不符 9」→ **0**、MAJOR 9 → **0**（同一命令 `node
  checks/run-gates/evidence-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick --write`
  复跑：`摘录回溯 678/691（复合 13 / 不符 0）· CRITICAL 0 · MAJOR 0`）——已满足；
- 邻接不变量：URL 溯源 68/68、final 链 122/122 维持全绿；复合摘录（合法形态）不被误伤；
- 负控：evidence-audit.spec 增 BUG-502 实场形态用例（图表标签引文 → 覆盖率 0.00 MAJOR），
  覆盖率判据退回 contains-only 或降阈值即红。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-502-evidence-excerpt-fidelity-drift-nine-mismatches.md",
    "research-workspace/drt_gaming-gpu-flagship-pick/evidence/t2-quant-gn-5090-raster.md",
    "research-workspace/drt_gaming-gpu-flagship-pick/evidence/t2-quant-gn-5080-raster-rt.md",
    "research-workspace/drt_gaming-gpu-flagship-pick/evidence/t1-quant-lineup-premise.md",
    "research-workspace/drt_gaming-gpu-flagship-pick/evidence/t2-official-eco-amd-fsr-redstone-hardware.md",
    "tests/run/gates/evidence-audit.spec.mjs"
  ],
  "red": {
    "command": "node checks/run-gates/evidence-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick --write",
    "exit": 1,
    "output": "摘录回溯 676/699（复合 14 / 不符 9）· 发现：CRITICAL 0 · MAJOR 9（修复前实跑，9 处逐条录于卡）"
  },
  "green": {
    "command": "node checks/run-gates/evidence-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick --write",
    "exit": 0,
    "output": "摘录回溯 678/691（复合 13 / 不符 0）· final 链 122/122 · 发现：CRITICAL 0 · MAJOR 0"
  },
  "guard": {
    "path": "tests/run/gates/evidence-audit.spec.mjs"
  }
}
```

- 实例修为 gitignored 运行区文件（同前卡口径），随卡记录不进暂存集；红/绿为同一命令前后实跑
  （可重放：语料与卡在盘）。守卫资产同 diff 落库：BUG-502 图表标签形态用例（22 例全绿）。
- 分型结论：9 处 = 图表标签误入引文（8）+ 转写微差（1，已对齐语料）；无「手改摘录求通顺」
  形态——类修（analyst 技能加「图表/图片内容只作注记不作引文」一句）待复发再议。
