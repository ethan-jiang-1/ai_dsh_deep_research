---
status: 已修
severity: P1
opened: 2026-12-20
source: toolchain
---

# BUG-871：`runtime-clean.ts` symlink 越界删盘 / 未接 activeLock + `hitl-provenance` symlink 写 + `run-driver` 误杀无关 PID

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；runtime-clean realpath+活锁、hitl-provenance safeWriteFile、run-driver 仅杀归属 PID）；去向：none — 机械修复；审查：通过 — agent 自审，channel 三 spec 43 passed）

## 抓法
读 `tools/clean/runtime-clean.ts` 的 `insideRuntime` / `collectHomeDebris`、`checks/lib/channel/runtime-clean-core.ts` 的 `hasActiveLock` 消费、`checks/lib/shared/hitl-provenance.ts` 的 writeFileSync、`tools/channel/run-driver.ts` 的 `stopChannelForRebuild`；对照 `safeWriteFile` 与 `listenPids`。

## 症状
- `insideRuntime` 只做词法 `relative`，无 realpath → `runtime/harness-home` 是仓外 symlink 时遍历子项非 symlink → `rmSync(...,{recursive:true,force:true})` 跨出 runtime 删。
- `collectHomeDebris` 从未填充 `hasActiveLock`，`--prune-home --yes` 可删活会话。
- `hitl-provenance.ts` 直接 `writeFileSync` / `appendFileSync` 跟随 bundle 内 symlink。
- `stopChannelForRebuild` 对旧端口所有监听者发 SIGTERM / SIGKILL，不核 PID 归属。

## 分诊与授权
- 严重级：P1 — 越界删除 / 写入 / 误杀无关进程，均可造成不可逆损失。
- 表面 / 边界：运维工具（`tools/clean`、`tools/channel`、`checks/lib/shared`） / ② 行为
- DSH 不变量：fail-loud — 删除 / 信号 / 写盘必须限定自己的边界
- 触及面：入口链 / 运维通道
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：未复现 — 读法协议：对照 `insideRuntime`（词法 relative）与 `safeWriteFile` 的 realpath 判据、`runtime-clean-core.ts` 的 `hasActiveLock` 字段（collector 未填充）、`stopChannelForRebuild` 的 `listenPids` 无归属校验即可判定；实跑需构造 symlink / 占用端口。

## 根因（假设 → 已证）
路径 containment 只用词法 `relative`；`hasActiveLock` 只有消费没有生产；写盘与 PID 归属都未做所有权校验。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「clean 工具的删除面只有词法 containment；PID 只看端口」。

## 修法
`insideRuntime` 用 realpath；接 `hasActiveLock`；`hitl-provenance` 用 `safeWriteFile`；停通道只杀自己记录的 owner pid / 校验命令行。

## 修复判据
symlink 越界不删；活会话不被 prune；symlink 写被拒；非归属 PID 不被杀。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`runtime-clean.spec.ts` / `hitl-provenance.spec.ts` / `run-driver-contract.spec.ts` 43 passed）

```json fix-evidence
{
  "changes": ["checks/lib/channel/runtime-clean-core.ts", "tools/clean/runtime-clean.ts", "checks/lib/shared/hitl-provenance.ts", "checks/lib/channel/run-channel.ts", "tools/channel/run-driver.ts", "tests/run/channel/runtime-clean.spec.ts", "tests/run/channel/hitl-provenance.spec.ts", "tests/run/channel/run-driver-contract.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/run/channel/runtime-clean.spec.ts tests/run/channel/hitl-provenance.spec.ts tests/run/channel/run-driver-contract.spec.ts -t BUG-871", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/run/channel/runtime-clean.spec.ts tests/run/channel/hitl-provenance.spec.ts tests/run/channel/run-driver-contract.spec.ts -t BUG-871", "exit": 0 },
  "guard": { "path": "tests/run/channel/run-driver-contract.spec.ts" }
}
```
