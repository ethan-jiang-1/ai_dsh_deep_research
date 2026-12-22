---
status: 修复落地
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1081：guards/policy.ts 三处裸 JSON.parse 绕过 parseStrictJson（claims.json/protocol.json 重复键走私）

> 严重级别：P0｜发现：2026-12-23｜状态：修复落地（Wave 0 P0 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.02 ParseGap 审计（对照 Round 5 dfbf98dc 新增的 json-strict.ts）；静态 grep + 实测复现。

## 症状

`validateSingleBundlePresent`（校验 `review/claims.json`）及 `inspectWrittenArtifact`（校验 `claims.json`/`protocol.json`）仍直调裸 `JSON.parse`，含重复键或 Unicode 转义键（`{"finalRef":1,"finalRef":2}` 或 `"\u0066inalRef"`）静默取末值并放行 `present`。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/隔离/可用性主路径，须优先处理
- 表面 / 边界：pack guards（src/guards/policy.ts:703,951,972） / ② 行为
- DSH 不变量：fail-loud — 权威结构化 JSON 解码必须与 `artifact-read`/`domain`/`review-readiness` 同源严格解析
- 触及面：pack 公共行为 / 交付安全门
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — 向 `validatePresentGuard` 与 `inspectWrittenArtifact` 传入含 `finalRef: 1, finalRef: 2` 的 `claims.json` 与重复 `status` 的 `protocol.json`，均返回 `null`（放行）。

## 根因（假设 → 已证）

已证：`dfbf98dc` 落地 `lib/shared/json-strict.ts` 时遗漏 `guards/policy.ts:703, 951, 972` 三处 `JSON.parse`。

## 牵出的失败类

同机制第 3 次（全仓裸 `JSON.parse` 簇）｜处置：类修（联动 BUG-1087）。

## 修法

三处统一切换至 `parseStrictJson`；重复键或畸形 JSON 一律 fail-closed 报错/提示。

## 修复判据

- 含重复键/转义重复键的 `claims.json` 与 `protocol.json` 在 `validatePresentGuard` 与 `inspectWrittenArtifact` 均被拒绝。
- 负控：带 BOM 的合法单键 JSON 仍正常通过。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t \"BUG-1081\"",
    "exit": 1,
    "output": "input did not match /重复键|duplicate/i"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t \"BUG-1081\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
