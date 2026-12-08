---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-764：delivered.json 非法/空/读失败只显示泛化回执错误，无修复明细

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：receipt-invalid-detail-missing

## 症状

delivered 回执 JSON 非法时只显示「交付回执不合法」+重试；空文件/不可读也共用泛化文案，用户不知道是 JSON 坏、字段错还是权限问题。

## 复现

driver 真实通道 / 组件视图；证据见 `runtime/exploratory/` 对应截图与 JSON。

## 根因（已证）

receiptIssueKeyOf 只给一个 key，reads.receipt 的 invalid/empty/unreadable 三态没有各自明细。

## 修法

按 reads.receipt 三态分别渲染 `statusReceiptInvalidDetail` / `statusReceiptEmptyDetail` / `statusReceiptReadFailedDetail`。

## 修复判据

invalid/empty/unreadable 三种回执均显示对应明细；dangling 不误显示。

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-764\"",
    "exit": 1,
    "output": "receipt detail 行不存在，用例红"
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
