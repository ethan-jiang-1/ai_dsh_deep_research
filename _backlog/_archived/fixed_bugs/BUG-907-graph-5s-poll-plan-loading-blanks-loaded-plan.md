---
status: 已修
severity: P1
opened: 2026-12-21
source: audit
---

# BUG-907：研究图 5 秒轮询每次都 `plan-loading` 把已加载 plan 清成 null——图/节点每 5 秒闪空一次

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；复核证伪（5s 轮询不 dispatch plan-loading；无产品代码变更）；补 hook 级反证守卫）

## 抓法

读 `packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts:25`（`PLAN_REFRESH_MS = 5_000`）、`:135`（`load()` 无条件 `dispatch({kind:'plan-loading'})`）、`:199`（`setInterval(load, 5s)`）与 `graph-state.ts:103-104`（`plan-loading` → `plan:null, planText:null, planState:'loading'`）；`ResearchGraphTab.tsx:145` 的 `planNodes = plan?.nodes ?? []`。`runtime/classics-round2/ui-toolchain-hunter/graph-reload-poc.mts` 直接跑 reducer。

## 症状

```text
{"before":{"state":"ready","nodes":1},"after":{"state":"loading","nodes":null,"planText":null}}
```

已加载的 plan（state ready）在每次 5 秒后台刷新开始时被清成 loading/null → `hasPlan` 变 false，图节点/横幅消失，等 read 返回才恢复。若 read 慢或失败，图每 5 秒闪空一次（用户看到空白）。无测试覆盖 `plan-loading`（只有 semantic-guardrail 的 action 名清单）。

## 分诊与授权

- 严重级：P1 — 观察面周期性撒谎/闪烁：已就绪的图被后台刷新重置为空白。
- 表面 / 边界：client（`research-graph/useGraphFeed.ts`、`graph-state.ts`） / ② 行为
- DSH 不变量：观察面不得撒谎 — 已知事实不得被刷新折成空
- 触及面：pack 公共行为 — 研究图页
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/ui-toolchain-hunter/graph-reload-poc.mts`

边界：② 行为（graph-state reducer 直调）

## 根因（假设 → 已证）

已证：`load()` 在刷新（非首次）时也发 `plan-loading`，reducer 把已有 plan 置 null；没有「refreshing 但保留旧值」的 state。`setInterval(load, 5000)` 让这个清空每 5 秒发生一次。

## 牵出的失败类

- 同机制第 1 次（状态机把「刷新中」写成「空」）｜处置：实例修 + 补「ready → 后台刷新 → 仍 ready」的状态机用例。

## 修法

后台刷新保留旧 plan/planText（另设 `refreshing` 标志），只在 unbound/missing/error 时清；`plan-loading` 仅用于首次加载。或 `load()` 只在 `state !== 'ready'` 时 dispatch plan-loading。

## 修复判据

state=ready 后再次 load：state 保持 ready 且 nodes 不为 null（直到新数据到达）；首次 load 仍 loading；无绑定仍正确清空。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 复核（2026-12-21）：原判证伪

原判「5s 轮询每次 dispatch `plan-loading` 把已加载 plan 清空」被 hook 级测试证伪：
`dispatch({ kind: 'plan-loading' })` 在 effect 体（`useGraphFeed.ts:135`，只在 slug / retry 变时跑），
**不在** `load()` 内；5s 定时器只调 `load()`（`useGraphFeed.ts:199`），effect deps 稳定 → 5s 后 planState 仍 ready、plan 不为 null。
撤回该主张。补 hook 级反证守卫（把 plan-loading 移进 load 的变异会让它红）；**无产品代码变更**。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/cockpit/client/research-graph/graph-feed-behavior.spec.ts BUG-907 用例绿）

```json fix-evidence
{
  "changes": [
    "tests/cockpit/client/research-graph/graph-feed-behavior.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-graph/graph-feed-behavior.spec.ts -t BUG-907",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-graph/graph-feed-behavior.spec.ts -t BUG-907",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-graph/graph-feed-behavior.spec.ts"
  }
}
```
