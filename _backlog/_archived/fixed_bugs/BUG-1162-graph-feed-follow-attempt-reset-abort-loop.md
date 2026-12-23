---
status: 已修
severity: P1
opened: 2026-12-23
source: audit
---

# BUG-1162：useGraphFeed 重置作为 effect 依赖的 followAttempt 导致流恢复成功即自中断

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 异步状态机源码审计（Track B）

## 症状
follow 流失败重试（`followAttempt: 0 -> 1`）并成功收到首个 history 帧后，`bind-slug` 将 `followAttempt` 重置为 `0`，触发 `useEffect` 清理立即 abort 刚刚恢复的健康流、清空 `boundSlug` 并重开重复流。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：client / ② 行为
- DSH 不变量：registrations are effects
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F2-client-race；批 Note：待补

## 复现
复现状态：未动态跑浏览器/React hook — 源码机制确定（建议修复时配 React hook 单元测试红绿）
边界：client / ② 行为
挂载 `useGraphFeed`，attempt 0 抛错 → 2s 后 attempt 1 连上并产出 `{ kind: "history", ... }` → `bind-slug` 设 `followAttempt = 0` → effect 清理 abort 流 #2 并开启流 #3。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/research-graph/graph-state.ts:80-88` 在 `bind-slug` 重置 `followAttempt: 0`，而 `useGraphFeed.ts:123` 将 `followAttempt` 列入 `useEffect` 依赖数组。
根因证据：源码行核对：`graph-state.ts:80-88` 与 `useGraphFeed.ts:88-123`（`}, [leadSessionId, follow, followAttempt])`）。
DSH 不变量：违反 registrations are effects。

## 牵出的失败类
- 同机制第 1 次｜处置：实例修 — 分离 retry 触发序号与预算计数器

## 修法
将 `followAttempt`（重试预算）与 `streamKey`/`retryTrigger`（effect 依赖，单调递增）分离，成功绑定只清零预算 ref 不改 effect 依赖。

## 修复判据
流在 attempt 1 恢复并绑定 slug 后 `AbortSignal.aborted` 保持 `false` 且不开启第 3 条流；后续再断线仍拥有完整重试预算。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-graph/graph-state.ts",
    "packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts",
    "tests/contracts/round7-wave2.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1162\"",
    "exit": 1,
    "output": "AssertionError: followAttempt triggered abort"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1162\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave2.spec.ts"
  }
}
```
