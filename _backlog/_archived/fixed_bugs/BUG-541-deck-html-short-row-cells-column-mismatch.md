---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-541：`renderDeckHtml` 在 `row.cells` 少于 `comp.columns` 时表头与单元格数量不等（5 `<th>` 对 3 `<td>`）

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — renderDeckHtml @media print 末页追加 page-break-after: auto 且复用 alignComparisonTable 对齐短行单元格，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当合法 `brief.json` 的对比表指定了 `columns`（例如 `['Col1', 'Col2', 'Col3']`），而某些行的 `row.cells` 长度小于 `columns.length`（例如 `['only-one']`）时，`renderDeckHtml()` 渲染出的 HTML `<table>` 表头有 5 个 `<th>`，表体该行却只有 3 个 `<td>`，导致后续列与末列「Trap / Note」在网格中严重错位且右侧留空。

## 分诊与授权
- 严重级：P2（导出 HTML 演示稿表格列结构畸形）
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/deck-html.ts` 对比表 HTML 生成
- DSH 不变量：导出 HTML 表格列对齐
- 触及面：`packages/deep-research-pack/src/lib/run/deck-html.ts:161-188`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — `parseBriefDocument` 解码通过后调 `renderDeckHtml`（`explore-lib-probe-2.mjs`）
边界：合法 `BriefDocument`，`comparisons[0]` 含 `columns: ['Col1', 'Col2', 'Col3']` 与 `rows[0].cells: ['only-one']`

实测输出（`explore-lib-probe-2.mjs`）：
```json
"briefAndDeck": {
  "parsedOk": true,
  "tableThVsTd": {
    "thCount": 5,
    "tdCount": 3
  }
}
```

## 根因（假设 → 已证）
已证：`deck-html.ts` 按 `comp.columns` 长度输出全部 `<th>`，但按 `(row.cells ?? [row.metricValue])` 实际长度直接输出 `<td>`，未按 `comp.columns.length` 补齐缺失单元格（对比 `BriefView.tsx` 对齐逻辑缺补全）。

## 牵出的失败类
- 同机制第 1 次｜处置：与 `BUG-535`、`BUG-538` 同属对比矩阵表头/列数对齐缺失

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：当指定 `comp.columns` 时，遍历 `comp.columns.map((_, idx) => row.cells?.[idx] ?? '—')` 确保每行 `<td>` 严格匹配表头列数。

## 修复判据
1. `comp.columns` 与 `row.cells` 长度不一致时，导出 HTML 表格每一行 `tdCount === thCount`。
2. 在 [tests/](../../../tests/) 增加不等长 `row.cells` 导出对齐断言。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/deck-html.ts",
    "tests/cockpit/lib/run/brief-deck.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/run/brief-deck.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-535/541：短行 cells 必须补 — 并对 print 末页取消强分页"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/run/brief-deck.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/brief-deck.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
