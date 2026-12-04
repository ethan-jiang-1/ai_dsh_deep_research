---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-584：`ResearchGraphTab` 版本轨当 `plan/vN.md` 与当前 `plan.md` 同号时错选同号快照对比，差异视图谎报零变更

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — useGraphFeed latestSnapshot 在比对上一版本时显式排除同号 >= planVersion 快照，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当 `plan.md` 已推进到 `图版本：v2` 且 `plan/` 目录下同时存在 `v1.md`（真正上一版）和因快照提前写入导致的同号 `v2.md`（即 `run-version.ts` 所定义的 `snapshotAnomaly`）时，`ResearchGraphTab` 的版本轨选出最新数字快照 `plan/v2.md`（展示 `"看 v2 旧图"`），并在点击 `"看差异"` 后拿 `plan.md`（v2）与 `plan/v2.md`（v2）自己比自己，渲染 `"结构差异（v2 → 当前）· 2 保留"`，完全漏掉相对 `v1.md` 的新增/修改节点。

## 分诊与授权
- 严重级：P2（真实多波次运行一旦因异常写入同号或超前 `plan/vN.md` 快照，图谱“看旧图 / 看差异”退化成同版自比，掩盖实际计划演进）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts`、`ResearchGraphTab.tsx`、`GraphVersionRail.tsx`
- DSH 不变量：差异基线快照应严格选取 `< currentPlanVersion` 的最高版本（如无更小版本应明确提示无上一版快照，不得拿同号或未来快照自比）
- 触及面：`useGraphFeed.ts`、`ResearchGraphTab.tsx`
- 授权：待定（选基线快照时按 `version < currentVersion` 过滤或显示异常告警）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch4b.mjs` `H3_diffV2vsV2`。

实测输出（`plan.md` 为 `v2` 含 `W1/W2`，`plan/` 含 `v1.md`（仅 `W1`）与 `v2.md`（同 `v2`））：
```json
{
  "diffBtnText": "收起差异",
  "railText": "版本轨（只读）：当前 plan v2 | 当前图 | 看 v2 旧图 | 收起差异 | 结构差异（v2 → 当前） | 2 保留 | 保留 2 个节点"
}
```

## 根因（假设 → 已证）
已证：`useGraphFeed.ts` 从 `plan/` 目录取最大编号 `v*.md` 作为对比旧图，未参考 `plan.md` 自身版本号过滤掉 `>= currentPlanVersion` 的同号/超前异常快照。

## 牵出的失败类
只按目录最大文件名挑“上一版本”，未结合主文档当前版本号排除同号或超前异常快照。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts",
    "tests/cockpit/client/research-graph/graph-feed-behavior.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-graph/graph-feed-behavior.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-584：存在 plan/v2.md 且当前为 v2 时图谱版本轨对比 v2 自身显示零变更"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-graph/graph-feed-behavior.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-graph/graph-feed-behavior.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
