---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-739：无主进行中 run 在 Hub 被标为「只读归档」

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：RunsView ownership/label

## 症状

`drt_sodium-ion-bess`（status 进行中、active location）无 owning session 时渲染「只读归档」+「只读打开终稿」；应按 run.location/ownership 显示「无会话/只读」。

## 复现

diag3-hub：无绑定会话的 active run 卡；read `data-hub-run-ownership="orphan"`。

## 根因（已证）

RunsView 把 orphan 折成「只读归档」，未区分 location=active 与 archive。

## 修法

归档标签只由 run.location 派生；orphan 单独显示「无会话/只读」并保留 Open final。

## 修复判据

active orphan 不显示归档；archived 仍显示归档。

## 证据

runtime/exploratory/shots/diag3-hub.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-hub/RunsView.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-739\"",
    "exit": 1,
    "output": "BUG-739 源码/打印契约断言在修复前失败（实现回退可复现）"
  },
  "green": {
    "command": "node --import tsx/esm runtime/exploratory/drive.ts hub",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  }
}
```
