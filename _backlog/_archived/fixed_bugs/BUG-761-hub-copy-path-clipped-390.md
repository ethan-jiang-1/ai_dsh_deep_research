---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-761：Hub 卡片「复制路径」在 390 被裁成「复制路」

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：hub-copy-path-clipped-390

## 症状

390 Hub 每张 run 卡底部第三个按钮显示「复制路」，最后一个字被按钮自身宽度裁掉；点击仍复制路径但标签不完整。

## 复现

driver 真实通道；见 `runtime/exploratory/shots/` 对应截图。

## 根因（已证）

ghost sm Button 在卡片底部三个按钮并排时宽度被压到内容以下，且无最小宽/nowrap；标签被截断。

## 修法

给复制按钮 `copyPathBtn` 最小宽 84px、nowrap、居中，并补 `title` 全称。

## 修复判据

390/350 下复制按钮完整显示「复制路径」，点击复制行为不变。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-hub/RunsView.tsx",
    "packages/deep-research-pack/src/client/research-hub/hub.module.css",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-761\"",
    "exit": 1,
    "output": "copyPathBtn min-width 断言失败"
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
