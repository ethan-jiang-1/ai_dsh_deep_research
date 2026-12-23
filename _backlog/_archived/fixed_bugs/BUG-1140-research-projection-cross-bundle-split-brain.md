---
status: 已修
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1140：deliverables/presented 在写过 drt_a 后呈现 drt_b 造成跨 bundle 分裂脑

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 有状态序列探索（Node v24.23.0 动态复现）

## 症状
同一会话先写入 `drt_a/question.md` 再 `present` `drt_b/final/v1.md` 时，`foldResearchRunEvents` 输出 `slug: "a"` 且 `deliveredPath: "drt_b/final/v1.md"`，导致归属、交付架与侧栏去重错乱。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：model-visible ⟺ logged
- 触及面：pack 公共行为 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F2-projection-drift；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
foldResearchRunEvents([
  { type: "tool/call", time: 1, data: { name: "write", callId: "w1", turn: 1, arguments: JSON.stringify({ path: "drt_a/question.md" }) } },
  { type: "deliverables/presented", time: 2, data: { turn: 1, callId: "p1", files: [{ path: "drt_b/final/v1.md" }] } },
], { cwd: "/ws" })
// Actual: { slug: "a", phase: "delivered", deliveredPath: "drt_b/final/v1.md" }
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/events/research-projection.ts:411`：`const inferredSlug = state.writeSlug ?? slugFromFinalPath(best.path)` 无条件优先旧 `writeSlug`，未与 `best.path` 所属 bundle 对账。
根因证据：Node v24.23.0 动态复现：`{"slug":"a","phase":"delivered","deliveredPath":"drt_b/final/v1.md"}`。
DSH 不变量：违反 model-visible ⟺ logged。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 交付终态 slug 与 `deliveredPath` 必须同源

## 修法
当 `best.path` 解析出有效 bundle slug 时以 `slugFromFinalPath(best.path)` 为准或拒配对不一致状态，不得拼接 `slug: a` + `deliveredPath: drt_b/...`。

## 修复判据
先写 `drt_a` 再 `present drt_b/final/v1.md` 时 `slug` 与 `deliveredPath` 一致（或显式标记跨 bundle 不一致）；同 bundle 场景保持不变。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "tests/contracts/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1140\"",
    "exit": 1,
    "output": "AssertionError: cross-bundle slug mismatch"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1140\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
