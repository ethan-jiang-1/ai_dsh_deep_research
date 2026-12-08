---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-758：英文终稿工具栏 1024 分屏页签被裁成 Rea…/Clai…

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：final-toolbar-en-tab-clipping-1024

## 症状

1024 分屏下终稿工具栏只剩约 46px/段，`Reader` 显示为 `Rea…`、`Claims (13)` 显示为 `Clai…`；1280 正常，390 因 compact 走短标签正常。

## 复现

driver 真实通道；见 `runtime/exploratory/shots/` 对应截图。

## 根因（已证）

`isCompactViewport` 只看 viewport<768；1024 视口为 false，但分屏后工具栏容器 <720，英文全称在等宽分段里被裁。

## 修法

`FinalToolbar` 用 `useContainerWidth` 测工具栏自身宽度，`narrowTabs = isCompactViewport || toolbarWidth < 720`；窄态 Reader→Read、Audit→Audit、Claims (13)→Claim，并保留全称 `title` 供悬停。

## 修复判据

1024 分屏下三个分段标签完整可读（Read/Audit/Claim），1280 仍显示全称，390 保持短标签。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-758\"",
    "exit": 1,
    "output": "1024 分屏 toolbar 断言短标签失败（全称被裁）"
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
