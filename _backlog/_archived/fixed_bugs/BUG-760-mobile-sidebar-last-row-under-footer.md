---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-760：移动抽屉末行被 native footer 盖住

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：mobile-sidebar-last-row-under-footer

## 症状

390 抽屉打开后最后一条会话/报告行只能露出一半，中心被底部 settings footer（button._2ywCcq_trigger）覆盖，点不到。

## 复现

driver 真实通道；见 `runtime/exploratory/shots/` 对应截图。

## 根因（已证）

研究侧栏 `.root` 没有为 native footer 预留底部空间，滚动到底后末行仍落在 footer 之下。

## 修法

移动视口（<=768px）给 `.root` 加 `padding-bottom: 72px`，末行可滚到 footer 之上。

## 修复判据

390 抽屉滚到底后最后一行完整可见且可点击；桌面无额外空白。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.module.css",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-760\"",
    "exit": 1,
    "output": "移动抽屉 bottom padding 断言失败"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  }
}
```
