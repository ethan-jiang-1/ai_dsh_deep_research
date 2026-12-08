---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-751：未绑定状态页签同屏写「未开始/尚未确认」与「研究中，暂无可见动作」

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：statusNoActivity 文案

## 症状

未绑定/未开始会话：同屏 `未开始`、`尚未确认`、`本会话尚未绑定研究 run` 与「（研究中，暂无可见动作）」；语义自相矛盾。

## 复现

st-undeliv-top / st-undeliv-1280x800.json。

## 根因（已证）

空态文案固定写「研究中」，未按 unbound/idle 分支。

## 修法

unbound/idle 的空态措辞改为「尚未开始/未绑定」，与其它卡一致。

## 修复判据

同一状态页不出现互相否定的状态词。

## 证据

runtime/exploratory/shots/st-undeliv-top.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/StatusActivitySection.tsx",
    "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/locales/zh.ts",
    "packages/deep-research-pack/src/client/locales/en.ts",
    "tests/cockpit/client/research-tabs.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-tabs.spec.ts --test-name-pattern \"BUG-751\"",
    "exit": 1,
    "output": "未绑定态仍输出「研究中，暂无可见动作」"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-tabs.spec.ts"
  }
}
```
