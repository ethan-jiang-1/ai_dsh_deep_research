---
status: 已修
severity: P1
opened: 2026-12-23
source: gate
---

# BUG-1182：checkEvidenceThreshold 对 deviations[].why 中的否定句（「禁止豁免 e1」）误降级为 warning

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 Gate 05 否定变异探针（Node v24.23.0 动态复现）

## 症状
当 `deviations` 中 `dimension: "gates.evidence_threshold"` 的 `why` 写明「禁止豁免 e1，仅说明原因」时，`checkEvidenceThreshold` 仍将 `quality: D` 的 critical 卡降级为 `warning`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：run-gates / L0
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-gate-false-green；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：run-gates / L0
```ts
checkEvidenceThreshold({ version: 1, gates: { evidence_threshold: "A", critic: "both", claim_verification: "on" }, deviations: [{ dimension: "gates.evidence_threshold", from: "A", to: "D", why: "禁止豁免 e1，仅说明原因" }] }, [{ file: "evidence/e1.md", quality: "D" }], "deep_dive", ["evidence/e1.md"])
// Actual: [{ code: "evidence-threshold", level: "warning", ... }]
```

## 根因（假设 → 已证）
`checks/lib/gates/protocol-audit-core.ts:658-690` 仅按词边界检查词干是否在 `from/to/why` 出现，完全无否定语义检测（且 `.replace(/\.md$/, "")` 区分大小写）。
根因证据：Node v24.23.0 动态复现：`level: "warning"`（`已记 deviations 例外`）。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1113）｜处置：类修 — 结构化豁免字段而非散文词干命中

## 修法
要求 `deviations` 用显式结构化字段（如 `evidence: ["evidence/e1.md"]`）声明豁免，或至少对 `why` 中否定前缀拒绝豁免。

## 修复判据
含「禁止豁免 e1」「不豁免 e1」「仅引用 e1」的文本不降级 red；显式合法豁免正常降级 warning。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/protocol-audit-core.ts",
    "tests/contracts/round7-wave5.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1182\"",
    "exit": 1,
    "output": "AssertionError: expected false to be true"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1182\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave5.spec.ts"
  }
}
```
