---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-501：verdict-audit 的 readiness-unparsed warn 把「声明件 invalid」误诊成「终局判定行不被认」

> 状态：已修 — warn 加 terminalReadable 判据：声明件 invalid 不再误报「终局判定行不被认」；守卫 verdict-audit.spec 误诊例 + 负控，42/42 绿（去向：none — 机械修复，审查：agent）（2026-12-01）
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（readiness.json 带未知键时跑 verdict-audit）。

**症状：** 本场 readiness.json 因未知键被判 invalid（根因见 BUG-492）。verdict-audit 随之打出：

```text
warn [readiness-unparsed] review.md 出现 readiness…PASS，但不是门禁认的终局判定行（末条行首判定行）
——pass 相关检查未做（形状口径 = node-gate readinessOf）
```

但 review.md 的终局判定行**其实是被认的**——`terminalVerdictLine(reviewText)` 实测返回
`{"value":"PASS","line":"## readiness（终局）: PASS"}`。warn 文案指向了错误的根因（判定行
形状），真根因是**结构化声明件 invalid**。排障者会被引去改判定行写法，越改越远。

**机制**（`checks/lib/gates/verdict-audit-core.mjs`）：

```js
readinessPass = readinessOfBundle(bundle).pass   // 声明 invalid → false（不是 null）
const passClaimed = readinessPass !== null ? readinessPass === true : readinessOf(reviewText).pass
// false !== null → 直接取 false，永远不会回退到 reviewText 判定 → 打出「判定行不被认」warn
```

`readinessOfBundle` 的 `{pass:false, source:'invalid'|'mismatch'|…}` 把「声明件坏」压平成 false，
调用方失去「判定行其实可读」的信息，还用 warn 文案断言了相反事实。

## 分诊与授权

- 严重级：P2 — 诊断信息误指根因（fail-loud 诚实性：warn 也是证据面，说错方向就是假证据）。
- 表面 / 边界：run 门判据核（verdict-audit-core）/ 真实 run bundle。
- DSH 不变量：fail-loud 的消息面诚实（门没拦错东西，但把人引向错误修法）。
- 触及面：无（判据核诊断文案 + readinessPass 三态化，P2 修理型自授权范围——本轮未授权修复）。
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 本场 bundle 复跑 verdict-audit 即出该 warn；`terminalVerdictLine` 单测式调用
已证明判定行可读（互为对照）。

## 根因（假设 → 已证）

三态压平：`readinessOfBundle` 只回 boolean `.pass` 丢了 `source`；调用方把 false 当
「判定行不可读」的前提写进 warn 文案。与 BUG-359-363 家族（读失败≠没有）同思想病：
**状态被压平后，消息面只能猜**。

## 牵出的失败类

- 同机制第 N 次：**多态压平成布尔**（历史：BUG-358/359/360 读失败三态化是同一课）。
- 处置：类修——`readinessPass` 通道改传 `{pass, source}` 或至少把 warn 拆成
  「声明件 invalid」与「判定行不识别」两条互斥消息。

## 下一步

1. 修法：readinessOfBundle 的 source 随行；warn 按 source 分流（invalid → 指向声明件）；
2. 修复判据：本场景 warn 文案指向 readiness.json（与 BUG-492 修复合流）；判据核负例同 diff。

## 修复判据

- 报告例（已满足）：声明 invalid（readinessPass=false）但终局行可读 → 不再打 readiness-unparsed；
  终局行确实读不出 → 仍打（spec 两例 + 42/42 绿）；本场 warn 消失；
- 负控：删 terminalReadable 判据 → 误诊例回红。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-501-verdict-audit-readiness-warn-misdiagnoses-invalid-declaration.md",
    "checks/lib/gates/verdict-audit-core.mjs",
    "tests/run/gates/verdict-audit.spec.mjs"
  ],
  "red": {
    "command": "node checks/run-gates/verdict-audit.mjs research-workspace/drt_gaming-gpu-flagship-pick",
    "exit": 1,
    "output": "warn [readiness-unparsed] review.md 出现 readiness…PASS，但不是门禁认的终局判定行——而 terminalVerdictLine 实测识别该行（误诊实跑）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx esm --test tests/run/gates/verdict-audit.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/verdict-audit.spec.mjs"
  }
}
```

- 修法：warn 条件加 `terminalReadable`（终局判定行可读时不 warn）——声明件 invalid 的错归 node-gate 门②，
  不再引向判定行写法；spec 增 BUG-501 误诊例 + 负控（判定行确实读不出 → 仍 warn）。
- 修复后实跑：verdict-audit.spec 42/42 绿；本场 warn 消失（readiness 声明件已由 BUG-492 实例修转正）。
