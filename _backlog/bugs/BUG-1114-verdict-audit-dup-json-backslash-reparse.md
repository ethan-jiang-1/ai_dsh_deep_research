---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1114：verdict-audit-core 裸 JSON.parse、claim.evidence 漏防反斜杠与 symlink、raw-reparse 放行重复 ID 与额外撤回字段

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.02 / Ch.07 裁决审计门禁反审。

## 症状

`parseJson`/`parseRawVerdicts` 使用裸 `JSON.parse` 放行重复键；`claim.evidence` 检查漏防 `..\question.md`/`C:\secret.md` 与 symlink；`raw-reparse` 放行重复 `claim_id` 且 `projectVerdict` 剥除了额外撤回/保留说明字段。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：run-gates（checks/lib/gates/verdict-audit-core.ts:146-147,160,362,374,463,569,582） / ② 行为
- DSH 不变量：fail-loud — 裁决审计不得放行歧义 JSON、越界路径或隐式撤回字段
- 触及面：门禁与验收合同
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：未复用 `parseStrictJson` 与 `resolveContainedPath`；`raw-reparse` 未判重复 `claim_id` 及未知保留/撤回键。

## 牵出的失败类

同机制第 2 次｜处置：类修。

## 修法

统一接入 `parseStrictJson` 与 `resolveContainedPath`；拒绝重复 `claim_id` 并对 `raw` 中关键未投影字段（如 `caveat`/`retracted`）做告警/拒绝。

## 修复判据

- 重复键 verdict、`..\` 证据路径、重复 `claim_id` 均使 `verdict-audit` 报红。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/verdict-audit-core.ts",
    "tests/run/gates/verdict-audit.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1114\" tests/run/gates/verdict-audit.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-1114：反斜杠越界 evidence 路径必须报红"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1114\" tests/run/gates/verdict-audit.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/verdict-audit.spec.ts"
  }
}
```
