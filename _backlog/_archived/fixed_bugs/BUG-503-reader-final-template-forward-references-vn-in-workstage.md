---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-503：reader-final 首段模板让 pre-拍板 工作稿前指 final/vN.md——终稿页签出现悬空 canonical 指针

> 状态：已修 — reader-final §11 首段拆两时点（工作稿 final.md / 交付件 final/vN.md）；守卫 template-contract.spec 钉两形态（去向：none — 类修，审查：agent）（2026-12-01）
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（HITL2 前 lead 写 `final/readable.md`）。

**症状：** lead 在 HITL2 拍板**前**写的工作稿 `final/readable.md`，首段照技能模板落成：

```text
> 读者版 · 对应 canonical: final/v1.md · 以 canonical 为准。
```

此刻 `final/v1.md` 尚不存在（版本副本按合同在**拍板后**才落盘）——终稿页签在审阅期显示一个
指向缺席文件的 canonical 指针；若用户拍「补研究」，版本走向还可能变。技能
（reader-final SKILL §11）原文：

```text
11. **首段**固定写：`> 读者版 · 对应 canonical: final/vN.md · 以 canonical 为准。`
```

它没有区分**两个产物两个时点**（同技能 §「两个产物」自己写了：pre-HITL2 的工作稿
`final/readable.md` vs 拍板后的交付件 `final/readable-vN.md`）——工作稿阶段 canonical 是
`final.md`，vN 前指只对交付件成立。

## 分诊与授权

- 严重级：P2 — 审阅期观察面的小误导（悬空指针），交付时点自愈；但每个 run 的审阅期都会
  稳定出现，且是技能文本自歧义（模型完全照抄）。
- 表面 / 边界：pack 技能文本 + run 产物 / 真实 run bundle。
- DSH 不变量：不适用。
- 触及面：pack 公共行为（改 reader-final §11 一行，模板区分工作稿/交付件两种首段）→
  修复走等人拍板。
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 盘上 `final/readable.md` 首行即该前指（HITL2 ask 发出时 final/ 仅
readable.md 在场）；技能 §11 原文已录。

## 根因（假设 → 已证）

技能 §11 的首段模板只写了 vN 形态，与 §「两个产物」的时点区分脱钩——模型可见面内部自相
矛盾（产物定义分两个时点，首段模板只有一个）。

## 牵出的失败类

- 同机制第 N 次：技能文本内部自矛盾（与 BUG-495 模板列名同族——模板面给了与合同相反的
  字面提示）。
- 处置：类修评估可与 BUG-495/496 合批（模板/技能的字面口径清理轮）。

## 下一步

1. 修法：§11 拆两行——工作稿首段 `对应 canonical: final.md`；交付件（readable-vN）首段
   `对应 canonical: final/vN.md`；run 侧本卡顺手改一行即归位；
2. 修复判据：新 run 审阅期 readable.md 指向 final.md、拍板后 readable-vN 指向 final/vN。

## 修复判据

- 报告例（已满足）：§11 两行形态（工作稿 final.md / 交付件 final/vN.md）由 template-contract 守卫钉住
  （修复前新用例红 → 修复后绿）；
- 负控：§11 合回单行 → BUG-503 用例回红。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-503-reader-final-template-forward-references-vn-in-workstage.md",
    "packages/deep-research-pack/presets/lead/skills/reader-final/SKILL.md",
    "tests/pack/contract/template-contract.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx esm --test tests/pack/contract/template-contract.spec.mjs",
    "exit": 1,
    "output": "修复前 BUG-503 新用例（§11 两时点形态）红——旧技能只写 vN 单行；同 spec 其余用例绿"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx esm --test tests/pack/contract/template-contract.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/template-contract.spec.mjs"
  }
}
```

- 修法：§11 拆两行——工作稿 `final/readable.md`（HITL2 前）指 `final.md`；交付件 `final/readable-vN.md`
  （拍板后）指 `final/vN.md`；template-contract 增 BUG-503 守卫（两种时点形态各自在文）。
- 修复后实跑：template-contract 13/13 绿；本场 readable.md 首段为旧文案（gitignored 运行区，交付时按
  新版重写——lead 续跑时执行）。
