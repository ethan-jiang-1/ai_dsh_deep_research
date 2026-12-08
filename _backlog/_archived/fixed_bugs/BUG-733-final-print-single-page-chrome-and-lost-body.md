---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-733：终稿打印/另存 PDF 只出一页且保留应用 chrome，正文丢约 2/3

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：ResearchFinalTab @media print

## 症状

1280×800 与 1440×900 Chromium 打印均 1 页；页面含 tab 条、背书横幅、完整 FinalToolbar，正文 2366px 高只印 671px；studio grid 仍 220/729/330，pdftotext 列交错。

## 复现

打开已交付终稿 → 打印/另存 PDF（fin15-print.pdf）→ 页数/内容比对。

## 根因（已证）

终稿 CSS 无 `@media print`：toolbar/banner/TOC/inspector 仍 display:flex，正文在滚动容器里。

## 修法

增加 print 样式：隐藏 chrome、去掉固定网格/滚动容器、正文全量分页。

## 修复判据

打印输出去除 tab/横幅/toolbar/TOC/inspector，正文完整多页可读。

## 证据

runtime/exploratory/shots/fin15-print.pdf；fin-15-print-1280x800.json

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.module.css",
    "packages/deep-research-pack/src/client/contract/styles.ts",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-733\"",
    "exit": 1,
    "output": "BUG-733 源码/打印契约断言在修复前失败（实现回退可复现）"
  },
  "green": {
    "command": "node --import tsx/esm runtime/exploratory/drive.ts print-fix && pdfinfo runtime/exploratory/shots/print-fix.pdf | grep \"Pages:           2\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  }
}
```
