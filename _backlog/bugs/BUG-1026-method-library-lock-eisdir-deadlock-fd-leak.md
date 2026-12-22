---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1026：withWorkspaceFileLock 遇目录占位锁永久 EISDIR 死锁，writeFileSync 抛错泄漏 fd 并锁死 30s

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：走读 `method-library-io.ts:116-127,157-179` 对照 `writeWorkspaceFileAtomic:61-71`。

## 症状

(a) `.method-library.lock` 或 `.reclaim` 若是目录，30s 后 `rmSync(path, { force: true })` 缺 `recursive: true` 每次都抛 `EISDIR` 永久死锁；(b) `openSync` → `writeFileSync` → `closeSync` 无 `try/catch`，`ENOSPC` 时泄漏 fd 并留下 0 字节锁阻塞全部写者 30s。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack host io（src/method-library-io.ts） / ② 行为
- DSH 不变量：fail-loud — 异常锁条目不得导致永久死锁或资源泄漏
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（目录占位可直接验证；ENOSPC 需 mock） — 读码确认 `method-library-io.ts:116-127,157-179`

```text
// method-library-io.ts:157-159
const fd = openSync(lock, 'wx', 0o600)
writeFileSync(fd, JSON.stringify({ pid: process.pid, token, at: new Date().toISOString() }), 'utf8')
closeSync(fd) // no try/finally close + unlink on error!
```

## 根因（假设 → 已证）

已证：锁创建未复用 `writeWorkspaceFileAtomic` 的安全关闭/回滚模板，锁类型校验缺失。

## 牵出的失败类

- 同机制第 1 次（资源泄漏与非普通文件死锁）｜处置：类修。

## 修法

锁创建包 `try/catch`（关闭 fd + `rmSync(lock, { force: true })` 再重抛）；回收前 `lstatSync` 检查非普通文件（目录）直接报明确可恢复错误（不无限重试）。

## 修复判据

- 锁文件为目录时抛出清晰错误且不死锁；`writeFileSync` 抛错时无泄漏 fd 且无 0 字节锁残留。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/method-library-io.ts",
    "tests/pack/contract/method-library-io.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/contract/method-library-io.spec.ts -t BUG-1026",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/contract/method-library-io.spec.ts -t BUG-1026",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/method-library-io.spec.ts"
  }
}
```
