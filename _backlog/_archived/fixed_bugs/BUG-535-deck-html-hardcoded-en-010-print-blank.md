---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-535：`renderDeckHtml` 导出演示稿含 3 处未本地化英文表头、>=10 页退化为 `010` 编号及打印尾页多出空白页

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — 抽取共享 alignComparisonTable 补全缺失表头与短行单元格，并将 deck-html 表头与分段字样全量接入双语字典，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
调用 `renderDeckHtml(brief, labels)` 导出自含 HTML 简报 / 16:9 演示稿时，即使传入全中文 `labels`（`lang: 'zh-CN'`），输出 HTML 仍存在三处硬编码与样式缺陷：
1. 对比矩阵默认表头（未传 `comp.columns` 时）固定输出英文 `<th>Entity</th>`、`<th>Tier</th>` 与 `<th>Trap / Note</th>`，边界页指标标签固定输出英文 `<span>Breakdown</span>`。
2. 幻灯片超过 9 张时，页眉序号采用 `'0' + String(slides.length + 1)` 而非 `.padStart(2, '0')`，第 10 页起变成 `010 ·`、`011 ·`。
3. `@media print` 样式无条件写死 `.slide { display: block !important; page-break-after: always; ... }`，未给 `:last-child` 豁免 `page-break-after: auto`，浏览器打印或另存 PDF 时最后一页必然多出一张空白页。

## 分诊与授权
- 严重级：P2（导出产物出现中英混排、页码错误与打印空白尾页）
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/deck-html.ts` 纯渲染层
- DSH 不变量：i18n 双语一致性（中英文案须经 locale 参数传入）
- 触及面：`packages/deep-research-pack/src/lib/run/deck-html.ts:151, 161-163, 181-188, 193, 217, 242, 248, 419` 及调用方 locale 字段
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — `renderDeckHtml` 直接调用（`explore-e2e.mjs` PROBE 10）
边界：构造含 `kind: 'entities'`（不设 `columns`）、`boundaries.tierBreakdown`、以及总页数 >= 10 张的 `brief` 并以中文 `labels` 调用 `renderDeckHtml`

实测日志（`task-185` 输出）：
```json
"deckHtmlChecks": {
  "hasHardcodedEntity": true,
  "hasHardcodedTrapCol": true,
  "hasHardcodedBreakdown": true,
  "hasZeroTenEyebrow": true,
  "printAllSlidesPageBreakAlways": true
}
```

## 根因（假设 → 已证）
已证：`deck-html.ts` 在多处字符串模板中直接写死了英文表头与字符串前缀 `'0' + ...`（`151, 161-163, 181-188, 193, 217, 242, 248`），且第 `419` 行 `@media print` 未对 `.slide:last-child` 取消 `page-break-after`。

## 牵出的失败类
- 同机制第 1 次｜处置：与 `BriefView.tsx` 共享表格默认表头逻辑及双语文案校验

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：把 `Entity / Tier / Trap / Note / Breakdown` 收口进 `DeckLabels`（中英本地化），序号统一用 `String(n).padStart(2, '0')`，并在 `@media print` 补充 `.slide:last-child { page-break-after: auto; }`。

## 修复判据
1. `lang: 'zh-CN'` 导出的 HTML 中不出现未翻译的 `<th>Entity</th>`、`<th>Tier</th>`、`<th>Trap / Note</th>`、`<span>Breakdown</span>`。
2. 第 10 页及之后页眉序号显示 `10 · `、`11 · `（不再出现 `010 · `）。
3. `@media print` 末尾 `.slide:last-child` 不产生强制换页。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/deck-html.ts",
    "packages/deep-research-pack/src/client/research-final/BriefView.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/lib/run/brief-deck.spec.mjs",
    "tests/cockpit/client/research-final/brief-view.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/run/brief-deck.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-535：无 columns 或 ragged rows 时必须对齐表头与占位列"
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
