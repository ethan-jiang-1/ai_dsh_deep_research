---
status: 已修
severity: P2
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-770：项目默认 select 150px 宽把「自动（由 Lead 判断）」裁成省略号

> 严重级别：P2｜发现：2026-12-09｜状态：已修（探索性第 5 轮 P2 收口）｜表面：defaults-select-clipped

## 症状

1280 项目默认「输出/深度」select 显示「自动（由 Lead 判…」；390 下同样裁切，当前选中值不可读全。

## 复现

真实通道/组件布局；证据见 `runtime/exploratory/findings/` 与 `shots/`。

## 根因（已证）

.controlFixed 固定 flex: 0 1 150px，对中文「自动（由 Lead 判断）」不足。

## 修法

宽度提高到 flex: 0 1 190px；rowFlex 已 wrap，390 自动换行不溢出。

## 修复判据

1280/390 select 的选中值完整可读，不产生横向溢出。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/defaults/defaults.module.css",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-770\"",
    "exit": 1,
    "output": "BUG-770 修复前断言失败"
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
