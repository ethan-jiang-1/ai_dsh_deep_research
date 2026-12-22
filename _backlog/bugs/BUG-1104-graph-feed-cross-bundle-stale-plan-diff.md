---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1104：useGraphFeed 切换同含 plan/v1.md 的 bundle 时残留旧 snapshotPlan，渲染跨 bundle 伪 planDiff

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.03 跨会话/跨 bundle 串台审计。

## 症状

在 `diff` 视图看完 `bundleA`（`latestSnapshot === 1`）后切到同样存在 `plan/v1.md` 的 `bundleB`，`snapshotPlan` 未清空且 `useEffect` 依赖漏掉 `activeBoundSlug` 与 `viewRef`，最终展示 `planDiffOf(bundleA_v1, bundleB_current)`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack client（graph-state.ts:97-98,142 · useGraphFeed.ts:206-226） / ② 行为
- DSH 不变量：fail-loud — 禁止跨 bundle 混拼视图数据
- 触及面：驾驶舱图视图
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：`plan-loading`/`plan-ready` 未复位 `snapshotPlan`，且 snapshot 加载 `useEffect` 依赖数组缺少 `activeBoundSlug`、`viewRef`。

## 牵出的失败类

同机制第 2 次（跨 bundle 状态泄漏）｜处置：类修。

## 修法

在 `plan-loading` 及切换 `activeBoundSlug` 时清空 `snapshotPlan`，并补齐 `useEffect` 依赖与请求取消令牌。

## 修复判据

- `bundleA` → `bundleB`（均有 `plan/v1.md`）切换后，diff 必须严格对比 `bundleB_v1` 与 `bundleB_current`。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-graph/graph-state.ts",
    "packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts",
    "tests/cockpit/client/research-graph/graph-state.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1104\" tests/cockpit/client/research-graph/graph-state.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-1104：切换 bundle 进入 plan-loading 时必须清空旧 snapshotPlan"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1104\" tests/cockpit/client/research-graph/graph-state.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-graph/graph-state.spec.ts"
  }
}
```
