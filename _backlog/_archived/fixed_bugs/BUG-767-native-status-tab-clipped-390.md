---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-767：EN 原生「Status」页签在 390 分屏被裁成「Stat」

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：native-status-tab-clipped-390

## 症状

390px 分屏下右侧原生页签只显示「Stat」，页签名被关闭钮/宽度裁掉；1280 正常显示 Status。

## 复现

driver `en-390` 分屏截图；见 `runtime/exploratory/shots/en-390.png`。

## 根因（已证）

原生 tab strip 在 390 双 pane 下只剩约 4 个字符宽；`tabStatus` 固定为 Status（80px），没有窄视口短标题。

## 修法

<480px 时 tab title 用 `tabStatusShort`（EN `Info` / zh `状态`），宽视口仍 Status。

## 修复判据

390 分屏页签显示 Info/状态，1280 仍显示 Status/研究状态。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/apply.ts",
    "packages/deep-research-pack/src/client/locales/zh.ts",
    "packages/deep-research-pack/src/client/locales/en.ts",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-767\"",
    "exit": 1,
    "output": "tabStatusShort 分支不存在，用例红"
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
