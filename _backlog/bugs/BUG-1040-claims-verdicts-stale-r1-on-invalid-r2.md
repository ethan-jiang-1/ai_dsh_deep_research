---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1040：decodeClaimsAndVerdicts / mergeVerdictsDocuments 在 r2 损坏时仍沿用 r1 计 supported:1, unverified:0

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：注入合法 `r1` + 损坏 `r2` 调 `domain.decodeClaimsAndVerdicts`；动态复现。

## 症状

返回 `{ verdictsState: "invalid", counts: { total: 1, supported: 1, unverified: 0, critical: 1 } }`，任何只看 `counts` 的消费方都会误判为全部已核实（另 `claims-verdicts.ts:99` 把非布尔 `critical: "true"` 静默强转 `false`）。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（claims-verdicts.ts · domain.ts） / ② 行为
- DSH 不变量：fail-loud — 后续轮次裁决损坏时不得呈现干净的 supported 计数
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `domain.decodeClaimsAndVerdicts`

```text
decodeClaimsAndVerdicts({
  claimsText: '{"version":1,"claims":[{"id":"C1","text":"x","critical":true}]}',
  verdictsTexts: ['{"version":1,"round":1,"verdicts":[{"claim_id":"C1","verdict":"supported"}]}', '{bad json'],
})
// Actual: verdictsState='invalid', counts={ total:1, supported:1, unverified:0, critical:1 }
```

## 根因（假设 → 已证）

已证：`claims-verdicts.ts:173-190,264` 在 `firstError` 发生时仍返回已合并的前序 `mergedValue`，`joinClaimsVerdicts` 无条件消费未检查 `verdictsArt.state === "ok"`。

## 牵出的失败类

- 同机制第 1 次（错误态泄漏旧值）｜处置：类修。

## 修法

任一轮次 `invalid`/`unreadable` 时 `mergeVerdictsDocuments` 不返回可误用的 `supported` 合并集（或 `joinClaimsVerdicts` 在 `state !== "ok"` 时将全部 claim 置为 `unverified` 并清空 stale counts）；`critical` 非布尔直接判非法。

## 修复判据

- `r1` 合法 + `r2` 损坏时 `verdictsState === "invalid"` 且 `counts.supported === 0`；`critical: "true"` 返回非法错误。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/claims-verdicts.ts",
    "packages/deep-research-pack/src/domain.ts",
    "tests/pack/contract/core-decoupling.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/core-decoupling.spec.ts -t BUG-1040",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/core-decoupling.spec.ts -t BUG-1040",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/core-decoupling.spec.ts"
  }
}
```
