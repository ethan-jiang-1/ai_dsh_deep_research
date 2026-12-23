---
status: 已修
severity: P1
opened: 2026-12-23
source: audit
---

# BUG-1165：useOperationQueue sendCoach 拒绝/抛错分支缺失陈旧守卫致跨会话串写状态

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 异步竞态源码审计（Track B）

## 症状
会话 A 发起 `sendCoach` 未返回时切到会话 B 并发起 `opB`，随后 A 拒绝或抛错，直接将全局 `pendingOperationRef` 置 `null`、`sending` 置 `false`、释放 B 的 coach 句柄并覆写 B 的回执。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：client / ② 行为
- DSH 不变量：registrations are effects
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F2-client-race；批 Note：待补

## 复现
复现状态：未动态跑 React hook — 源码机制确定
边界：client / ② 行为
会话 A 调用 `save()` 挂起 `sendCoachA` → 切会话 B 调用 `save()`（`opB`）→ resolve `sendCoachA` 为 `{ ok: false, detail: "rejected" }` → B 状态被清空。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/method-library/useOperationQueue.ts:430-449` 的 `catch` 与 `!sent.ok` 分支未检查 `if (pendingOperationRef.current !== operation) return`（对比 `:164` `markOperationUnknown` 有此守卫）。
根因证据：源码行核对：`useOperationQueue.ts:430-449` vs `:164`。
DSH 不变量：违反 registrations are effects。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 所有异步结算出口统一校验 `pendingOperationRef.current === operation`

## 修法
在 `catch` 与 `!sent.ok` 分支首行加 `if (pendingOperationRef.current !== operation) return`。

## 修复判据
切到会话 B 启动 `opB` 后，会话 A 的晚到 reject/throw 不修改 `pendingOperationRef`、`sending`、句柄或回执。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/useOperationQueue.ts",
    "tests/contracts/round7-wave2.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1165\"",
    "exit": 1,
    "output": "AssertionError: stale operation clobbered state"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1165\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave2.spec.ts"
  }
}
```
