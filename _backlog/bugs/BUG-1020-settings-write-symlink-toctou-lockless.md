---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1020：settings.ts writeRestrictedFile 缺 O_NOFOLLOW、quarantineCorrupt 存在 TOCTOU 删新配置、writeSettings 无锁

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C2（RE-51 / RE-31）：走读 `settings.ts:18-27,108-115,141-158` 并对比 `method-library-io.ts` 与 vendor `credentials-local`。

## 症状

1) `writeRestrictedFile` 用 `openSync(..., "w", 0o600)` + `chmodSync` 无 `O_NOFOLLOW`/`O_EXCL`，`.corrupt` 若为 symlink 会覆写目标并改其权限；2) `quarantineCorrupt` 在 `readFileSync` 与 `rmSync` 之间有并发覆写窗口，会误删刚写好的合法配置；3) `writeSettings` 无文件锁，并发 RMW 丢更新且异常残留 `.tmp`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：startup（src/startup/settings.ts） / ② 行为
- DSH 不变量：fail-loud — 状态文件读写必须抗 symlink 覆写与并发丢失更新
- 触及面：startup / 状态持久化
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需构造 symlink 与并发交错） — 读码确认 `settings.ts:18-27,108-115,141-158`；判读：无 `O_NOFOLLOW` / `O_EXCL` / lock / `try-finally unlink`

```text
// settings.ts:19
const fd = openSync(filePath, 'w', 0o600) // follows symlink at predictable .corrupt path!
// settings.ts:109-111
writeRestrictedFile(`${path}.corrupt`, raw)
rmSync(path, { force: true })            // deletes concurrently written valid settings.json
```

## 根因（假设 → 已证）

已证：未复用 `method-library-io.ts` 的 `wx` 原子写与跨进程锁原语；quarantine 采用固定文件名而非唯一 rename。

## 牵出的失败类

- 同机制第 2 次（状态文件缺少原子锁原语）｜处置：类修。

## 修法

temp 改用 `wx` 0600 并 `try/catch` 清理 temp；quarantine 改用唯一时间戳文件名 + `renameSync`（在锁内执行）；`writeSettings` 加锁串行化 RMW。

## 修复判据

- `.corrupt` 为 symlink 时目标文件未被改动与 `chmod`；并发 `writeSettings` 不丢字段；写入异常不留 `.tmp`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/startup/settings.ts",
    "tests/pack/startup/startup.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/startup/startup.spec.ts -t BUG-1020",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/startup/startup.spec.ts -t BUG-1020",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/startup/startup.spec.ts"
  }
}
```
