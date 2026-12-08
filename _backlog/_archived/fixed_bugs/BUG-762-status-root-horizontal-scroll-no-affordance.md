---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-762：窄分屏状态页横向溢出无可见滚动提示

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：status-root-horizontal-scroll-no-affordance

## 症状

1280 分屏状态栏只有约 270px，议题矩阵/队员/承诺卡等内容横向溢出，右列被裁且滚动条不可见，用户不知道可横向滚动。

## 复现

driver 真实通道；见 `runtime/exploratory/shots/` 对应截图。

## 根因（已证）

`.root` 有 overflow-x:auto 但滚动条在 macOS 上为 overlay，内容溢出无 affordance；矩阵提示只覆盖矩阵，不覆盖整页。

## 修法

状态根 `.root` 显式 `scrollbar-width: thin` 并给 webkit 滚动条 6px 高/宽，横向溢出时可见。

## 修复判据

窄分屏状态页横向溢出时出现可见滚动条，可滚动看到被裁内容。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/status.module.css",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-762\"",
    "exit": 1,
    "output": "status root scrollbar 断言失败"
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
