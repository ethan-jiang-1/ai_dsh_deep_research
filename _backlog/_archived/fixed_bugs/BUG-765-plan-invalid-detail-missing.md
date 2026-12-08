---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-765：plan.md 非法时只报「计划文件非法」无 parser 明细

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：plan-invalid-detail-missing

## 症状

plan.md 表格/节点列不合法时，状态页只显示 `statusPlanInvalid` 泛化文案；用户不知道是表头、节点列还是空文件。

## 复现

driver 真实通道 / 组件视图；证据见 `runtime/exploratory/` 对应截图与 JSON。

## 根因（已证）

StatusNotice 只有 key（readiness 已有 detail，计划没有），collectStatusNotices 不携带 plan 明细。

## 修法

StatusNotice 增 `detailKey`；plan invalid/empty 分别带 `statusPlanInvalidDetail`/`statusPlanEmptyDetail`，UI 渲染可翻译明细。

## 修复判据

plan invalid/empty 的 notice 均显示对应明细；readiness/review detail 不回归。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/status-state.ts",
    "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-status/status-state.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-status/status-state.spec.ts --test-name-pattern \"BUG-765\"",
    "exit": 1,
    "output": "plan notice 无 detailKey，用例红"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/status-state.spec.ts"
  }
}
```
