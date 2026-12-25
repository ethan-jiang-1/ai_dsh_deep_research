---
status: 已修
severity: P1
opened: 2026-12-25
source: audit
---

# BUG-1205：stopProcessGroup 对从未 spawn 成功（pid undefined）的 child 报「无法确认」，把普通 spawn 失败误判为清理未确认并永久留锁

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 真 child 失败路径（spawn 不存在二进制，Node v24.23.0）

## 症状
`spawn('/definitely/not/real')` 的 child `pid===undefined`；`stopProcessGroup(child)` 返回 `"无法确认 detached 子进程组 pid：undefined"`，lifecycle 因此 `unconfirmed=true, mustRetainLock()===true`。snapshot-replay boot 失败路径把它当「子进程组未确认静默」抛错；因 `reclaimStale:false`，死属主锁永远 stale-retained，下次运行 exit 2 直到人工删锁。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：harness lib（checks/lib/harness/process-group.ts）+ snapshot-replay.entry 消费 / ② 行为
- DSH 不变量：fail-loud
- 触及面：none — 回放启动失败分类
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-replay-lifecycle — 同源：清理确认状态；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：harness lib（checks/lib/harness/process-group.ts）+ snapshot-replay.entry 消费 / ② 行为
```
node --import tsx/esm runtime/bughunt8/run-lock-lifecycle/spawn-failed-child.mts
-> spawn error child.pid = undefined
-> stopProcessGroup => "无法确认 detached 子进程组 pid：undefined"
-> lifecycle.unconfirmed = true mustRetainLock = true
```

## 根因（假设 → 已证）
`checks/lib/harness/process-group.ts:37-39` 只把 `child==null` 当空值；child 存在但 pid undefined（Node 没 spawn 起来）也被当「无法确认 pid」。模块注释说「空值视为没有需要清理的对象」；实际没有任何进程组可以残留。

## 牵出的失败类
- 同机制第 1 次（承 be3e70f7 生命周期）｜处置：类修 — 以「是否曾有 pid」区分 no-op 与 unknown，不把无进程判未确认

## 修法
`child` 存在而 `pid===undefined` 视为没有进程组（返回 null）；或由入口只在 onSpawn 之后 attach。保留 pid 非法/<=1 的 unknown 分支。

## 修复判据
spawn 失败 child → stopProcessGroup null → lifecycle.mustRetainLock false → 锁正常释放；真实 pid 无法确认仍返回错误；成功启动清理不变。

## 修复关联
none — 机械/局部修复（round8-wave3）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/process-group.ts",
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
