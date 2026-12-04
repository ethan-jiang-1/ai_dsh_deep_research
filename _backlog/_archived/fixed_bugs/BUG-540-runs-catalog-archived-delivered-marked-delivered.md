---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-540：`scanRunsCatalog` 把 `archive/` 中已交付或审过的档案标成 `delivered`/`reviewed_*` 而非 `archived`

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — scanRunsCatalog deriveStatus 将 archive 位置置为高优先级，不被 delivered 或审查 verdict 覆盖，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
工作区 `archive/` 目录下已归档且曾交付（含 `delivered.json`）或已通过评审的 `drt_*` 研究档案，在 `scanRunsCatalog()` 中返回 `status: "delivered"`（或 `reviewed_*`），几乎永远无法命中 `status: "archived"` 分支。

## 分诊与授权
- 严重级：P2（归档桶中完整交付过的档案状态被覆盖，后续依赖 `status === 'archived'` 的分组/过滤/徽标判定失真）
- 表面 / 边界：`packages/deep-research-pack/src/lib/workspace/runs-catalog.ts` 状态折算
- DSH 不变量：D28 操作桶语义与目录扫描状态一致性
- 触及面：`packages/deep-research-pack/src/lib/workspace/runs-catalog.ts:91-105`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — 直接用仓内真实夹具 `tests/fixtures/client-load-home/workspace/research-workspace` 运行 `scanRunsCatalog`（`explore-lib-probe-2.mjs`）
边界：任意已交付且移入 `archive/drt_*` 的档案

实测输出：
```json
{
  "slug": "cn-open-vs-us-closed-agentic",
  "location": "archive",
  "delivered": true,
  "reviewVerdict": "absent",
  "status": "delivered"
}
```
在 `runs-catalog.ts:91-105` 的 `deriveStatus()` 中：
- 第 99 行先检查 `if (args.delivered) return 'delivered'`；
- 第 100–102 行检查 `reviewVerdict`；
- 第 103 行才检查 `if (args.location === 'archive') return 'archived'` —— 由于进入 `archive/` 的完成态档案通常带有 `delivered.json` 或 `review` 结果，第 103 行被前面的分支短路而无法触达。

## 根因（假设 → 已证）
已证：`deriveStatus()` 先判断 `delivered` / `reviewVerdict`，把 `location === 'archive'` 排在了最后（与上方第 98 行先判断 `args.location === 'abandoned'` 不对称）。

## 牵出的失败类
- 同机制第 1 次｜处置：核对 Hub `RunsView` 的状态徽标与筛选器是否依赖 `run.status === 'archived'` 与 `run.location === 'archive'` 的区分语义

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：明确归档桶归档后 `status` 应优先返回 `'archived'`（若 UI 仍需展示曾经交付，已有布尔字段 `entry.delivered` 与 `reviewVerdict` 保留），将 `if (args.location === 'archive') return 'archived'` 提至 `delivered` 之前。

## 修复判据
1. 对 `tests/fixtures/client-load-home/workspace/research-workspace/archive/drt_cn-open-vs-us-closed-agentic` 扫描返回 `status: 'archived'` 且保留 `delivered: true`。
2. 补充针对 `archive/` 中已交付/已审过的档案状态断言。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/runs-catalog.ts",
    "tests/cockpit/lib/workspace/runs-catalog.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/workspace/runs-catalog.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-540：archive/ 下含 final/review 的 run 必须归类为 archived ('reviewed_pass' !== 'archived')"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/workspace/runs-catalog.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/workspace/runs-catalog.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
