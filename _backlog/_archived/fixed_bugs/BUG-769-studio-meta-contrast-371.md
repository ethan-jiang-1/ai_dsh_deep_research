---
status: 已修
severity: P2
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-769：证据路径与 TOC L3 小字对比度 3.71（< AA 4.5）

> 严重级别：P2｜发现：2026-12-09｜状态：已修（探索性第 5 轮 P2 收口）｜表面：studio-meta-contrast-371

## 症状

证据速览的路径行（11px）与 TOC L3 条目（11px）用 tertiary 令牌，实测对比度 3.71，低于小字 AA 4.5。

## 复现

真实通道/组件布局；证据见 `runtime/exploratory/findings/` 与 `shots/`。

## 根因（已证）

11px 小字用 --dsw-alias-label-tertiary 在浅色主题下对比度不足。

## 修法

两处 11px 小字改用 --dsw-alias-label-secondary，保持层级同时达到可读对比度。

## 修复判据

证据路径/TOC L3 的对比度 ≥4.5（或与 secondary 令牌一致），视觉层级仍低于正文。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.module.css",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-769\"",
    "exit": 1,
    "output": "BUG-769 修复前断言失败"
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
