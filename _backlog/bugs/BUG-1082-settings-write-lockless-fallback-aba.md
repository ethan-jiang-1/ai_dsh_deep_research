---
status: 修复落地
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1082：writeSettings 锁超时/悬垂锁 symlink 时静默无锁覆写 + ABA 误删新锁（BUG-1020 未闭环）

> 严重级别：P0｜发现：2026-12-23｜状态：修复落地（Wave 0 P0 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.03 并发锁与异常路径复审（复核 Round 5 BUG-1020 修复代码）；tmpdir 实测复现。

## 症状

200 次重试（~1s）耗尽后 `lockFd === undefined` 直接无锁继续读写 `settings.json`；当 `.lock` 为悬垂 symlink 时 `statSync` 吞 `ENOENT` 必走无锁覆写；陈旧锁 `mtime > 10s` 直接 `rmSync` 且无 `(dev, ino)`/pid 校验。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/隔离/可用性主路径，须优先处理
- 表面 / 边界：pack startup（src/startup/settings.ts:154-170） / ② 行为
- DSH 不变量：fail-loud — 无法获得锁时必须抛错拒绝写入，严禁静默降级无锁覆写
- 触及面：startup / home 级状态安全
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — 在 `$DSH_HOME/deep-research/settings.json.lock` 创建悬垂 symlink 后调用 `writeSettings({ workspace: "/overwritten-lockless" }, env)`，成功无锁覆写并返回新配置。

## 根因（假设 → 已证）

已证：`startup/settings.ts:154-170` 的 `for` 循环退出后未检查 `lockFd === undefined`；`statSync` 跟随 symlink 且缺少与 `method-library-io.ts` 同构的身份核验。

## 牵出的失败类

同机制第 2 次（BUG-1020 未闭环）｜处置：类修（复用 `withWorkspaceFileLock`）。

## 修法

复用或对齐 `withWorkspaceFileLock`（拒 symlink/目录、pid+token+(dev,ino) 校验、获取失败必 throw），禁止 timeout 后无锁穿透。

## 修复判据

- 悬垂 symlink 锁、活锁超时均抛错且 `settings.json` 逐字节不变。
- 负控：死主超龄普通锁可正常回收并完成写入。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/startup/settings.ts",
    "tests/pack/startup/startup.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/startup/startup.spec.ts -t \"BUG-1082\"",
    "exit": 1,
    "output": "Missing expected exception"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/startup/startup.spec.ts -t \"BUG-1082\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/startup/startup.spec.ts"
  }
}
```
