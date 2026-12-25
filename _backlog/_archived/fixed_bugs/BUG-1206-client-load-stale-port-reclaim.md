---
status: 已修
severity: P1
opened: 2026-12-25
source: audit
---

# BUG-1206：client-load 外层 boot catch 对从未使用的初始 PORT 调 reclaimPort——可能 SIGKILL 无关 DSH web

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 状态差分 / 受控 bootOnFreePort（Node v24.23.0）

## 症状
自动端口时 `PORT` 初始 pick（5101）从没传给 boot；`bootOnFreePort` 内部重 pick（5102）并 `boot(5102)`。boot 失败后 48d19234 新加的外层 catch 调 `reclaimPort(PORT=5101)`（内层 catch 已正确收 5102）。若初始 pick 期间被另一个并发 DSH web 绑定，reclaimPort 会按其归属策略 `SIGKILL` 一个无关 listener，并误导「泄漏」诊断。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：smoke entry（checks/smoke/client-load.entry.ts） / CLI
- DSH 不变量：fail-loud
- 触及面：none — 探针端口清理入口
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-replay-lifecycle — 同源：端口所有权/清理目标（对 snapshot 同处已修）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：smoke entry（checks/smoke/client-load.entry.ts） / CLI
```
node --import tsx/esm runtime/bughunt8/run-lock-lifecycle/client-load-stale-port.mts
boot attempted ports: [ 5102 ]
PORT variable at catch: 5101
reclaimPort target: 5101 ; leaked port(s) not reclaimed: [5102]
```

## 根因（假设 → 已证）
`checks/smoke/client-load.entry.ts:117`（初始 pick）、`:351`（成功后才 `PORT=booted.port`）、`:354-356`（新外层 catch reclaim `PORT`）、`:295`（内层用 attempted port，已正确）、`checks/lib/shared/boot-port.ts:33-35`。snapshot-replay 已在 boot 开头 `PORT = port`；client-load 漏了同样赋值。

## 牵出的失败类
- 同机制第 2 次（snapshot 修过、client-load 没修）｜处置：类修 — boot attempt 的 port 必须是唯一收尾目标

## 修法
在 `boot(port)` 开始即 `PORT = port`（或让外层 catch 使用最近一次 attempted port 变量）；禁止用初始 pick 收尾。

## 修复判据
自动端口 pick 5101→boot 5102 失败时 reclaimPort 只以 5102 为目标；显式 --port 不变；内层 catch 不重复。

## 修复关联
none — 机械/局部修复（round8-wave3）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/smoke/client-load.entry.ts",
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
