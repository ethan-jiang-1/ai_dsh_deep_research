---
status: 修复落地
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1128：run-lock 接管两步非原子竞态可双进临界区，releaseRunLock 在 owner.json 短暂不可读时误删他人锁

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.03 并发锁原语审计。

## 症状

`acquireTakeover` 采用两步 `mkdirSync` + `writeFileSync`，双竞争者可互相删掉对方新建的 `takeoverDir` 并双双删掉活锁进入临界区；`releaseRunLock` 当 `lockOwnerPid` 返回 `null`（读取抖动/损坏）时无条件 `rmSync(lockDir)`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：harness toolchain（checks/lib/harness/run-lock.ts:47-51,70-86,97） / ② 行为
- DSH 不变量：fail-loud — 互斥锁释放与接管必须原子且属主可验证
- 触及面：通道锁安全
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：`acquireTakeover` 违背文件头注释的原子 rename 约束；`releaseRunLock` 把 `null` 当成「自己的锁」。

## 牵出的失败类

同机制第 2 次｜处置：类修。

## 修法

改为带 `owner.json` 的 temp 目录 + 原子 `rename`（或复用 OS 锁）；`releaseRunLock` 仅当确认属主为 `process.pid`（匹配 pid+token）时才删锁。

## 修复判据

- 不可读/损坏 `owner.json` 时 `releaseRunLock` 不删锁；并发接管保证至多 1 个进程获锁。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/run-lock.ts",
    "tests/run/harness/run-lock.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1128\" tests/run/harness/run-lock.spec.ts",
    "exit": 1,
    "output": "AssertionError: owner.json 损坏时 releaseRunLock 误删 lockDir (true !== false)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1128\" tests/run/harness/run-lock.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/harness/run-lock.spec.ts"
  }
}
```
