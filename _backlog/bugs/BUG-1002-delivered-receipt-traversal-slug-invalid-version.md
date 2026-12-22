---
status: 修复落地
severity: P0
opened: 2026-12-22
source: contract
---

# BUG-1002：decodeDeliveredReceipt 与 deliveryFromReceipt 接受 ../etc slug 与负数/小数 present.version

> 严重级别：P0｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：围绕 `final-target.ts` 做边界值 fuzz（traversal slug、负数/小数/`1e100` `present.version`）；动态复现。

## 症状

缺省 `present.path` 时，`decodeDeliveredReceipt` 允许 `slug: "../etc"`；只要 `final.version` 合法，`present.version: -1` / `1.5` / `1e100` 原样透传并被 `deliveryFromReceipt` 优先采用，拼出 `drt_../etc/final/v1.md` 与 `drt_foo/final/v-1.md`。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/可用性主路径，须优先处理
- 表面 / 边界：pack lib（src/lib/run/final-target.ts） / ② 行为
- DSH 不变量：fail-loud — 交付回执解码器必须严格拒绝非法 slug 与非正安全整数版本号
- 触及面：pack 公共行为 / 路径安全边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `deliveryFromReceipt`

```text
deliveryFromReceipt({ version: 1, slug: '../etc', acceptedAt: '2026-01-01', gate: { status: 'PASS' }, final: { version: 1 } })
// Actual: { path: 'drt_../etc/final/v1.md', turn: 0, callId: '' } (Expected: null)
deliveryFromReceipt({ version: 1, slug: 'foo', acceptedAt: '2026-01-01', gate: { status: 'PASS' }, present: { version: -1 }, final: { version: 1 } })
// Actual: { path: 'drt_foo/final/v-1.md', turn: 0, callId: '' }   (Expected: null)
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/lib/run/final-target.ts:378-382,402-446,479-486`：`bareBundleSlugOf` 只 `trim().replace(/^drt_/, "")`，未校验 `RUN_SLUG` 文法；`decodedPresent` 原样拷贝未经校验的 `present.version`，且 `deliveryFromReceipt` 优先读取 `present.version`。

## 牵出的失败类

- 同机制第 1 次（局部字段校验被另一可选字段短路）｜处置：类修。

## 修法

`decodeDeliveredReceipt` 对 `bareBundleSlugOf(slug)` 强制校验合法 slug 字符集（拒 `/`、`\`、`..`、空白），并对存在的 `present.version` 与 `final.version` 逐一强制 `Number.isSafeInteger(v) && v >= 1 && v <= 999_999`。

## 修复判据

- `slug: "../etc"`、`slug: "a/b"`、`present.version: -1 / 1.5 / 1e100` 在 `decodeDeliveredReceipt` 返回 `{ ok: false }`，在 `deliveryFromReceipt` 返回 `null`。
- 负控：合法 `slug: "demo-1"` + `present.version: 2` 仍返回 `{ ok: true }` 及 `drt_demo-1/final/v2.md`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/final-target.ts",
    "tests/run/gates/final-target.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/final-target.spec.ts -t BUG-1002",
    "exit": 1,
    "output": "AssertionError: true !== false for slug ../etc"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/final-target.spec.ts -t BUG-1002",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/final-target.spec.ts"
  }
}
```
