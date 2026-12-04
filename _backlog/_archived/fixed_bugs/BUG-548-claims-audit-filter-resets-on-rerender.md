---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-548：`ClaimsAuditView` 在每次父级重刷 `summary.rows` 引用时重置用户筛选为「全部」

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — ClaimsAuditView 改以稳定 docKey 为复位键，同会话后台轮询不再重置用户风险筛选状态，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在终稿「核查清单」视图中，当用户点击「有风险 (N)」或「已支持 (N)」筛选胶囊并逐条核查时，只要父级 `ResearchFinalTab` 因 30 秒后台轮询、重试或悬停更新重新传入新的 `summary.rows` 引用（即使内容完全一致），用户已选的筛选态立刻被强制重置回「全部」。

## 分诊与授权
- 严重级：P2（筛选状态在用户审阅期间被意外重置，打断排查体验）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx`
- DSH 不变量：UI 局部交互状态连续性
- 触及面：`packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx:36-39`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — RTL 组件复测 `explore-rtl-probe.mjs`
边界：无外部依赖，纯 React 状态迁移

1. `ClaimsAuditView.tsx:36-39` 声明 `useEffect(() => { setFilter('all') }, [summary?.rows])`，依赖数组直接放了每次轮询/重读都会新建的对象引用 `summary?.rows`。
2. 实测输出（`explore-rtl-probe.mjs` `claimsFilterResetOnRerender`）：
   - 点击 `claims-filter-risk` 后：`activeBefore: "true", cardsBeforeRerender: 1`；
   - 以同等数据的新对象 `rerender` 后：`activeAfter: "false", cardsAfterRerender: 2`（风险筛选失效）。

## 根因（假设 → 已证）
已证：`useEffect` 以 `summary?.rows` 数组引用为依赖执行 `setFilter('all')`，在没有切换会话/目标终稿时错误触发复位。

## 牵出的失败类
- 同机制第 1 次｜处置：核查 `BriefView` / `ResearchGraphTab` 是否存在同样依赖新建数组/对象引用而重置页签内部局部状态的 effect

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：改由稳定 `docKey`（会话 + 终稿版本标识）或直接在父级用 `key={docKey}` 控制重设，而不是依赖每次轮询新建的 `summary?.rows`。

## 修复判据
1. 在相同 `docKey` 下后台重刷或 `rerender(summary)`，已选的 `risk` / `supported` 筛选保持不丢失。
2. 在 [tests/](../../../tests/) 补充 `ClaimsAuditView` 筛选保持回归单测。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx",
    "packages/deep-research-pack/src/client/research-final/StudioInspectorPane.tsx",
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-548：同 docKey 轮询刷新不得清零用户选中的风险筛选胶囊 ('false' !== 'true')"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/final-studio-sub.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
