---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-572：`runVersionFaceOf` 漏认英文 `plan_version: vN`，导致状态栏误报「plan 版本未声明」并漏报快照号异常

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — planVersionsOf 正则同时匹配中文「图版本」与英文 plan_version，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
与 `planIndex` 同时支持 `图版本` 与 `plan_version` 不同，`run-version.ts` 中的 `runVersionFaceOf` 仅识别中文 `图版本`。当 `plan.md` 使用英文 `plan_version: v2` 时，即使 `plan/v2.md` 等未来/同号快照已存在，`runVersionFaceOf` 仍返回 `currentPlanVersion: null`、`recordedPlanVersion: null`、`snapshotAnomaly: []`，并在状态页展示「plan 版本未声明」。

## 分诊与授权
- 严重级：P2（英文计划文档的版本声明与快照编号异常检测彻底失效，且与同仓 `planIndex` 口径分裂）
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/run-version.ts`（`planVersionsOf`）vs `packages/deep-research-pack/src/lib/plan/plan-index.ts`
- DSH 不变量：同一字段的双语版本声明在 `plan-index` 与 `run-version` 之间不得双轨分裂
- 触及面：`packages/deep-research-pack/src/lib/run/run-version.ts`、`ResearchStatusTab.tsx`
- 授权：待定（需统一复用 `plan-index` 或共享版本头提取函数）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch3.mjs` `B3_runVersionMissesEnglishPlanVersion`。

实测输入：`planText = "# Plan\nplan_version: v2\n..."`，`planSnapshotNames = ['v1.md', 'v2.md']`：
```json
{
  "planIndexGraphVersion": "v2",
  "runVersionFaceCurrentPlanVersion": null,
  "runVersionFaceRecordedPlanVersion": null,
  "runVersionFaceSnapshotAnomaly": [],
  "runVersionFaceLabel": "plan 版本未声明 · v1 版本账 · 交付未见证"
}
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/lib/run/run-version.ts` 中的 `planVersionsOf` 仅匹配中文 `图版本` 正则，未适配 `plan_version`，也没有复用 `plan-index.ts` 已有的版本字段解析逻辑。

## 牵出的失败类
同一研究工件头字段在两个 `lib/run` 与 `lib/plan` 解析器中分别手写正则，英文切换时只改了一处导致半边失明。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/run-version.ts",
    "tests/cockpit/lib/run/run-version.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/run/run-version.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-572：英文 plan_version: v2 被 runVersionFaceOf 漏认成 missing"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/run/run-version.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/run-version.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
