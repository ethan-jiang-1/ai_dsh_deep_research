---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-749：1024 分屏下队员动态计数裁到视口外且不可达

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：status.module.css memberCounters

## 症状

1024 分屏中第三行计数 right=1081 > 1024；容器宽 488，计数溢出 row；无横向滚动，24/6 两个计数不可见，只有跳转钮仍可达。

## 复现

st-1024：状态页签 488px 栏，量 memberCounters right。

## 根因（已证）

memberItem flex 不换行、标题不收缩；计数被挤出视口且容器 overflow 隐藏。

## 修法

允许行内换行/标题 ellipsis 收缩，计数与跳转始终在栏内。

## 修复判据

1024 栏内每行计数与跳转均可见可点。

## 证据

runtime/exploratory/shots/st-1024-1280x800.json

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/status.module.css",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-749\"",
    "exit": 1,
    "output": "队员标题 min-width:auto 把计数器顶出，用例红"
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
