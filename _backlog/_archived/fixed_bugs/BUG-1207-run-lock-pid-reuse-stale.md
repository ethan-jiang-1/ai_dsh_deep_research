---
status: 已修
severity: P1
opened: 2026-12-25
source: audit
---

# BUG-1207：run-lock 陈旧判定仅 kill(pid,0)：死属主 pid 被无关活进程复用时锁永久不可接管且误报「另一实例在跑」

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 受控 pid 复用（sleep 假装 owner pid，Node v24.23.0）

## 症状
owner 死后若其 pid 被任意活进程（如 sleep）复用，`lockOwnerPid` 返回该 pid，`acquireRunLock({reclaimStale:true})` 永远拒绝并报 `{kind:"owner", pid:<无关>}`；owner.json 的 `at` 从未参与判定。client-load / release.entry 等依赖 auto-takeover 的入口因此卡死到无关进程退出。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：harness lib（checks/lib/harness/run-lock.ts） / ② 行为
- DSH 不变量：fail-loud
- 触及面：none — 共享运行锁内部
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-run-lock — 同源：陈旧锁取证身份（承 BUG-1150）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：harness lib（checks/lib/harness/run-lock.ts） / ② 行为
```
node --import tsx/esm runtime/bughunt8/run-lock-lifecycle/pid-reuse-stale-lock.mts
owner.json pid is unrelated sleep: 3455
lockOwnerPid: 3455 ; acquireRunLock(reclaimStale:true) => false
onBusy: [[3455, {"kind":"owner",...}]]
```

## 根因（假设 → 已证）
`checks/lib/harness/run-lock.ts:44-53` 只用 `process.kill(pid,0)` 判活（EPERM=活）；`:158-186` 只在 ownerPidWithGrace 为 null 时接管。owner.json 写了 `at`（:165）但从不使用；没有启动时间/state token 的 identity 校验。

## 牵出的失败类
- 同机制第 1 次（承 BUG-1150 接管门）｜处置：类修 — 属主身份必须有 besides-pid 防复用证据；至少可判定「pid 存在但非本锁属主」

## 修法
记录并校验进程启动时间 / 锁 generation token（例如 owner.json 存 start 时间或 /proc 对应身份），不匹配即 stale；不确定时 fail-closed 但给出可操作 stale 诊断。不要仅凭 pid。

## 修复判据
死属主 pid 被无关活进程复用时 auto-takeover 能接管；真的活属主仍拒绝；snapshot 的 reclaimStale:false 语义不变；坏 owner 的既有分支不变。

## 修复关联
none — 机械/局部修复（round8-wave3）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/run-lock.ts",
    "tests/contracts/round8-wave3.spec.ts",
    "checks/lib/harness/process-tree.ts",
    "checks/smoke/client-load.entry.ts",
    "checks/smoke/release.entry.ts",
    "checks/smoke/snapshot-replay.entry.ts"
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
