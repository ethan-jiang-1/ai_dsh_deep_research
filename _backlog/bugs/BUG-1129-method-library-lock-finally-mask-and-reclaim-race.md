---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1129：method-library-io finally 无保护调 inspectLockFile 吞掉主异常/返回值，.reclaim 抢占仍有并发删新锁窗口

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.03 锁清理与异常路径审计。

## 症状

持有锁期间若锁或 `.reclaim` 文件被替换为 symlink/目录，`finally` 内的 `inspectLockFile`/`lockOwnerOf` 直接抛错，丢弃成功写入返回值或掩盖 `fn()` 真异常；另 `tryReclaimStaleLock` 存在并发删新 `.reclaim` 窗口，且锁元数据解析用裸 `JSON.parse`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack host io（src/method-library-io.ts:142,183-189,203-206,258-261） / ② 行为
- DSH 不变量：fail-loud — 清理异常不得掩盖主执行结果或错误
- 触及面：pack 公共行为
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：`finally` 未 try/catch 保护；`inspectLockFile` 未接 `parseStrictJson`。

## 牵出的失败类

同机制第 2 次（BUG-1025/1026 残留）｜处置：实例修。

## 修法

`finally` 清理包 `try/catch`（保留主结果/异常并仅记 warn）；元数据改 `parseStrictJson`。

## 修复判据

- `fn()` 正常返回或抛业务错时，即使锁被替换成 symlink/目录，也不得吞掉主返回/主异常。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/method-library-io.ts",
    "tests/pack/contract/method-library-io.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1129\" tests/pack/contract/method-library-io.spec.ts",
    "exit": 1,
    "output": "Error: 锁文件不是普通文件（掩盖了 fn() 的 PRIMARY_OK 返回值与 PRIMARY_ERR 异常）"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1129\" tests/pack/contract/method-library-io.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/method-library-io.spec.ts"
  }
}
```
