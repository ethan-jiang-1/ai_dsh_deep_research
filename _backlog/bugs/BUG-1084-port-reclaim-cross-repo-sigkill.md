---
status: 排查中
severity: P0
opened: 2026-12-23
source: toolchain
---

# BUG-1084：port-reclaim 忽略 repoRoot/homeDir 跨仓误杀日用 DSH/Node 且缺少 pid > 1 守卫

> 严重级别：P0｜发现：2026-12-23｜状态：排查中

## 抓法

RE-51 Ch.05 / RE-31 Ch.07 副作用越界审计（检查 `port-reclaim*` 属主锚点）。

## 症状

`isOwnListener` 与 `isOwnListenerFromLsof` 未限制 `repoRoot`/`homeDir`，且 `DSH_ENTRY` 使用 `[^\n]*` 匹配任何命令行提及 `vendor/dsh/apps/cli/src/bin.ts` 的 Node 进程；`reclaimPort` 直接 `process.kill(Number(pid), "SIGKILL")` 未校验 `Number.isInteger(n) && n > 1`。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/隔离/可用性主路径，须优先处理
- 表面 / 边界：harness toolchain（checks/lib/harness/port-reclaim-policy.ts:7-8,129-135 · port-reclaim.ts:105） / ② 行为
- DSH 不变量：host read-only / 双 home 隔离 — 不得触碰仓外进程或日用 `~/.dsh`
- 触及面：门禁与运维工具安全边界
- 授权：等人拍板（P0 不自授权；本轮直派只报不修）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）— `isOwnListener("node tool.mjs --doc vendor/dsh/apps/cli/src/bin.ts")` 与另一仓库 `dsh web` 均返回 `true`；`pid="0"` 会触发 `process.kill(0, "SIGKILL")` 杀掉同进程组。

## 根因（假设 → 已证）

已证：`port-reclaim-policy.ts:7-8, 129-135` 未将 `repoRoot`/`homeDir` 纳入 `isOwnListener` 必备条件，`port-reclaim.ts:105` 缺失 `pid > 1` 保护。

## 牵出的失败类

同机制第 1 次（运维清理属主锚点缺失）｜处置：类修。

## 修法

`isOwnListener` 与 `isOwnListenerFromLsof` 强制校验命中当前 `repoRoot` 或隔离 `homeDir`；`process.kill` 前强制断言 `Number.isSafeInteger(n) && n > 1`。

## 修复判据

- 仓外 DSH、日用 `~/.dsh`、参数含路径文本的无关 Node 进程以及 `pid <= 1` 全部返回 `refuse`。
- 负控：当前 `repoRoot` + 隔离 `homeDir` 下的残留 DSH 仍可正常回收。
