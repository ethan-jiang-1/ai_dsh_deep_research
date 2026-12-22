---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1057：hitl-fold.ts findLastAsk 遇 event.data === null 抛未捕获 TypeError（BUG-926 同类漏网）

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C5（RE-51 / RE-31）：按 BUG-926 邻近变体注入 `[{ type: "tool/call", data: null }]`；动态复现。

## 症状

`typeof null === "object"` 放行后，`data.name` 直接抛 `TypeError: Cannot read properties of null (reading "name")`，击穿折叠管线与 React observer memo。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/events/hitl-fold.ts） / ② 行为
- DSH 不变量：fail-loud — `foldHitlPending` / `deriveAnchors` 契约声明永不 throw
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `foldHitlPending`

```text
foldHitlPending([{ type: 'tool/call', data: null }])
// Actual:   TypeError: Cannot read properties of null (reading 'name')
// Expected: { pending: false, since: undefined }
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/lib/events/hitl-fold.ts:104-108` 只写了 `typeof data !== "object"` 漏了 `data === null`（未用 `asRecord`）。

## 牵出的失败类

- 同机制第 2 次（BUG-926 漏修 `hitl-fold.ts`）｜处置：类修。

## 修法

复用 `asRecord(event.data)` 统一收窄。

## 修复判据

- `data: null` / `undefined` / 数组 / primitive 均不抛错，安全跳过。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/hitl-fold.ts",
    "tests/run/channel/hitl-fold.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/channel/hitl-fold.spec.ts -t BUG-1057",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/channel/hitl-fold.spec.ts -t BUG-1057",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/channel/hitl-fold.spec.ts"
  }
}
```
