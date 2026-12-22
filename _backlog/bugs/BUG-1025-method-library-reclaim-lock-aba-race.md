---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1025：tryReclaimStaleLock 无保护抢占 .reclaim 存在 ABA/TOCTOU——可删掉刚建的新活主锁

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：按 RE-31 并发交错模型推演 `tryReclaimStaleLock` 的 `acquireReclaim` 路径与 `lockOwnerOf`。

## 症状

B、C 两进程同时见到陈旧 `.reclaim` `R0`：C 删 `R0` 建活 `R_C` 后暂停；B 随后直接 `rmSync(reclaimPath)` 删掉**活** `R_C`、建 `R_B`、删死主锁 `L0`；D 获得新活主锁 `L_D`；C 恢复执行 `rmSync(lock)` **直接删掉活 `L_D`**，导致 D、E 并发写入丢更新。另 `lockOwnerOf` 穿透 symlink。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack host io（src/method-library-io.ts） / ② 行为
- DSH 不变量：fail-loud — 跨进程文件锁必须维持互斥，任何回收路径不得删除活锁
- 触及面：pack 公共行为 / 并发互斥
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需多进程屏障注入 `beforeStaleReclaim`） — 读码确认 `method-library-io.ts:93-95,122-127,137` 无 inode/token 复核

```text
// method-library-io.ts:123-125
const owner = lockOwnerOf(reclaimPath)
if (!isStaleLockState(owner, lockAgeMs(reclaimPath))) return false
rmSync(reclaimPath, { force: true }) // unguarded delete of possibly brand-new live reclaim lock!
```

## 根因（假设 → 已证）

已证：`.reclaim` 抢占缺乏原子 rename/inode 确认，`rmSync` 可能删掉其他进程刚重建的 `.reclaim` 与主锁；且 `lockOwnerOf` 未用 `lstatSync` 拒绝 symlink。

## 牵出的失败类

- 同机制第 2 次（BUG-617 回收门闩本身存在 ABA 漏洞）｜处置：类修。

## 修法

删除前核对 `lstatSync` 的 `ino` + `dev` + `token`（或改为 `link`/`rename` 到独有临时名再校验内容后删除）；`lockOwnerOf` 拒绝 symlink。

## 修复判据

- 模拟 B/C/D 交错下 `L_D` 不被删，互斥不变量保持；`.reclaim` 为 symlink 时不跟随读取目标文件。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/method-library-io.ts",
    "tests/pack/contract/method-library-io.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/contract/method-library-io.spec.ts -t BUG-1025",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/contract/method-library-io.spec.ts -t BUG-1025",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/method-library-io.spec.ts"
  }
}
```
