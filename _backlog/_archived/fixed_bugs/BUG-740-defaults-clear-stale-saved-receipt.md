---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-740：清除项目默认后仍显示旧的「已保存 · vN」回执

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：DefaultsPanel / defaults/store

## 症状

设 深度=深度档 → 显示「已保存 · v11」；清除后 v0、全自动，但回执仍「已保存 · v11」（v13 复现）。清除用了 pre-delete revision。

## 复现

defaults3-after-clear / defaults-after-clear；对照 research-defaults.json。

## 根因（已证）

clear 的结果回执使用删除前 revision；面板直接用 ok 回执。

## 修法

clear 回执用删除后的 revision/专用文案；补单测。

## 修复判据

clear 后回执显示 v0/已清除，不再残留旧版本号。

## 证据

runtime/exploratory/shots/defaults3-after-clear.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/defaults/store.ts",
    "tests/cockpit/client/defaults/defaults-store.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/defaults/defaults-store.spec.ts --test-name-pattern \"BUG-740\"",
    "exit": 1,
    "output": "clear 回执 revision=11（删除前）"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/defaults/defaults-store.spec.ts"
  }
}
```
