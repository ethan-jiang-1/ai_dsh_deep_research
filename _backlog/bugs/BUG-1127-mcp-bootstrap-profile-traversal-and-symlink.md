---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1127：bootstrap.ensureSdkProfile 未校验 profileName 路径穿越，cpSync 保留 symlink 直进 dsh --patch；tar 无超时

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.07 安装面路径安全审计。

## 症状

`join(dshHome, "profiles", profileName)` 对 `profileName` 零校验（可含 `../`）；`materializePackSource` 解压 `tar` 无超时且 `cpSync` 保留 symlink（恶意 `presets/*.patch.yml` symlink 可直传 `dsh --patch`）；`doctor.ts` 读 `.credentials.yaml` 无大小上限且跟随 symlink。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：mcp（mcp/src/bootstrap.ts:216-239,269-275 · mcp/src/doctor.ts:218-235,286） / ② 行为
- DSH 不变量：fail-loud — profile 与插件解压不得越出隔离根
- 触及面：mcp 公共行为 / 安全边界
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：缺失 `profileName` 白名单字符正则；`cpSync` 默认保留 symlink；`execFileSync("tar", ...)` 缺 `timeout`。

## 牵出的失败类

同机制第 1 次｜处置：类修。

## 修法

强制 `profileName` 匹配 `/^[A-Za-z0-9._-]+$/` 且不含 `.`/`..`；解压/拷贝拒绝 symlink 或做 realpath containment 并加 `timeout`；`doctor.ts` 限文件大小且用 `lstatSync`。

## 修复判据

- `../escape` `profileName`、含外部 symlink 的 tarball/源目录均抛错拒绝。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/bootstrap.ts",
    "mcp/src/doctor.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1127\" mcp/tests/unit/service-idempotency.spec.ts",
    "exit": 1,
    "output": "AssertionError: ensureSdkProfile allowed ../escape profileName"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1127\" mcp/tests/unit/service-idempotency.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
