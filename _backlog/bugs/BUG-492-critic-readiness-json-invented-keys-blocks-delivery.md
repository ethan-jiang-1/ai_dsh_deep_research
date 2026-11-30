---
status: 排查中
severity: P1
opened: 2026-12-01
---

# BUG-492：critic 终局声明 readiness.json 自创 5 键，门②判 invalid 阻断本场交付

> 状态：排查中 — 症状与机械红证在手；修复未授权（本轮指令 = 报卡）｜严重级：P1
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（critic 子会话 `8d60172b`，W6.1-r3 终轮）。

**症状：** 终轮 critic 写的 `review/readiness.json` 在契约五键（version / readiness / conditional /
round / at / counts）之外自创 5 个键：`critical` / `major` / `coverage_ok` / `claims_ok` /
`reviewed_at`。node-gate 门②按 D51「未知键 = 不合法」判 **invalid**（fail-closed），本场 HITL2
拍板前的机械门因此全链红——run 卡在交付审阅点。

**机械红证（已跑）：**

```text
node checks/run-gates/node-gate.mjs research-workspace/drt_gaming-gpu-flagship-pick
  ② review/readiness.json 不合法：未知键 critical；未知键 major；未知键 coverage_ok；未知键 claims_ok；未知键 reviewed_at
```

## 分诊与授权

- 严重级：P1 — 阻断本场交付（门②红 → 拍板前机械门不过）；且 readiness 声明是交付判据链的锚。
- 表面 / 边界：run bundle（critic 产物）+ 结构化声明面 / 真实 run bundle × 机械门。
- DSH 不变量：fail-loud（门②如实红，没有静默放行——门是对的；漂移的是模型写盘）。
- 触及面：pack 公共行为（adversarial-review 技能是否需要更强的机械自检/写护栏）——修复方案若
  动技能文本走等人拍板；run 侧原位修（重写为五键形态）不触面。
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 同一条 node-gate 命令对盘上 bundle 直接红（判据 = `readinessOfBundle`，
键集正本 = adversarial-review SKILL「结构化声明」节的五键契约，技能里白纸黑字写了
「未知键 → 门禁红」，模型仍加了键）。

## 根因（假设 → 待证）

技能已把键集与「未知键红」钉死，模型仍在 counts 之外平铺了 critical/major 明细数组与
coverage_ok/claims_ok 布尔——像是把 review.md 的清单内容顺手镜像进声明件。待证伪：
a) 技能的 json 示例过短，模型补全「自认为该有」的核对字段；b) 需要机械面（写后护栏或
child 侧结构校验）而不只是散文。连带：verdict-audit 的 readiness-unparsed warn 在此场景
误诊（见 BUG-501），排障时被引向「判定行形状」歧途。

## 牵出的失败类

- 同机制第 N 次：**契约形状漂移（skill 钉死后仍漂移）**——与 BUG-493（verdicts 汇编改写）、
  BUG-496（deviations 闭集外）同场三发，指向「形状契约缺写时机械校验」这一类。
- 处置：实例修先行（run 侧五键重写），类修（critic 产物写护栏）待排查收敛后另议。

## 下一步

1. run 侧修复：按技能五键契约重写 readiness.json（操作侧或续跑 lead 均可，机械门复跑转绿即证）；
2. 类修评估：critic 写 readiness.json / verdicts 落盘是否值得挂 `src/guards` 写后校验（触 pack
   公共行为面，等人拍板）；
3. 修复判据（供翻修复就绪时写就）：本场门②转绿 + 新一轮 run 的 readiness.json 五键零漂移。
