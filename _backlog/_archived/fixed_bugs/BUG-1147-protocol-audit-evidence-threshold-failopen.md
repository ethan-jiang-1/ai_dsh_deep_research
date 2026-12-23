---
status: 已修
severity: P0
opened: 2026-12-23
source: gate
---

# BUG-1147：protocol-audit 在 claims.json 缺失/损坏或关键卡大小写不符时静默禁用 evidence_threshold

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 Gate 05 变异探针（Node v24.23.0 直调 `checkEvidenceThreshold`）

## 症状
当 `protocol.gates.evidence_threshold: "A"` 且 `evidence/e1.md` 为 `quality: D` 时，(a) `review/claims.json` 缺失或损坏仅输出 `warning`（门禁退出 0）；(b) `criticalEvidence` 为 `["evidence/E1.MD"]` 或缺失文件时被 `.filter()` 静默丢弃并返回 `[]`（PASS）。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：run-gates / L0
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-gate-false-green；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：run-gates / L0
```ts
checkEvidenceThreshold(protoA, [{ file: "evidence/e1.md", quality: "D" }], "deep_dive", null) // warning only
checkEvidenceThreshold(protoA, [{ file: "evidence/e1.md", quality: "D" }], "deep_dive", ["evidence/E1.MD"]) // []
```

## 根因（假设 → 已证）
`checks/run-gates/protocol-audit.ts:197-207` catch 吞错置 `criticalEvidence = null`；`checks/lib/gates/protocol-audit-core.ts:652,686` 对 `null` 仅发 warning 且 `.filter(e => criticalEvidence.includes(e.file))` 区分大小写、不报悬空引用。
根因证据：Node v24.23.0 动态复现：`r1` 仅 `level:"warning"`，`r2` 为 `[]`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次｜处置：类修 — 判据输入缺损/大小写分裂必须 fail-closed 红灯

## 修法
配置了 `evidence_threshold` 且需 `claims` 校验时，`claims.json` 损坏/缺失报错；`criticalEvidence` 路径先小写归一并与盘上证据集对账，引用不存在的文件直接报 red。

## 修复判据
`claims.json` 损坏、`evidence/E1.MD`、`evidence/missing.md` 三种变体均返回 `level: "red"`。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/protocol-audit-core.ts",
    "checks/run-gates/protocol-audit.ts",
    "tests/contracts/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1147\"",
    "exit": 1,
    "output": "AssertionError: missing critical card not red"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1147\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
