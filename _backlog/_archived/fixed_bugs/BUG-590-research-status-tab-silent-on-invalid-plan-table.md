---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-590：`ResearchStatusTab` 对表结构 `invalid` 的损坏 `plan.md` 完全静默，零告警提示

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — ResearchStatusTab 对 table.status === invalid 的损坏 plan.md 显示双语 statusPlanInvalid 告警，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当已绑定 run 的 `plan.md` 文件非空且带版本头（例如 `图版本：v1` + 缺少必要列或语法畸形的表格 `| badcol | another |`），`planIndex(plan).table.status === 'invalid'` 且 `nodes.length === 0`。然而与「研究图谱」显式报警不同，「研究状态」页签没有任何提示或警告告知用户计划表无法解析。

## 分诊与授权
- 严重级：P2（状态观测主面在 `plan.md` 结构损坏时静默吞错，用户只能在点开「研究图谱」后才发现计划表不可解析）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-status/status-state.ts`（`planIssueKeyOf`）与 `ResearchStatusTab.tsx`
- DSH 不变量：非空文本工件存在结构解析失败时，观测面应显式露出问题提示而非静默装作正常
- 触及面：`status-state.ts`、`ResearchStatusTab.tsx`
- 授权：待定（接入 `planIndex(planText).table.status === 'invalid'` 检查并复用提示文案）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch6.mjs` `L2_boundStatusHidesInvalidProtocolAndPlan`。

实测输出（已绑定 `drt_demo` 且 `plan.md` 为 `图版本：v1\n\n| badcol | another |\n| --- | --- |\n| 1 | 2 |\n`）：
`protocol.json` 正确提示「契约无效」，而对同束坏 `plan.md`：
```json
{
  "mentionsProtocolInvalid": true,
  "mentionsPlanInvalid": false
}
```

## 根因（假设 → 已证）
已证：`planIssueKeyOf` 只检查 `artifactReadIssueOf(reads.plan)`（`empty` / `unreadable`），未检查非空 `plan.md` 的 `planIndex(text).table.status === 'invalid'`（可对比 `protocol.json` 的处理方式）。

## 牵出的失败类
只检文件是否非空与 IO 可读，未把下游结构解析（`planIndex`）的 `invalid` 状态同步反馈到状态摘要横幅。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/status-state.ts",
    "packages/deep-research-pack/src/client/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-status/status-state.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-status/status-state.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-590：plan.md 可读但表格 invalid 时 planIssueKeyOf 返回 null，状态页毫无告警"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-status/status-state.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/status-state.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
