---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-538：`BriefView` 在对比表未传 `columns` 时表头少一列（2 个 `<th>` 对 3 个 `<td>` 错位）

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — BriefView 与 deck-html 共用 alignComparisonTable 对齐缺省 columns 表头并本地化 Tier / Breakdown 标签，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在 `brief-vN.json` 中，`comparisons[].columns` 是可选字段；当某张 `entities` 对比表省略 `columns` 且行内包含 `metricValue` 与 `trap` 时，`BriefView` 在浏览器中仅渲染 2 个表头 `<th>`（`主体 / 维度`、`口径陷阱 / 注记`），而表体每一行却始终渲染 3 个 `<td>`（`name`、`metricValue`、`trap`），导致：
1. 第二列单元格（核心指标值）错误归在「口径陷阱 / 注记」列标题下；
2. 第三列单元格（陷阱/注记）溢出表格右侧，没有对应表头。

## 分诊与授权
- 严重级：P1（结构化对比矩阵表头与列内容系统性错位）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-final/BriefView.tsx` × `brief-schema.ts` 可选 `columns`
- DSH 不变量：视图布局与 Schema 合同对齐
- 触及面：`packages/deep-research-pack/src/client/research-final/BriefView.tsx:233-265`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 实时渲染 `brief-v1.json`（`explore-e2e-2.mjs` PROBE 2）
边界：传入含 `kind: 'entities'` 且不指定 `columns`、行带 `name` / `metricValue` / `trap` 的合法 `brief-v1.json`

实测 DOM 检查输出（`task-237`）：
```json
"tableChecks": [
  {
    "ths": ["主体 / 维度", "口径陷阱 / 注记"],
    "thCount": 2,
    "tdCount": 3,
    "scrollW": 553,
    "clientW": 553
  }
]
```

## 根因（假设 → 已证）
已证：`BriefView.tsx` 在未传 `comp.columns` 的分支中只输出首列与末列表头（`主体 / 维度` 与 `口径陷阱 / 注记`），遗漏了中间对应 `row.metricValue` 的指标列表头，但 `<tbody>` 渲染行时固定输出 3 列 `<td>`。

## 牵出的失败类
- 同机制第 1 次｜处置：与 `BUG-535`（`deck-html.ts` 对比表默认英文列头）合并对齐 `BriefView` / `renderDeckHtml` 列对齐单正本

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：在默认表头分支中补齐 3 列 `<th>`（`主体 / 维度`、`核心指标`、`口径陷阱 / 注记`，本地化双语），或按实出列动态对齐 `<th>` 与 `<td>`。

## 修复判据
1. 省略 `comp.columns` 时所有对比表的 `thead th` 数量与每行 `tbody tr td` 数量严格相等，且与对应数据列语义一致。
2. 在 [tests/](../../../tests/) 补充默认表头列数与 JSX/DOM 对齐回归单测。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/deck-html.ts",
    "packages/deep-research-pack/src/client/research-final/BriefView.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-final/brief-view.spec.mjs",
    "tests/cockpit/lib/run/brief-deck.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-535/538：缺省 columns + 最大 2 格行应生成 4 列表头 (2 !== 4)"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/brief-view.spec.mjs",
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
