---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-763：核查清单筛选切换视图后静默重置，隐藏已核实主张

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：claims-filter-resets-on-view-switch

## 症状

在核查清单选「全部 13 条」→ 切到证据速览/审计视图 → 回到核查清单，筛选被重置为「存疑/未核查 7 条」，6 条已核实主张再次被隐藏，且无任何提示。

## 复现

driver 真实通道 / 组件视图；证据见 `runtime/exploratory/` 对应截图与 JSON。

## 根因（已证）

ClaimsAuditView 的 filter 是组件内 useState；视图切换/检查器切换会卸载重挂，defaultClaimFilterOf 重新生效。

## 修法

把 filter 提升为 ResearchFinalTab 受控状态（`filter`/`onFilterChange`），文档切换时由组件 effect 重置默认，用户选择跨重挂保留。

## 修复判据

选「全部」→切证据/审计→回核查清单仍为全部 13 条；换版本/文档时仍回落风险筛选。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx",
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-763\"",
    "exit": 1,
    "output": "filter 仍为组件内 useState，用例红"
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
