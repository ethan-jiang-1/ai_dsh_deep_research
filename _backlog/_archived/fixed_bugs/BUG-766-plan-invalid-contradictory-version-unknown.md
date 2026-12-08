---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-766：plan.md 非法时同屏再显示「计划版本未知」矛盾文案

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：plan-invalid-contradictory-version-unknown

## 症状

plan 非法时状态页既显示「计划文件非法/空」notice，又在交付摘要里显示「计划版本未知」，两句话对同一事实给出不同解释。

## 复现

driver 真实通道 / 组件视图；证据见 `runtime/exploratory/` 对应截图与 JSON。

## 根因（已证）

ResearchStatusTab 在 planIssueKey !== null 时无条件渲染 statusPlanVersionUnknown，而 notice 已覆盖 plan 异常。

## 修法

删除该无条件文案；plan 异常只由 notice（带明细）表达，版本未知不再冒充第二原因。

## 修复判据

plan invalid/empty 只出现一条带明细的 plan notice，不再出现「计划版本未知」。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-766\"",
    "exit": 1,
    "output": "statusPlanVersionUnknown 仍存在，用例红"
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
