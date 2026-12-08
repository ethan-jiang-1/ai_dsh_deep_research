---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-747：英文主 tab 标签被关闭钮覆盖（Final rep… / Research Stat… / Claims…）

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：右侧页签条 CSS

## 症状

EN 1280：终稿 tab 显示 `Final rep`，研究状态显示 `Research Stat`；390 下 `Claims (13)` label cw54/sw77、`Research Status` cw80/sw99，无 title/aria 兜底。zh 标签短所以不暴露。

## 复现

en-split / en-tabs；量 tab label clientWidth/scrollWidth。

## 根因（已证）

tab 固定 100px 宽 + 关闭钮覆盖标签；未预留关闭钮宽度/未加 ellipsis+title。

## 修法

tab 宽度按内容/可用空间分配；关闭钮独立占位；截断时加 title/tooltip。

## 修复判据

EN 1280/1024/390 下主 tab 标签完整或可 hover 读全文。

## 证据

runtime/exploratory/shots/en-split.png；en-tabs-1280x800.json

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/locales/en.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx",
    "checks/lib/shared/web-ui-nav.ts",
    "probes/browser/cdp-probe.ts",
    "checks/smoke/snapshot-replay.entry.ts"
  ],
  "red": {
    "command": "node --import tsx/esm checks/smoke/cockpit-locale.entry.ts",
    "exit": 1,
    "output": "EN tab 标签被关闭钮裁切 + Claims 计数溢出"
  },
  "green": {
    "command": "node --import tsx/esm checks/smoke/cockpit-locale.entry.ts",
    "exit": 0
  },
  "guard": {
    "path": "checks/smoke/cockpit-locale.entry.ts"
  }
}
```
