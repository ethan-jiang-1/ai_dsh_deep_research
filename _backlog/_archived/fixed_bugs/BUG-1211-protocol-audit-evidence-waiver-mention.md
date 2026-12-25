---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1211：protocol-audit 的 evidence_threshold 豁免仍被普通提及带过（仅引用/不允许豁免/禁止对…豁免）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 prose-contract 变异（protocol-audit-core 直调，Node v24.23.0）

## 症状
`deviations[].why = "仅引用 evidence/e1.md"`（BUG-1182 卡判据点名）、`"不允许豁免 evidence/e1.md"`、`"禁止对 evidence/e1.md 豁免"` 时 quality-D critical 卡仍被降为 `warning:evidence-threshold`（只有紧邻的「禁止豁免 e1」等能拦）。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / pure（checks/lib/gates/protocol-audit-core.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — evidence_threshold 策略
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-r7-audit — 同源：豁免文本判定（承接 BUG-1182）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：gate / pure（checks/lib/gates/protocol-audit-core.ts）
```
node --import tsx/esm runtime/bughunt8/round7-audit/repro.mts
"仅引用 evidence/e1.md" => warning:evidence-threshold
"不允许豁免 evidence/e1.md" => warning:evidence-threshold
```

## 根因（假设 → 已证）
`checks/lib/gates/protocol-audit-core.ts:692-706` 的 isNegatedWaiverContext 只否定「否定词 + 可选豁免」紧跟 token 的局部形态；`hasToken` 的 token 扫描也基于自由行的模糊出现。该修复本质是自由散文 blocklist，自然变体全逃。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1182）｜处置：类修 — 不要从散文推断豁免；要求结构化豁免字段/显式白名单格式

## 修法
只接受明确的机器可读豁免（例如 deviation 字段带豁免列表/固定格式的 "豁免 e1"），其余提及一律不降级；或至少对 token 前 20 字内任何否定/限定词都视为未豁免。

## 修复判据
上述三种提及均保持 red；合法显式豁免仍降 warning；无关文本提到卡号不触发；否定词变体（两岸/英文 not waive）至少同判。

## 修复关联
none — 机械/局部修复（round8-wave2）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/protocol-audit-core.ts",
    "tests/contracts/round8-wave2.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 10 failed (10)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave2.spec.ts"
  }
}
```
