---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-756：分屏里点引用把报告列再拆成 287px

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：CitationHoverLayer/StudioInspectorPane split

## 症状

575px 报告栏点引用后再次拆分为报告 287 / 证据 288（1280），正文窄到不可读；390 同 pane 全宽则正常。

## 复现

fin16-evidence / fin-07-studio。

## 根因（已证）

引用打开无「已有证据栏/窄栏」判定，盲目 split。

## 修法

已有 inspector/窄栏时复用而非再拆；最小列宽阈值。

## 修复判据

1280 分屏点引用后报告 ≥480px 或复用既有 inspector。

## 证据

runtime/exploratory/shots/fin16-evidence.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-756\"",
    "exit": 1,
    "output": "preferNewPane 恒 true，用例红"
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
