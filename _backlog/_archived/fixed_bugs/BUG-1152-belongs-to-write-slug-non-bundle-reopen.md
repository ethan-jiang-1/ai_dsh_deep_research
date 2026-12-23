---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1152：belongsToWriteSlug 未排除 notes/drafts 等容器，写草稿误将已交付 run 标为 reopened

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 路径边界探索（Node v24.23.0 动态复现）

## 症状
交付 `drt_a/final/v1.md` 后写入 `notes/drt_a/scratch.md`，`foldResearchRunEvents` 将 `reopenedAt` 置为 `3`、`isProjectionReopened` 返回 `true`，把已交付任务踢出交付架。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：model-visible ⟺ logged
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F2-projection-drift；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
// write drt_a/question.md -> present drt_a/final/v1.md -> write notes/drt_a/scratch.md
console.log(p.reopenedAt, isProjectionReopened(p)) // 3, true
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/events/research-projection.ts:271-275` 用 `normalized.indexOf("drt_<slug>/")` 匹配任意嵌套位置，未像 `run-context.ts` 那样排除 `notes/`/`drafts/`/`src/`/`tests/` 等非 bundle 容器。
根因证据：Node v24.23.0 动态复现：`{"reopenedAt":3,"reopened":true}`。
DSH 不变量：违反 model-visible ⟺ logged。

## 牵出的失败类
- 同机制第 2 次｜处置：类修 — 复用 `run-context.ts` bundle 路径判定

## 修法
改为锚定工作区根、`archive/`、`_abandoned/` 下的真实 `drt_<slug>/`，拒绝非 bundle 容器前缀。

## 修复判据
写 `notes/drt_a/x.md` / `drafts/drt_a/x.md` 不触发 reopen；写 `drt_a/evidence/e2.md` 仍正常触发 reopen。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "tests/contracts/round7-wave1.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1152\"",
    "exit": 1,
    "output": "AssertionError: delivered bundle reopened"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1152\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave1.spec.ts"
  }
}
```
