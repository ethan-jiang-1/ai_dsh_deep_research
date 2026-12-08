---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-742：Esc 直接丢弃脏方法草稿且不确认（其它离场路径均确认）

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：method-library/views.tsx

## 症状

输入草稿后 Esc：summary/editor 消失，无 confirm；同一脏草稿切 tab / 切会话 / 关 hub / 新研究 4 条路径均弹「放弃未保存的修改？」。

## 复现

guard2-after-escape；guard3 对照。

## 根因（已证）

views.tsx 的 onCancel 直接调用，绕过 confirmDiscard。

## 修法

Esc 走统一离场守卫，与其它路径一致确认。

## 修复判据

脏草稿 Esc 弹确认；干净草稿 Esc 直接关。

## 证据

runtime/exploratory/shots/guard2-after-escape.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-742\"",
    "exit": 1,
    "output": "capture keydown 守卫缺失，用例红"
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
