---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1099：verdicts-r2.json 损坏/截断时 UI 仍显示 r1 绿灯 supported 标签与统计

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.03 双投影失真审计。

## 症状

存在有效 `verdicts-r1.json`（含 `C1: supported`）与损坏 `verdicts-r2.json` 时，`mergeVerdictsDocuments` 在返回 `state: "invalid"` 的同时保留了 `r1` 数据，`ClaimsAuditView` 继续渲染绿灯 `supported` 与计数。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack lib + client（claims-verdicts.ts:165-190,253-260 · ClaimsAuditView.tsx:155-189） / ② 行为
- DSH 不变量：fail-loud — 最新轮裁决损坏时不得拿上一轮绿灯冒充当前结论
- 触及面：驾驶舱投影
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（Track C 实测复现）— `verdictsState: "invalid"` 但 `counts.supported === 1`、`rows[0].status === "supported"`。

## 根因（假设 → 已证）

已证：`joinClaimsVerdicts` 未校验 `verdictsArt.state === "ok"` 即应用 `verdictsArt.value.verdicts`。

## 牵出的失败类

同机制第 2 次（BUG-1040 残留）｜处置：类修。

## 修法

非 `ok` 的高轮次 `verdicts` 必须阻断陈旧轮绿灯投影（或显式标为 `stale/unreadable` 并在统计中置 `unverified`）。

## 修复判据

- `r1` 为 `supported` + `r2` 损坏时，界面不得再渲染绿灯 `supported` 计数与标签。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/claims-verdicts.ts",
    "tests/cockpit/lib/run/claims-verdicts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1099\" tests/cockpit/lib/run/claims-verdicts.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-1099：r2 损坏时不得继续计数 r1 supported 绿灯 (1 !== 0)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1099\" tests/cockpit/lib/run/claims-verdicts.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/claims-verdicts.spec.ts"
  }
}
```
