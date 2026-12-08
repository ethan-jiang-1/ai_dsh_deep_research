---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-746：方法库预览原样显示 `**` markdown

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：MethodLibraryView 预览

## 症状

「格局调研」预览把 `**只钻一遍**`、`**先对齐单位口径**` 原样显示。

## 复现

methods-preview / text-sweep；hub-methods。

## 根因（已证）

预览按纯文本渲染 canonical 方法字段。

## 修法

同上：markdown 渲染或剥离。

## 修复判据

不得出现裸 `**`。

## 证据

runtime/exploratory/shots/methods-preview.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/shared/text-fold.ts",
    "packages/deep-research-pack/src/client/method-library/views.tsx",
    "tests/cockpit/lib/shared/text-fold.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/shared/text-fold.spec.ts --test-name-pattern \"BUG-746\"",
    "exit": 1,
    "output": "方法库预览仍含 ** 标记"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/shared/text-fold.spec.ts"
  }
}
```
