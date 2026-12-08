---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-755：readiness v1 旧格式被显示为「声明缺失或不可读」，无非法明细

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：readinessOfSources / StatusRecoveryBanners

## 症状

sodium run 的 review/readiness.json 是合法 JSON（version 1, PASS, round 3），UI 显示「结构化 readiness 声明缺失或不可读」并 Retry；实际是 version 必须为 2/counts 必填的 schema 非法。

## 复现

sodium-status；对照 readiness.json。

## 根因（已证）

banner 文案把所有 `source: invalid` 折成 missing/unreadable，未透出 parser detail。

## 修法

invalid 分支显示具体非法原因（version/counts），与 missing/unreadable 分流。

## 修复判据

非法 v1 显示「不合法：version 必须为 2…」；缺失/不可读仍各自文案。

## 证据

runtime/exploratory/shots/sodium-status.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/status-state.ts",
    "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/research-status/status.module.css",
    "tests/cockpit/client/research-status/status-state.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-status/status-state.spec.ts --test-name-pattern \"BUG-755\"",
    "exit": 1,
    "output": "readiness invalid notice 无 parser detail，用例红"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/status-state.spec.ts"
  }
}
```
