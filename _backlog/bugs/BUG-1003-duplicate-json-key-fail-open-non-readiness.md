---
status: 修复落地
severity: P0
opened: 2026-12-22
source: contract
---

# BUG-1003：readArtifact / domain / brief-schema 未复用 duplicateKeyOf——重复 JSON 键静默 last-wins 绕过 FAIL 判定

> 严重级别：P0｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：对照 `review-readiness.ts:241` 的私有 `duplicateKeyOf` 与其余 JSON 解码入口；动态复现。

## 症状

`delivered.json`、`claims.json`、`verdicts.json`、`protocol.json`、`final/brief*.json` 全部直接使用裸 `JSON.parse`，重复键（含 `\uXXXX` 转义键）静默取最后一个值，`"status":"FAIL","status":"PASS"` 与 `"verdict":"unsupported","verdict":"supported"` 直接通过校验。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/可用性主路径，须优先处理
- 表面 / 边界：pack lib（artifact-read.ts · domain.ts · brief-schema.ts） / ② 行为
- DSH 不变量：fail-loud — 权威结构化 JSON 拒绝歧义重复键（与 `review/readiness.json` 同源）
- 触及面：pack 公共行为 / 判据一致性
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `readArtifact`

```text
const view = { read: async () => ({ ok: true, value: { text: '{"version":1,"slug":"foo","acceptedAt":"2026-01-01","gate":{"status":"FAIL","status":"PASS"},"final":{"version":1}}', bytes: 120 } }) }
await readArtifact(view, 'delivered.json', { decoder: decodeDeliveredReceipt })
// Actual:   { state: 'ok', value: { ..., gate: { status: 'PASS' } } }
// Expected: { state: 'invalid', text: null, value: null }
```

## 根因（假设 → 已证）

已证：`duplicateKeyOf` 私有驻留在 `packages/deep-research-pack/src/lib/review/review-readiness.ts:241`，未被提取到 `shared/`；`artifact-read.ts:255`、`domain.ts:538`、`brief-schema.ts:147` 均直接调 `JSON.parse`。

## 牵出的失败类

- 同机制第 2 次（BUG-394 仅修了 `readiness.json` 一处）｜处置：类修 — 抽出 `shared/json-strict.ts` 并全量接入。

## 修法

将 `duplicateKeyOf`（含 BOM 剥离）提取为共享纯函数（如 `src/lib/shared/text-fold.ts` 或新 `json-strict.ts`），在 `readArtifact`、`domain.decodeClaimsAndVerdicts`、`brief-schema`、`protocol-fold`、`claims-verdicts` 与 `review-readiness` 统一调用。

## 修复判据

- 上述全部解码器遇到字面重复键或 `\u0073tatus` 转义重复键均返回 `invalid` / `{ ok: false }`。
- 负控：不同层级同名键（非同一对象）与字符串值内出现 `"status":` 仍正常通过。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/shared/json-strict.ts",
    "packages/deep-research-pack/src/lib/faces.json",
    "packages/deep-research-pack/tsconfig.host.json",
    "packages/deep-research-pack/src/lib/review/review-readiness.ts",
    "packages/deep-research-pack/src/lib/run/artifact-read.ts",
    "packages/deep-research-pack/src/lib/run/brief-schema.ts",
    "packages/deep-research-pack/src/domain.ts",
    "tests/pack/contract/core-decoupling.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/core-decoupling.spec.ts -t BUG-1003",
    "exit": 1,
    "output": "AssertionError: delivered.json 重复 status 键必须 invalid ('ok' !== 'invalid')"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/core-decoupling.spec.ts -t BUG-1003",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/core-decoupling.spec.ts"
  }
}
```
