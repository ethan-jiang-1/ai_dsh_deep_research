---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-975：「原子」目录切换其实是 rename(dest→backup) + rename(stage→dest) 两步：中间 destDir 不存在，并发 ensure 会 ENOENT / ENOTEMPTY

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/bootstrap.ts:170-199` 的两次 rename 与并发注释；PoC：`runtime/classics-round4/mcp-http-boot/poc-bootstrap-swap-window.ts`（确定性窗口探针）、`poc-bootstrap-concurrent.ts`（4 进程 stress）。

## 症状

在 rename 旧→backup 之后、stage→dest 之前 existsSync(destDir)=false，读 destDir/package.json 抛 ENOENT；4 进程用不同 packSource 并发 ensure：ensure 抛 ENOTEMPTY，另一进程读取抛 ENOENT。注释宣称的「原子目录切换」并不存在。

## 分诊与授权

- 严重级：P1 — 并发共享 DSH_HOME 时会出现空窗，别的进程在窗口里读不到 pack（ENOENT）或 rename 失败；bootstrap 的并发安全声明不成立。
- 表面 / 边界：mcp/bootstrap / ② 行为
- DSH 不变量：fail-loud — 目录切换要么真原子（一次 rename），要么加跨进程锁并能让读者看到稳定版本
- 触及面：none — `mcp/src/bootstrap.ts:170-199` 的 swap
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/poc-bootstrap-swap-window.ts`

```text
initial ensure ok; dest= .../node_modules/dsh-deep-research-pack
observed window: after rename(destDir -> backupDir): existsSync(destDir)=false; readFileSync(destDir/package.json)=THREW ENOENT
RESULT window_absent= true
```

## 根因（假设 → 已证）

已证：materializePackSource 的「原子切换」由 renameSync(destDir, backupDir) 然后 renameSync(stageDir, destDir) 两次完成（bootstrap.ts:178-194），中间 destDir 有一段不存在的时间；没有 lock/读者引用稳定路径。并发的第二个 ensure 同样尝试 rename，可能 ENOTEMPTY/ENOENT。

## 牵出的失败类

- 同机制第 1 次（C5 并发/原子性）｜处置：类修 — 用单一原子替换（symlink switch / rename 到固定版本）或跨进程文件锁 + 读侧重试。

## 修法

改为版本目录 + 一次 rename 的 symlink current、或 flock 串行化所有 ensure/读；至少在空窗时让阻塞的读取重试。

## 修复判据

- 4 并发 ensure（不同 packSource）+ 并发 reader 不再 ENOENT/ENOTEMPTY。
- 无变化时早退仍有效（samesrc stress 0 errors 保持）。
- 版本切换后读者读到完整新/旧任意之一。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/deals-guard-compat.spec.ts` 的 BUG-975 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/bootstrap.ts",
    "mcp/tests/unit/deals-guard-compat.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/deals-guard-compat.spec.ts -t \"BUG-975\"",
    "exit": 1,
    "output": "AssertionError: 切换过程中 destDir 出现缺失/不可读窗口\nAssertionError: 不同 packSource 并发 ensure 报错: [\"ENOENT: ENOENT: no such file or directory, scandir '/var/folders/0_/42sp51652_79fdjkf6s2xj3w0000gp/T/dsh-mcp-concurrent-mDIbxp/home/profiles/deep-research-sdk/node_modules/dsh-deep-research-pack/workers'\",\"ENOENT: ENOENT: no such file or directory, open '/var/folders/0_/42sp51652_79fdjkf6s2xj3w0000gp/T/dsh-mcp-concurrent-mDIbxp/home/profiles/deep-research-sdk/node_modules/dsh-deep-research-pack/package.json'\",\"ENOENT: ENOENT: no such file or directory, open '/var/folders/0_/42sp51652_79fdjkf6s2xj3w0000gp/T/dsh-mcp-concurrent-mDIbxp/home/profiles/deep-research-sdk/node_modules/dsh-deep-research-pack/core.patch.yml'\"]\nTests  2 failed | 12 skipped (14)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/deals-guard-compat.spec.ts -t \"BUG-975\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/deals-guard-compat.spec.ts"
  }
}
```
