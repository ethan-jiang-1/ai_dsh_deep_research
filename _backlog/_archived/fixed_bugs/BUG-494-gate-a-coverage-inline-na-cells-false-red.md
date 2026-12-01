---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-494：门A 覆盖表不认内联「n/a：理由」格——合规形态被误判「无法核」假红

> 状态：已修 — review-contract 格子判据放行内联「n/a：理由」格；本场门A 三格不再误报；守卫 review-contract.spec 增实场形态用例（去向：none — 类修，审查：agent — 真违约用例仍红）（2026-12-01）
> 发现于：真实 run `drt_gaming-gpu-flagship-pick` 的 review.md 覆盖表（第 413 行节「六、覆盖表」）。

**症状：** 覆盖表把「本 topic 未选该 lens」写成内联格文本 `n/a：T1 lenses=[practitioner, quant]，未选
official`（带理由、非静默空格；表内脚注另声明「静默空格：0」）。门A 的格子判据
（`checks/lib/gates/review-contract.mjs`）只给**空格 / 以 `—` 开头的格**留了
「行内须有 gap/n-a 解释」的逃生口；**有内容的 n/a 文本格**落到「须有 N 卡计数或 evidence/
引用」分支 → 三个合规格（T1/official、T1/adversarial、T3/official）全被误判
「既无『N 卡』计数也无 evidence 引用（无法核）」。

**机械红证（已跑）：**

```text
node checks/run-gates/node-gate.mjs research-workspace/drt_gaming-gpu-flagship-pick
  A T1/official 的格既无「N 卡」计数也无 evidence 引用（无法核）；T1/adversarial …；T3/official …
（盘上事实：三个格均为「n/a：<理由>」带理由形态，非静默——手册契约「无卡也无 gap/n-a = FAIL」的反面即合规）
```

## 分诊与授权

- 严重级：P2 — 假红污染交付判据链（操作侧须逐格人工复核才知道是误报），但另有真违约时不会漏。
- 表面 / 边界：run 门判据核（review-contract）/ 真实 run bundle × 机械门（假红方向）。
- DSH 不变量：诚实判据（门对「读不出」如实红——但把可读出的合规形态归为读不出，属判据窄）。
- 触及面：门禁与验收合同（review-contract 判据加宽须先红后绿走 writing-a-gate）→ 修复走等人拍板。
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 同一条 node-gate 命令对盘上 bundle 稳定红三格；判据行 =
`review-contract.mjs` 的 `cell === '' || /^[—-]/.test(cell)` 逃生口不含「n/a 文本格」分支。

## 根因（假设 → 已证）

判据逃生口只建模了「空格 + 行内注」一种合规写法，而手册契约（「覆盖表无静默空格（无卡也无
gap/n-a = FAIL）」）并不规定 n/a 必须写在格内还是行内。critic 写了格内 n/a——合规、可读、
非静默，判据不认。与 BUG-487（跨行 xcheck 卡独占计数）、BUG-464（表首列当轮 CRITICAL 节）
同族：review-contract 家族反复在「合法变体形态」上假红。

## 牵出的失败类

- 同机制第 N 次：**review-contract 形态窄判据**（历史：046/464/467/487…）——本卡再添一形态。
- 处置：类修（判据加宽 + 负例先红）或技能钉死唯一写法（critic 技能只写「静默空格=FAIL」
  未规定 n/a 落格形态）——两向选一，修复时就近定。

## 下一步

1. 定修向：a) 判据加宽——含 `n/a|不适用` 前缀的格直接放行（先红：本卡三格注入负例）；
   b) 或 critic 技能钉死「n/a 只写行内注，格留空/—」。倾向 a)（不强迫人迁就判据）。
2. 修复判据：本场门A 对三个 n/a 格转绿 + review-contract 负例（改夹具看红）+ 既有违约仍红。

## 修复判据

- 报告例（已满足）：本场门A 对三个内联 n/a 格不再判「无法核」（同一条 node-gate 复跑，A 行明细只剩
  final/v1 拍板后生成物缺席）；review-contract.spec 增 BUG-494 形态用例全绿；
- 负控：空/— 格无 gap/n-a 解释仍红（既有用例），内联 n/a 放行不吞真空格。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-494-gate-a-coverage-inline-na-cells-false-red.md",
    "checks/lib/gates/review-contract.mjs",
    "tests/run/gates/review-contract.spec.mjs"
  ],
  "red": {
    "command": "node checks/run-gates/node-gate.mjs research-workspace/drt_gaming-gpu-flagship-pick",
    "exit": 1,
    "output": "A T1/official 的格既无「N 卡」计数也无 evidence 引用（无法核）；T1/adversarial …；T3/official …（修复前实跑）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/run/gates/review-contract.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/review-contract.spec.mjs"
  }
}
```

- 修法：review-contract 的格子判据加内联 n/a 放行分支（`/^(?:n\/a|不适用)/`）——带理由的 n/a 文本格
  与「空格 + 行内注」同义；spec 增 BUG-494 实场形态用例（内联 n/a 格 → 不判无法核）。
- 修复后实跑：node-gate 门A 对同一 bundle 不再列三个 n/a 格（门A 剩余红 = final/v1 拍板后生成物缺席，
  拍板前预期态）；review-contract.spec 14/14 绿。
