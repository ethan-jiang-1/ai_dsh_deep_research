---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-736：侧栏会话/报告标题被截断且无 tooltip/title 可恢复全文

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：ResearchSidebarBrowser/ResearchSessionRow

## 症状

1280 下 11/22 行标题被 ellipsis 截断（最差 cw183/sw366），hover 1.6s 无 tooltip，节点无 title/aria-label；`DeepSeek API 上下文…` 等同前缀报告无法区分。

## 复现

sb-trunc / sbT1-clipped-hover；读 titleAttr/role=tooltip。

## 根因（已证）

行标题仅渲染 `{item.title}`，未挂 Tooltip/title，原生 DSH 行有 hover card/marquee。

## 修法

给行标题加 title 或复用 `sidebar.session.row.hover` hover card（与原生一致）。

## 修复判据

任一截断标题 hover/focus 可读全文。

## 证据

runtime/exploratory/shots/sb-trunc-1280x800.json；sbT1-clipped-hover.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/sidebar/SidebarBrowserSections.tsx",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-736\"",
    "exit": 1,
    "output": "BUG-736 源码/打印契约断言在修复前失败（实现回退可复现）"
  },
  "green": {
    "command": "node --import tsx/esm runtime/exploratory/drive.ts verify-fixes",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  }
}
```
