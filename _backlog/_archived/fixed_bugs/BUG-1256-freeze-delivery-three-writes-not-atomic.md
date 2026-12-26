---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1256：bundle_freeze_delivery 的「原子冻结」是三次独立 writeWorkspaceFileAtomic，无事务：中途失败留半成品且挡住重试（版本自动取号仍为 1）

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 C 修复，审查：agent，去向：none — 结构性批修）


## 抓法
contract 源码读法（子代理 audit-research-tools；未做故障注入）。
`research-tools.ts:548-565` 顺序写 readable-v1 → final/v1 → brief-v1。

## 症状
若 readable-v1 写成功、final/v1 写失败（ENOSPC、并发创建…）：盘上留下 readable-v1.md。
下次省略 version：`existingVersions` 只从 finalVersionOf（v1.md 不在）得 [] → 仍取 1 →
预检 `for rel of …` 发现 readable-v1 存在 → `RT_VERSION_EXISTS` → **无法自动重试**（也许只能手工清理）。
名为「原子冻结」，实为三次独立 write。

## 分诊与授权
- 严重级：P1 — 需故障/并发；失败后状态无法自愈。
- 表面 / 边界：pack host research-tools / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — bundle_freeze_delivery 的原子性
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 C P1 自授权
- 批：C — bundle_freeze_delivery 完整性（同批：BUG-1248、1249、1255、1256）

## 复现
复现状态：静态（需故障注入）；步骤见症状。
## 根因（假设 → 已证）
无预置 temp+rename 的整批事务；三个写各自 atomic；exists 预检只看目标名 → 半成品永久卡住版本号。
## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 冻结件成组写：先写临时、全部成功后再 rename；失败清理。
## 修法
成组 staging（同目录临时名）→ 全成功再逐个 rename；启动时（或错误路径）清理残余；或 version 预检容忍半成品。
## 修复判据
在第二次写失败时：无任何目标文件残留或失败后能重试成功；成功路径字节不变。

## 修复关联

none — 批 C 结构性修复（无独立 Note）；同批卡：BUG-1248、1249、1255、1256。

## 修复落地（2026-12-27）

审查：agent — 批 C 兄弟调用点扫描 + 全量 L0/typecheck；未跑真模型（本批为判据核，无模型面）。

限制：本批覆盖抛错回滚；SIGKILL/断电在 rename 窗口仍可能留下半成品（需后续启动清理或事务标记）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/host/freeze-transaction.ts",
    "packages/deep-research-pack/src/research-tools.ts",
    "tests/pack/contract/freeze-transaction.spec.ts",
    "tests/fixtures/asset-ledger/ledger.json",
    "tests/INDEX.generated.md"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/research-tools.spec.ts tests/pack/contract/freeze-transaction.spec.ts tests/run/gates/node-gate-reader.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 2 failed | 1 passed (3); Tests 3 failed | 17 passed (20) — BUG-1256 第二次写入失败用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/research-tools.spec.ts tests/pack/contract/freeze-transaction.spec.ts tests/run/gates/node-gate-reader.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/pack/contract/freeze-transaction.spec.ts" }
}
```
