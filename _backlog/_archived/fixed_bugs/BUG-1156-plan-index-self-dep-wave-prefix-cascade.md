---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1156：plan-index 自依赖跳过环检测却在 waveOf 返回 1 导致级联误报 wave-prefix

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 状态机/图边界探索（Node v24.23.0 动态复现）

## 症状
节点 `W1.1` 依赖自身且 `W2.1` 依赖 `W1.1` 时，`planIssuesOf` 除 `self-dependency` 外还误报 `W1.1` 与 `W2.1` 两条 `wave-prefix` 错误。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-graph-invariants；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
planIssuesOf(planIndex("| id | kind | deps |\n|---|---|---|\n| W1.1 | deep-dive | W1.1 |\n| W2.1 | synthesis | W1.1 |"))
// Actual: wave-prefix(W1.1), wave-prefix(W2.1), self-dependency(W1.1)
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/plan/plan-index.ts:418` 跳过自依赖使 `cycle === null`，但 `:450` `waveOf` 对自回访返回 `1`，令 `W1.1` 层级变成 `max+1 = 2` 并级联后移下游。
根因证据：Node v24.23.0 动态复现：`[{"kind":"wave-prefix","nodeId":"W1.1"},{"kind":"wave-prefix","nodeId":"W2.1"},{"kind":"self-dependency","nodeId":"W1.1"}]`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 1 次｜处置：实例修 — `waveOf` 跳过自依赖边

## 修法
在 `waveOf` 遍历依赖边时跳过 `dep === node.id`（或存在 `self-dependency` 时跳过 wave-prefix 计算）。

## 修复判据
单节点自依赖只报 `self-dependency` 不误报 `wave-prefix`；真跨节点环与真 wave-prefix 违例仍准确报错。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/plan/plan-index.ts",
    "tests/contracts/round7-wave1.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1156\"",
    "exit": 1,
    "output": "AssertionError: cascading wave-prefix issue"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1156\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave1.spec.ts"
  }
}
```
