---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-754：八个透镜抽屉按钮共用同一可访问名，无法区分透镜

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：研究打法与偏好 › 8 视角抽屉

## 症状

每个透镜行按钮的 accessible name 都是「以此透镜发起研究」/「Draft with lens」，无透镜名/aria-label；读屏与键盘用户无法知道选哪个。

## 复现

hub-lens / a11y 审计；lensTexts。

## 根因（已证）

按钮文案通用，未把透镜名并入 aria-label。

## 修法

aria-label 包含透镜名（如「以『官方口径』透镜发起研究」）。

## 修复判据

八个按钮的 accessible name 两两不同。

## 证据

runtime/exploratory/shots/lens-drawer.png；a11y-1280x800.json

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-hub/LensesView.tsx",
    "tests/cockpit/client/research-hub-panel.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-hub-panel.spec.ts --test-name-pattern \"BUG-754\"",
    "exit": 1,
    "output": "8 个透镜按钮 aria-label 完全相同"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-hub-panel.spec.ts"
  }
}
```
