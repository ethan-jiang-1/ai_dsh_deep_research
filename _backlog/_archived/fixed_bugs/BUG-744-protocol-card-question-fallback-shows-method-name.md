---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-744：question.md 缺失/为空时「查清什么」显示方法名「格局调研」

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：ProtocolCard.tsx scopePromise

## 症状

删/清空 question.md 后，状态页 ProtocolCard「查清什么」显示 `格局调研`（method.library_name），而非缺失/读取失败；同时有 question 缺失通知。

## 复现

mutation-question-missing → status 卡。

## 根因（已证）

`scopePromise = questionLine ?? methodLabel`，把方法名当问题兜底。

## 修法

questionLine 缺失时显示显式「问题未读取/缺失」，不要把方法名冒充问题。

## 修复判据

缺失/空问题显示明确占位/错误，不再出现方法名。

## 证据

runtime/exploratory/shots/mutation-question-missing-1280x800.json

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/ProtocolCard.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-status/protocol-radar.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-status/protocol-radar.spec.ts --test-name-pattern \"BUG-744\"",
    "exit": 1,
    "output": "questionLine=null 时「查清什么」显示方法库名「格局调研」"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/protocol-radar.spec.ts"
  }
}
```
