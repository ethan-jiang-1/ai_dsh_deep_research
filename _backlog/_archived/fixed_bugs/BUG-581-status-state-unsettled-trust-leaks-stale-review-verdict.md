---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-581：`reduceStatusFeed` 在 `unsettled-trust` 状态迁移时保留旧版 `reviewVerdict`/`reviewDetail`/`error` 脏残留

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — reduceStatusFeed 在 unsettled-trust 态归零遗留 reviewVerdict/reviewDetail/error，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当 `ResearchStatusTab` 曾绑定到一个已读取过审查结论与报错的旧 run（`reviewVerdict: 'fail'`, `reviewDetail: 'Old detail'`, `error: 'Old err'`），随后在同一会话信任状态转为 `{ kind: 'unsettled-trust' }`（未确认归属/分叉等待窗口）时，`reduceStatusFeed` 会清零部分读取现场，却原样保留上一个 run 遗留的 `reviewVerdict`、`reviewDetail` 与 `error`。

## 分诊与授权
- 严重级：P2（会话归属未定/重新分叉过渡期可能继续透出旧审查 FAIL 与旧错误信息，违背信任守卫清洁语义）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-status/status-state.ts`（`case 'unsettled-trust'`）
- DSH 不变量：当运行信任边界切换为 `unsettled` 时，依赖旧 bundle 读取出的裁决/错误态必须一并清空，不得串台显示
- 触及面：`packages/deep-research-pack/src/client/research-status/status-state.ts`
- 授权：待定（在 `unsettled-trust` 分支显式重置 `reviewVerdict: null`、`reviewDetail: null`、`error: null`）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch3c.mjs` `D4_statusUnsettledKeepsStaleVerdict`。

实测输出：
```json
{
  "s1ReviewVerdict": "fail",
  "s2AfterUnsettledReviewVerdict": "fail",
  "s2AfterUnsettledReviewDetail": "Old detail",
  "s2AfterUnsettledError": "Old err"
}
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/research-status/status-state.ts` 的 `case 'unsettled-trust'` 分支漏掉了对 `reviewVerdict`、`reviewDetail` 与 `error` 的归零。

## 牵出的失败类
状态机 `reset` / `unsettled` 迁移只重置最早期的字段，后续迭代加上的 `reviewVerdict`/`reviewDetail`/`error` 被遗漏而跨态残留。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/status-state.ts",
    "tests/cockpit/client/research-status/status-state.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-status/status-state.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-581：unsettled-trust 迁移后状态对象仍保留旧 PASS 审查结论与 error 文本"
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
