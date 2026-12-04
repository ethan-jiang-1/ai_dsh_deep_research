---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-577：`@` 引用触发器与引用解析器全线排斥 `N#` 计划节点 ID，只识别 `W#` 系列

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — research-references 与命令引导正则统一接受 [WN] 系列计划节点 ID，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
`planIndex()` 支持并解析 `N1`、`N2.1` 等 `N` 系列计划节点 ID，但 `@` 输入触发器（`registerResearchTriggers`）与正文引用芯片解析器（`parseResearchRefToken`、`findNextResearchRef`、`researchReferenceRule`）均硬编码只认 `W` 开头节点：
1. `plan.md` 同时包含 `N1` 与 `W1` 时，`@` 补全候选只返回 `W1`，彻底漏掉 `N1`；
2. 用户或消息正文中的 `@drt_<slug>/N1` 既不会被 `findNextResearchRef` 识别，也无法被 `researchReferenceRule` 渲染成可点击引用芯片。

## 分诊与授权
- 严重级：P2（当 Lead 在 `plan.md` 使用 `N#` 节点编号体系时，计划节点 `@` 补全与引用跳转链整条失效）
- 表面 / 边界：`packages/deep-research-pack/src/lib/events/research-references.ts`、`packages/deep-research-pack/src/client/research-triggers.tsx`
- DSH 不变量：计划节点引用格式应与 `plan-index.ts` 合法节点 ID 族保持一致
- 触及面：`research-references.ts`、`research-triggers.tsx`、`ResearchGraphTab.tsx`
- 授权：待定（需对齐允许的节点 ID 前缀，如 `W|N`）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch3b.mjs` `B1_nSeriesNodesRejected`。

实测输出（`plan.md` 含 `N1` 与 `W1`）：
```json
{
  "planIndexNodeIds": ["N1", "W1"],
  "parsedN1": null,
  "parsedW1": { "kind": "plan_node", "slug": "alpha", "nodeId": "W1", "raw": "@drt_alpha/W1" },
  "findNextResearchRefSkipsN1": { "start": 23, "end": 36, "target": { "nodeId": "W1" } },
  "triggerCandidateLabels": ["e1.md", "W1"]
}
```

## 根因（假设 → 已证）
已证：`research-references.ts` 与 `research-triggers.tsx` 的节点 ID 匹配规则只允许 `W[1-9]...`，排斥 `planIndex()` 正常产出的 `N...` 节点 ID。

## 牵出的失败类
上游解析器（`planIndex`）扩展了命名空间或前缀后，下游引用触发与解析正未同步放行。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-references.ts",
    "tests/cockpit/lib/events/research-references.spec.mjs",
    "tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/events/research-references.spec.mjs tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-577：N2 与 N2.1 节点在 @ 引用解析中被拒绝"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/events/research-references.spec.mjs tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/events/research-references.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
