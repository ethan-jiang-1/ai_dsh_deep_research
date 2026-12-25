---
status: 已修
severity: P1
opened: 2026-12-25
source: audit
---

# BUG-1204：replay-lifecycle 在清理孤儿期间把 canStartScene/mustRetainLock 报成安全并可 attach 新 child

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 状态机受控交错（图注入 stop promise，Node v24.23.0）

## 症状
`stopOwned` 先 `orphans.splice(0)` 清空再逐个 `await stop(child)`；在 `stop(second)` 仍 pending 的窗口里：`owned=null`、`canStartScene()===true`、`mustRetainLock()===false`、`attach(third)` 返回 true 并把 owned 变成 third。入口的 `snapshot-replay.entry.ts:320/407/220` 正是用这三个谓词决定是否开下一场 / 是否释放锁。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：harness lib（checks/lib/harness/replay-lifecycle.ts） / ② 行为
- DSH 不变量：fail-loud
- 触及面：none — 回放生命周期内部
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-replay-lifecycle — 同源：清理所有权窗口（承 be3e70f7）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：harness lib（checks/lib/harness/replay-lifecycle.ts） / ② 行为
```
node --import tsx/esm runtime/bughunt8/run-lock-lifecycle/lifecycle-orphan-window.mts
--- during orphan stop (stop(second) still pending) ---
canStartScene(): true (expected false)
mustRetainLock(): false (expected true)
attach(third) accepted?: true (expected false)
```

## 根因（假设 → 已证）
`checks/lib/harness/replay-lifecycle.ts:47,51-53,70-78,81`：canStartScene/mustRetainLock/attach 只看 owned/orphans/unconfirmed，而 `stopOwned` 在 await 前把 pending 从 orphans 里 splice 掉，没有 in-flight 标记。现有 spec 只在 await stopOwned 之后断言状态，从不在中间 await 检视。

## 牵出的失败类
- 同机制第 1 次（承 be3e70f7 生命周期）｜处置：类修 — 加 in-flight stopping 集合并纳入三个谓词与 attach

## 修法
把被 splice 的 orphan 记入 in-flight stopping（或 await 完才 splice）；canStartScene / mustRetainLock / attach 都把 in-flight 视为不可开始/必须持锁/拒绝新 child。

## 修复判据
上述窗口里 canStartScene=false、mustRetainLock=true、attach 返回 false（child 留孤儿）；停止完成后恢复；端口/退出码原路径不变。

## 修复关联
none — 机械/局部修复（round8-wave3）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/replay-lifecycle.ts",
    "tests/contracts/round8-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave3.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 7 failed (7)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave3.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave3.spec.ts"
  }
}
```
