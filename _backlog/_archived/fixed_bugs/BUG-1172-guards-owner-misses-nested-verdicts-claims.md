---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1172：LEAD_OWNED_DELIVERY_REL_RE 遗漏 review/verdicts/*.json 与 review/claims-*.json

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 RES-REM 探索（BUG-1110 残差，Node v24.23.0 动态复现）

## 症状
非 Lead 角色（scout/analyst/worker）可绕过 `ARTIFACT_OWNER_FORBIDDEN` 写入 `drt_demo/review/verdicts/r1.json` 与 `drt_demo/review/claims-r2.json`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：host plugin / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-guard-bypass；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：host plugin / ② 行为
```ts
artifactOwnerRestriction("/ws/drt_demo/review/verdicts/r1.json", "/ws", { isCritic: false, isTopLevelLead: false }, "/ws") // null
artifactOwnerRestriction("/ws/drt_demo/review/claims-r2.json", "/ws", { isCritic: false, isTopLevelLead: false }, "/ws") // null
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/guards/policy.ts:376-379` 正则仅覆盖 `review/claims.json` 与不含 `/` 的 `review/verdicts[^/]*.json`。
根因证据：Node v24.23.0 动态复现：`{"a":null,"b":null}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1110）｜处置：类修 — 与 `run-gates` 工件族单源对齐

## 修法
扩展正则覆盖 `review/claims(?:-[^/]+)?\.json` 与 `review/verdicts(?:/.*|[^/]*)\.json`。

## 修复判据
非 Lead 写入 `claims.json`、`claims-r2.json`、`verdicts-r1.json`、`verdicts/r1.json` 均被拦截；Lead 正常可写。

## 修复关联
BUG-1110 残差（已归档）（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/contracts/round7-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1172\"",
    "exit": 1,
    "output": "AssertionError: nested verdict file unrestricted"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1172\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave3.spec.ts"
  }
}
```
