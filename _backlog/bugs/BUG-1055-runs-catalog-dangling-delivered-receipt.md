---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1055：runs-catalog 未核验 delivered.json 声明版本在盘——指向缺失 v2 时错把 v1/草稿标为 delivered

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C5（RE-51 / RE-31）：对比 `useStatusFeed.ts:346-352`、`ResearchHeaderPill.tsx:135-140` 与 `runs-catalog.ts:164-174,249-255`。

## 症状

`delivered.json` 声明 `final/v2.md`（version=2）但 `final/` 仅有 `v1.md` 或根 `final.md` 时，`scanRunsCatalog` 仍设 `finalOnDisk: true`、`status: "delivered"` 并打开错误的旧稿/草稿。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/workspace/runs-catalog.ts） / ② 行为
- DSH 不变量：fail-loud — 回执声明版本必须真实在盘（BUG-424/600/887 同源）
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现 — 读码确认 `runs-catalog.ts:249-255` 仅判 `hasFinalMd || latestFinalVersion !== null || latestReaderVersion !== null`

```text
// runs-catalog.ts:249-255 skips receiptDeclaredVersionOf / present.path existence check
```

## 根因（假设 → 已证）

已证：`runs-catalog` 漏接 `receiptDeclaredVersionOf` 盘上核对。

## 牵出的失败类

- 同机制第 3 次（BUG-424/600/887 漏接 `runs-catalog`）｜处置：类修。

## 修法

在 `scanRunsCatalog` 复用 `receiptDeclaredVersionOf`（与 `present.path`），仅当回执声明的精确版本文件真实在盘才标 `delivered`。

## 修复判据

- `delivered.json` 指缺失 `v2.md` 而仅存 `v1.md` 时，`runs-catalog` 不再返回 `delivered` 且不把 `v1.md` 当已交付稿。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/runs-catalog.ts",
    "tests/cockpit/lib/workspace/runs-catalog.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/workspace/runs-catalog.spec.ts -t BUG-1055",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/lib/workspace/runs-catalog.spec.ts -t BUG-1055",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/workspace/runs-catalog.spec.ts"
  }
}
```
