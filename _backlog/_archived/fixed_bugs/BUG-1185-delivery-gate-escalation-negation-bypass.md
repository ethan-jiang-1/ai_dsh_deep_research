---
status: 已修
severity: P1
opened: 2026-12-23
source: gate
---

# BUG-1185：deliveryGate A1 escalationNoted 扫描全文且漏检「不要按上限升级到裁决」

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 Gate 05 否定变异探针（Node v24.23.0 正则实测）

## 症状
`review.md` 中含「不要按上限升级到裁决」时仍被判定为 `escalationNoted: true`，且扫描全文使第 1 轮过期文本可豁免终轮 `readiness: FAIL` 的 A1 门禁。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：run-gates / L0
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-gate-false-green；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 实测
边界：run-gates / L0
行文本 `"不要按上限升级到裁决"`：正匹配正则返回 `true`，否定过滤正则返回 `false`。

## 根因（假设 → 已证）
`checks/lib/gates/node-gate-delivery-gate.ts:53-57` 仅排除否定词紧贴 `未决项|升级|需要升级` 的句式，未限定终轮块且未覆盖否定词隔开「按上限」的表达。
根因证据：Node v24.23.0 动态复现：`{"hitsPos":true,"hitsNeg":false}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 3 次（承接 BUG-1113）｜处置：类修 — 限定终轮块并使用结构化升级字段或扩否定覆盖

## 修法
将 `escalationNoted` 扫描限定在最终审查轮次，并允许否定词与目标之间存在短修饰语（如 `不要.{0,8}升级`）。

## 修复判据
「不要按上限升级到裁决」「不按上限升级」及第 1 轮旧文均不得豁免终轮 `FAIL`；终轮真实升级声明正常豁免。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/node-gate-delivery-gate.ts",
    "checks/lib/gates/review-contract.ts",
    "tests/contracts/round7-wave5.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1185\"",
    "exit": 1,
    "output": "AssertionError: expected PASS to be RED"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1185\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave5.spec.ts"
  }
}
```
