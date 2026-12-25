---
status: 已修
severity: P1
opened: 2026-12-25
source: audit
---

# BUG-1213：research-projection 的 reopen 容器黑名单只挡 7 个名字，docs/out/tmp/packages/sandbox 写入仍重开已交付 bundle

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 路径邻接变异（Node v24.23.0）

## 症状
已 `presented(drt_a/final/v1.md)` 后，后续回合写 `docs/drt_a/scratch.md`（同样 out/、tmp/、packages/、sandbox/、backup/）会把 `reopenedAt=3`、`isProjectionReopened=true`；notes/drafts/src/tests 才被拒。archive/_abandoned 是设计允许。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib（lib/events/research-projection.ts） / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 状态投影被驾驶舱消费
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-r7-audit — 同源：belongsToWriteSlug 容器身份（承接 BUG-1152）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：pack lib（lib/events/research-projection.ts） / ② 行为
```
node --import tsx/esm runtime/bughunt8/round7-audit/repro.mts
docs reopenedAt=3 isReopened=true ; notes=false
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/events/research-projection.ts:270-283` 的 belongsToWriteSlug 用 7 名容器黑名单，而不是「写入路径的确是当前工作区根的 drt_<slug>/ bundle」的正向判定；任何其他容器中的同名树都能重开已交付状态。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1152）｜处置：类修 — 用正向 bundle 根判定替代黑名单

## 修法
只认 workspace 根（或 archive/_abandoned）直接下的 drt_<slug>/ 路径；或与写工具路径规范共享同一个 bundle 归属判定。未知容器默认不算重开。

## 修复判据
docs/out/tmp/packages/sandbox 的伪 bundle 写入不置 reopenedAt；根下与 archive/_abandoned 的合法写入仍重开；notes/drafts/src/tests 保持拒绝。

## 修复关联
none — 机械/局部修复（round8-wave6）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "tests/contracts/round8-wave6.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 9 failed (9)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave6.spec.ts"
  }
}
```
