---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-734：从全屏精读台点「分屏看状态」摧毁三栏 studio（TOC 与 inspector 消失）

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：ResearchFinalTab / rightbar-nav preferNewPane

## 症状

studio 态 toolbar 1279px、TOC 220 + inspector 330；点击一次「分屏看状态」后报告列 639px，`final-studio-toc` 与 `final-studio-inspector` 双双消失，面板仍 fullscreen，inspector 直到关闭状态页签都不可达。

## 复现

打开终稿（自动全屏）→ 分屏看状态；对比前后 data-final-layout/TOC/inspector。证据 fin13-before/after。

## 根因（已证）

studioActive = isFullscreen && rootWidth >= 960；preferNewPane 把状态页签作为新 pane 打开，同一 fullscreen 面板下 studio 布局被替换，未保留 TOC/inspector。

## 修法

分屏看状态时保留 studio 三栏（状态页签作为独立 pane 或复用 inspector），或显式退出 fullscreen 再分屏。

## 修复判据

点击后 TOC 与 inspector 仍在（或显式切换为有 TOC/inspector 的布局）；状态页签可用。

## 证据

runtime/exploratory/shots/fin13-before-split.png / fin13-after-split.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-734\"",
    "exit": 1,
    "output": "BUG-734 源码/打印契约断言在修复前失败（实现回退可复现）"
  },
  "green": {
    "command": "node --import tsx/esm runtime/exploratory/drive.ts verify-fixes",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  }
}
```
