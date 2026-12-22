---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1044：brief-schema 静默强转损坏字段并错移表格列（cells:["x",42,"z"] → ["x","z"]）

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：对 `parseBriefDocument` 注入错型/越界字段；动态复现。

## 症状

实测输入 `tensions: "NOT_AN_ARRAY"`、`barPct: 999`、`cells: ["x", 42, "z"]`、`verifiedCount: -5`、`reviewRounds: 2.9`，全部返回 `ok: true` 并分别静默变为 `[]`、`100`、`["x", "z"]`（把 C 列数据挪进 B 列！）、`0`、`2`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/run/brief-schema.ts） / ② 行为
- DSH 不变量：fail-loud — 违背模块自身“任何字段损坏即返回显式错误，不静默降级”合同
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `parseBriefDocument`

```text
parseBriefDocument(JSON.stringify({
  schemaVersion: 1, title: 'T', thesis: { headline: 'H', verdict: 'V' }, kpis: [],
  comparisons: [{ title: 't', columns: ['A','B','C'], rows: [{ name: 'r', barPct: 999, cells: ['x', 42, 'z'] }] }],
  boundaries: { verifiedCount: -5, reviewRounds: 2.9 }, tensions: 'NOT_AN_ARRAY',
}))
// Actual: ok=true, barPct=100, cells=['x','z'], verifiedCount=0, reviewRounds=2, tensions=[]
```

## 根因（假设 → 已证）

已证：`brief-schema.ts:178,198,227,236,267,310,318,323` 对非数组、超界数、小数、非字符串单元格静默丢弃或 clamp/floor 而未返回 `{ ok: false }`。

## 牵出的失败类

- 同机制第 2 次（BUG-917 同类静默强转残余）｜处置：类修。

## 修法

上述字段严格拒绝非法类型、越界值与非整数，并校验 `cells.length` 不得因过滤发生错列。

## 修复判据

- 上述每一处单独畸形输入均返回 `{ ok: false, error: ... }`；合法简报照常通过。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/brief-schema.ts",
    "tests/pack/contract/research-brief-contract.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/research-brief-contract.spec.ts -t BUG-1044",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/research-brief-contract.spec.ts -t BUG-1044",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/research-brief-contract.spec.ts"
  }
}
```
