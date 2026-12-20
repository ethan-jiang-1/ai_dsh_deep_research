---
status: 已修
severity: P0
opened: 2026-12-20
source: toolchain
---

# BUG-866：`run-driver.ts` 自愈重建回归 BUG-850 永久销毁用户 `cordis.patch.yml`

> 严重级别：P0｜发现：2026-12-20｜状态：已修（2026-12-20；rebuild 不再 rmSync profile，改由 DSH_RUN_REBUILD=1 走 boot-run 备份重建、restore 先 mkdir 且失败保备份；去向：none — 机械修复；审查：通过 — agent 自审，channel 相关 22 passed）

## 抓法
读 `tools/channel/run-driver.ts` 的 `rebuildChannelFromDrift` 与 `tools/channel/boot-run-body.sh` 的 `profileRebuildDecision` / `USER_PATCH_BACKUP` / `restore_user_patch`；对照 BUG-850 的修复。

## 症状
`rebuildChannelFromDrift` 先 `rmSync(profileDir,{recursive:true,force:true})` 再 `startOwnedChannel`；`boot-run-body.sh` 此时看到 profile 已不存在 → `profileRebuildDecision` 判 `fresh-install` → 跳过 `USER_PATCH_BACKUP` → 用户不可再生的 `cordis.patch.yml` 永久丢失。另 `restore_user_patch` 直接 `cp "$USER_PATCH_BACKUP" "$PROFDIR/cordis.patch.yml"` 无 `mkdir -p "$PROFDIR"`；`rm -rf "$PROFDIR"` 后若后续失败，恢复 cp 失败并丢备份。

## 分诊与授权
- 严重级：P0 — 用户不可再生的 profile patch 被永久销毁（回归 BUG-850 的同一失败类）。
- 表面 / 边界：channel 运维工具（`tools/channel/run-driver.ts` + `boot-run-body.sh`） / ② 行为
- DSH 不变量：fail-loud — 破坏性重建不得静默丢用户层
- 触及面：入口链 / 运维通道
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：未复现 — 读法协议：读 `rebuildChannelFromDrift` 的 `rmSync(profileDir)` 在 `startOwnedChannel` 之前，以及 `boot-run-body.sh` 的 `USER_PATCH_BACKUP` 只在 `[ -f "$PROFDIR/cordis.patch.yml" ]` 时赋值即可判死；实跑需在隔离 profile 目录触发 drift 自愈。

## 根因（假设 → 已证）
`run-driver.ts` 的提前删除绕过了 `boot-run-body.sh` 的备份 / 恢复分支；恢复函数缺 `mkdir -p`。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「两层各做一次重建决策，上层破坏下层备份前提」。

## 修法
`rebuildChannelFromDrift` 不先删 profile（交给 `boot-run-body.sh` 的备份恢复流程），或把用户 patch 备份 / 恢复统一收敛到 run-driver；`restore_user_patch` 前 `mkdir -p "$PROFDIR"`。

## 修复判据
隔离 profile 里写入用户 patch → 触发 drift 自愈 → patch 仍在（字节相同）；失败分支也不丢备份。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`profile-rebuild-decision.test.ts` + `run-driver-contract.spec.ts` 22 passed）

```json fix-evidence
{
  "changes": ["tools/channel/run-driver.ts", "checks/lib/channel/run-channel.ts", "tools/channel/boot-run-body.sh", "tests/checks/channel/profile-rebuild-decision.test.ts", "tests/run/channel/run-driver-contract.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/checks/channel/profile-rebuild-decision.test.ts tests/run/channel/run-driver-contract.spec.ts -t BUG-866", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/checks/channel/profile-rebuild-decision.test.ts tests/run/channel/run-driver-contract.spec.ts -t BUG-866", "exit": 0 },
  "guard": { "path": "tests/checks/channel/profile-rebuild-decision.test.ts" }
}
```
