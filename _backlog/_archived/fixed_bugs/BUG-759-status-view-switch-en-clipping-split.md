---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-759：英文状态视图切换在窄分屏裁掉 Reasoning graph

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：status-view-switch-en-clipping-split

## 症状

1280 分屏 / 390 下状态页顶部「Progress & coverage | Reasoning graph」两段超出状态栏宽，右侧 Reasoning graph 被裁到视口外，点击困难。

## 复现

driver 真实通道；见 `runtime/exploratory/shots/` 对应截图。

## 根因（已证）

EN 标签总宽超过窄分屏状态栏的可用宽；SegmentedControl 等宽分段不换行，右侧段被裁。

## 修法

EN 标签缩短为 `Progress` / `Graph`（中文保持进度与覆盖/推理脉络），两段在窄分屏完整可见。

## 修复判据

1024/1280 分屏与 390 下两段均完整可读可点。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/locales/en-v55.ts",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-759\"",
    "exit": 1,
    "output": "EN 状态视图标签仍为长串"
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
