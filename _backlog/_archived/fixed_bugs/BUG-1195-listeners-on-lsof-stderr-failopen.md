---
status: 已修
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1195：port-reclaim listenersOn 与 run-driver listenPids 在 macOS lsof status=1 带报错时 fail-open

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 同类横向排查（承接 BUG-1134 session-lock-scan，PATH shim 实测）

## 症状
当 `lsof` 因权限/沙箱报错打印 stderr 并以 `status=1` 退出时，`listenersOn(3083)` 返回 `[]`（误报端口空闲），`run-driver.ts` `listenPids` 更完全忽略 `error`/`status`/`stderr`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：channel / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-gate-false-green；批 Note：待补

## 复现
复现状态：稳定 — `PATH` shim 注入 `lsof` 报错退出 1 实测
边界：channel / ② 行为
在 `PATH` 前置 `#!/bin/sh\necho "lsof: permission denied" >&2\nexit 1\n` 的 `lsof` 后调用 `listenersOn(3083)` → 返回 `[]` 而非 `null`。

## 根因（假设 → 已证）
`checks/lib/harness/port-reclaim.ts:57-63` 与 `tools/channel/run-driver.ts:136-139` 未像 BUG-1134（`session-lock-scan.ts:255`）那样判定 `status === 1 && stderr.trim() !== ""` 为不可信探测。
根因证据：Node v24.23.0 shim 实测：`stdout=[]`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1134）｜处置：类修 — 抽取统一 `parseLsofPids` 区分空闲 vs 探测失败

## 修法
共享 helper：仅当 `error === undefined && ((status === 0) || (status === 1 && stdout.trim() === "" && stderr.trim() === ""))` 时返回数组，否则返回 `null`（fail-closed）。

## 修复判据
模拟 `lsof` `status=1` + 非空 `stderr` 时 `listenersOn` 返回 `null`、`run-driver` 不误报「端口无监听」。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/port-reclaim.ts",
    "tools/channel/run-driver.ts",
    "tests/contracts/round7-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1195\"",
    "exit": 1,
    "output": "AssertionError: lsof stderr ignored on status 1"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1195\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave4.spec.ts"
  }
}
```
