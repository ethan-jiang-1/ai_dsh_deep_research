---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-492：critic 终局声明 readiness.json 自创 5 键，门②判 invalid 阻断本场交付

> 状态：已修 — readiness.json 按五键契约重写（删 5 个自创键），门② readiness 判据转绿（pass/declaration）；守卫 readiness-declaration.spec 增 BUG-492 实场形态用例（去向：none — 机械修复，审查：agent — 红证为修复前实跑、守卫同 diff）（2026-12-01）
> 类修（写时护栏评估）触 pack 公共行为面 → 随 W3 拍板批另议｜严重级：P1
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
- 授权：实例修自授权（P1 修理型；用户 2026-12-01 批量指示「准备一个一个修」）；类修（pack 面）等人拍板。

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

## 修法（实例修）

按 adversarial-review 技能「结构化声明」节的五键契约重写 `review/readiness.json`：保留
version=2 / readiness=PASS / conditional=false / round=3 / at 原值；counts 只留五项
（critical 0 / major 0 / minor 13 / unverified 0 / rechecked_urls 1）；删 5 个自创键
（`critical[]`/`major[]`/`coverage_ok`/`claims_ok`/`reviewed_at`——清单明细在 review.md 里，
声明件只做机器判据）。操作侧修（lead 在 HITL2 挂起、自己跑不了门；critic 子会话已收束）。

## 修复判据

- 报告例：门②对本 bundle 的 readiness 判据转绿（`readinessOfBundle` source=valid、pass=true、
  与 review.md 终局行同值）——同一命令 `node checks/run-gates/node-gate.mjs
  research-workspace/drt_gaming-gpu-flagship-pick` 复跑，②行从 RED 转 PASS；
- 邻接不变量：门②既有用例（readiness-declaration.spec）不因本修松动（本修不动判据，只修产物）；
- 负控：把任一自创键加回去 → 门②立即回红（键集严格性即负控，判据测试在库）。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-492-critic-readiness-json-invented-keys-blocks-delivery.md",
    "research-workspace/drt_gaming-gpu-flagship-pick/review/readiness.json",
    "tests/run/gates/readiness-declaration.spec.mjs"
  ],
  "red": {
    "command": "node checks/run-gates/node-gate.mjs research-workspace/drt_gaming-gpu-flagship-pick",
    "exit": 1,
    "output": "② review/readiness.json 不合法：未知键 critical；未知键 major；未知键 coverage_ok；未知键 claims_ok；未知键 reviewed_at"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/run/gates/readiness-declaration.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/readiness-declaration.spec.mjs"
  }
}
```

- 实例修（2026-12-01，操作侧）：`review/readiness.json` 重写为五键契约（version=2 /
  readiness=PASS / conditional=false / round=3 / at 原值 + counts 五项 0/0/13/0/1），
  5 个自创键删除；修复对象是 gitignored 运行区文件，随卡记录、不进暂存集（红证为修复前实跑、
  修复后不可重放——守卫资产同 diff 落库：readiness-declaration.spec 增 BUG-492 实场形态用例，
  五键 + 5 自创键 → invalid fail-closed）。
- 修复后实跑：`readinessOfBundle` = `{pass:true, source:"declaration"}`（判据转绿）；
  复跑 node-gate，②行不再报 readiness 不合法——②剩余红 =「present 未声明」＝拍板前
  预期态（run-ops §4：拍板前 ②/④/A/C 红或 N/A 属预期）。修法/判据不动门禁本身。
