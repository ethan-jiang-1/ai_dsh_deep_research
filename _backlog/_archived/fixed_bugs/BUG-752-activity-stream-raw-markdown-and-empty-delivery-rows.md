---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-752：活动流露出原始 markdown 链接，交付声明行无对象

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：lib/events/activity-fold.ts

## 症状

活动流展开后 3 条并列 `📦 交付声明` 无文件名/对象；`💬` 行把 `[readable-v1.md] (drt_…)` 原样露出。

## 复现

st-members-activity / st-members2。

## 根因（已证）

activityPresent 无 payload；messageTextOf 只去 **/反引号，不去链接。

## 修法

活动摘要剥离/渲染 markdown 链接，交付声明带文件名/路径。

## 修复判据

活动流不出现裸 `[]` + `(...)`；交付行可识别对象。

## 证据

runtime/exploratory/shots/st-members-activity.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/activity-fold.ts",
    "packages/deep-research-pack/src/client/locales/zh-fold.ts",
    "packages/deep-research-pack/src/client/locales/en-fold.ts",
    "tests/run/shared/activity-fold.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/shared/activity-fold.spec.ts --test-name-pattern \"BUG-752\"",
    "exit": 1,
    "output": "活动流裸出 [readable-v1.md] (...) 且交付声明无对象"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/shared/activity-fold.spec.ts"
  }
}
```
