---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1112：第 5 轮跨工作区漏修 + approvalLabelOf 将「定稿吗？/是否定稿/待定稿/finalize?」误判为批准定稿

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.05 门禁反常探针（跨工作区重放 + 疑问/暂缓句矩阵）。

## 症状

除 `node-gate-core.ts:36` 外，`presentedInLogs`/`hitl2ReplyInLogs`/`hitl2RowGate`/`presentGate`/`silent-zone-core:342`/`hitlAskGate`/`verdict-audit:198` 均未传/未核 `workspaceRoot`；`approvalLabelOf` 对 `"定稿吗？"`、`"是否定稿"`、`"待定稿"`、`"定稿暂缓"`、`"finalize?"`、`"finalize later"` 返回批准，却因 `no` 缺 `\b` 误拒 `"note: finalize"`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：run-gates（node-gate-session-gates.ts:286,423,455,514,530,682,743 · silent-zone-core.ts:342 · verdict-audit.ts:198-206） / ② 行为
- DSH 不变量：fail-loud — 交付/审阅门禁不得跨工作区借用见证或把疑问/暂缓当批准
- 触及面：门禁与验收合同
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：调用链未透传 `workspaceRoot`；`approvalLabelOf` 缺失疑问/待议/暂缓拒绝与单词边界 `\b`。

## 牵出的失败类

同机制第 3 次（BUG-1058/1059 残留）｜处置：类修。

## 修法

所有 `scanWitnessLogs` / owner 校验强制携带并比对 `workspaceRoot`；`approvalLabelOf` 拒收疑问句（`吗/是否/?/？`）与暂缓词（`待/暂缓/稍后/later`）并为英文否定词补 `\b`。

## 修复判据

- 跨工作区同 slug 会话不可充当见证；`"定稿吗？"`/`"待定稿"`/`"finalize?"` 均返回 `null`；`"note: finalize"` 不被 `no` 误杀。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/node-gate-session-gates.ts",
    "tests/run/gates/node-gate-witness.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1112\" tests/run/gates/node-gate-witness.spec.ts",
    "exit": 1,
    "output": "approvalLabelOf accepted question/defer labels and rejected note: finalize"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1112\" tests/run/gates/node-gate-witness.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/node-gate-witness.spec.ts"
  }
}
```
