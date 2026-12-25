---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1212：deliveryGate 新否定正则过度匹配：真升级声明带「尚未解决/未经确认/不得不」被误判为否定而假红

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 回归差分（node-gate-delivery-gate 直调，Node v24.23.0）

## 症状
基线 `- 未决项 1 条按上限升级到本次审阅，由用户裁决。` → PASS escalation-adjudicated；同句加一个普通限定 `尚未解决，` / `未经确认，` / `不得不` → RED「越过审查前置」。`未(?!决项)|不.{0,8}升级` 匹配任何 未/不 后 8 字内的 升级。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / pure（checks/lib/gates/node-gate-delivery-gate.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 唯一合法 FAIL→HITL2 提交路径
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-r7-audit — 同源：升级豁免否定（承接 BUG-1185，属新回归）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：gate / pure（checks/lib/gates/node-gate-delivery-gate.ts）
```
node --import tsx/esm runtime/bughunt8/round7-audit/repro.mts
基线 -> PASS escalation-adjudicated
"未决项 1 条，尚未解决，按上限升级…" -> RED 越过审查前置
```

## 根因（假设 → 已证）
`checks/lib/gates/node-gate-delivery-gate.ts:57-60` 的 escalationNoted 否定正则把任意 `未`/`不` 做 0..8 字窗口放到 `升级` 前；正常的「尚未解决」「未经确认」「不得不」都触发。原意只排除「不要按上限升级到裁决」类否定。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1185，但方向反转）｜处置：类修 — 否定必须锚定在升级短语本身，而不是量词窗口

## 修法
只把「不要/不得/无需 + 按上限升级到…裁决」这一固定否定短语判为未注明，或要求否定词紧邻「升级到裁决」；同时保留 BUG-1185 要挡的「不要按上限升级」。

## 修复判据
带 尚未解决/未经确认/不得不 的真实升级句恢复 PASS escalation-adjudicated；BUG-1185 的否定句仍不豁免；无升级句仍 RED。

## 修复关联
none — 机械/局部修复（round8-wave2）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/node-gate-delivery-gate.ts",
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
