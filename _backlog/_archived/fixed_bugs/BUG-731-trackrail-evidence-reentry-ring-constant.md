---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-731：已交付 run 的「挖掘」步永久带琥珀回边环与 ↺，与 `data-step-state="done"` 矛盾

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：研究状态 › TrackRail

## 症状

所有已交付 run 的 evidence 步渲染 dashed 琥珀环 + ↺（reentry=true），而 data-step-state=done；无 rerun 的 run 也一样，用户以为发生了回边/改稿循环。

## 复现

任意已交付 run 状态页签读取 `[data-step-reentry]`：evidence 恒 true；`st-verify-legend`。

## 根因（已证）

`reentry = hasFace && loopOn && key === "evidence"`，`loopOn = anchors[1].state !== "upcoming"`；交付后 anchors[1] 恒非 upcoming，导致常量 true。

## 修法

回边条件应要求真实 rerun 证据（如 versions≥2/rerun 事件），而非仅交付审阅锚点出现。

## 修复判据

无 rerun 的已交付 run reentry=false；真实 rerun run 仍显示。

## 证据

runtime/exploratory/shots/st-verify-legend.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/TrackRail.tsx",
    "tests/cockpit/client/research-status/protocol-radar.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-status/protocol-radar.spec.ts --test-name-pattern \"BUG-731\"",
    "exit": 1,
    "output": "v1 已交付 run 的 evidence 步带 data-step-reentry=\"true\""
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
