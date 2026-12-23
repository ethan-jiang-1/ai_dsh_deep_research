---
status: 已修
severity: P0
opened: 2026-12-23
source: gate
---

# BUG-1148：protocol-audit/run-accept 使用裸 JSON.parse 允许重复键且凭未校验 acceptedAt 跳过审计

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 ParseGap 重复键走私（Node v24.23.0 动态复现）

## 症状
`parseJsonNoBom`（底层裸 `JSON.parse`）对 `{"gates":{"critic":"both","critic":"none"}}` 静默丢弃前值返回 `critic: "none"`；同时 `requiredByProtocolContract` 仅凭可伪造的 `delivered.json` `acceptedAt` 返回 `false` 跳过协议审计。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：run-gates / L0
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-gate-parsegap；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：run-gates / L0
```ts
parseJsonNoBom('{"gates":{"critic":"both","critic":"none","claim_verification":"on"}}')
// Actual: { gates: { critic: "none", claim_verification: "on" } }
requiredByProtocolContract({ hasRunMd: true, schemaPresent: false, epoch: "2026-11-11", acceptedAt: "2026-11-10T00:00:00Z" })
// Actual: false
```

## 根因（假设 → 已证）
`checks/lib/shared/frontmatter.ts:24-28`（`parseJsonNoBom`）、`checks/run-gates/protocol-audit.ts:51-52,59-69`、`checks/run-gates/run-accept.ts:114` 未接入 `parseStrictJson`；`acceptedAt` 未与独立权威时间戳校验。
根因证据：Node v24.23.0 动态复现：`{"gates":{"critic":"none","claim_verification":"on"}}` 与 `req=false`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 3 次（承接 BUG-1087/1114）｜处置：类修 — 权威门禁统一接 `parseStrictJson`

## 修法
在 `parseJsonNoBom`（或调用处）切换 `parseStrictJson` 拒重复键，并对 `delivered.json` 时间戳/schema 缺失场景加防回溯核验。

## 修复判据
重复键 `protocol.json`/`claims.json`/`delivered.json` 均返回错误并退出非 0；合法 JSON 行为不变。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/frontmatter.ts",
    "checks/lib/gates/protocol-audit-core.ts",
    "checks/run-gates/protocol-audit.ts",
    "tests/contracts/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1148\"",
    "exit": 1,
    "output": "AssertionError: duplicate JSON key did not throw"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1148\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
