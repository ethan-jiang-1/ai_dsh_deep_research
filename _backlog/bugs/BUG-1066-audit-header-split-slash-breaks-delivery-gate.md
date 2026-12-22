---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1066：evidence-audit-core / verdict-audit 用 split("/").pop() 生成标题——尾斜杠/Windows 路径击穿 deliveryGate

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：对照 `evidence-audit-core.ts:619`、`verdict-audit.ts:104` 与 `node-gate-delivery-gate.ts:97`。

## 症状

传 `drt_demo/` 时报告头写成 `# Evidence Audit — （...）`，Windows 路径 `C:\ws\drt_demo` 写成 `# Evidence Audit — C:\ws\drt_demo（...）`，导致 `deliveryGate` 拒收合法 `CRITICAL=0` 报告。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：run-gates（evidence-audit-core.ts · verdict-audit.ts） / ② 行为
- DSH 不变量：fail-loud — 生成器与消费者必须同源使用 `basename(bundleDir)`
- 触及面：门禁与验收合同
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（字符串拼装直观） — 读码确认 `evidence-audit-core.ts:619` 与 `verdict-audit.ts:104`

```text
// evidence-audit-core.ts:619: bundleDir.split('/').pop() -> '' on trailing '/', full path on Windows
```

## 根因（假设 → 已证）

已证：未使用 `node:path` 的 `basename`（且未剥除尾斜杠/反斜杠）。

## 牵出的失败类

- 同机制第 2 次（与 BUG-1060 尾斜杠同源）｜处置：类修。

## 修法

改用统一 helper（先剥尾 `[\\/]+` 再取最后一段，兼容 POSIX/Windows）。

## 修复判据

- `drt_demo/` 与 `C:\ws\drt_demo` 均生成 `# Evidence Audit — drt_demo（...）` 并通过 `deliveryGate` 对账。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/bundle-path.ts",
    "checks/lib/gates/evidence-audit-core.ts",
    "checks/run-gates/verdict-audit.ts",
    "tests/run/gates/evidence-audit.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/evidence-audit.spec.ts -t BUG-1066",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/evidence-audit.spec.ts -t BUG-1066",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/evidence-audit.spec.ts"
  }
}
```
