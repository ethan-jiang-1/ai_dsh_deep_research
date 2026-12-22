---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1118：secret-scan 跟随 final/ symlink 或 ENOTDIR 崩溃；path-hygiene 空语料 exit 0 且漏小写 /users/

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.05 门禁反常探针（symlink / 非目录 / 空语料）。

## 症状

`secret-scan.ts:92` 用 `existsSync` 判定 `final/`，symlink 会扫到 bundle 外、普通文件会抛 `ENOTDIR`；`path-hygiene.ts:26-34` 遇空目录/未列扩展名打印干净并 exit 0（空语料 fail-open）；`HOME_PATH` 大小写敏感且漏 `file://localhost/Users/...`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：run-gates（secret-scan.ts:92 · run-gates/path-hygiene.ts:26-34 · shared/path-hygiene.ts:11） / ② 行为
- DSH 不变量：fail-loud — 扫描门禁必须防 symlink 越界与空语料假绿
- 触及面：门禁与验收合同
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：`secret-scan` 未对 `final/` 调 `lstatSync`；`path-hygiene` 未对齐 `BUG-895` 空语料规则；`HOME_PATH` 缺 `/i` 与 `localhost` 形态。

## 牵出的失败类

同机制第 2 次（BUG-895/1005 残留）｜处置：类修。

## 修法

`final/` 用 `lstatSync` 严格校验真目录（symlink/非目录报错）；`path-hygiene` 零文件返回非 0；`HOME_PATH` 补大小写无关与 `file://localhost/`。

## 修复判据

- `final` 为 symlink 或文件时不越界不崩溃；空目录运行 `path-hygiene` 非 0；`/users/a` 与 `file://localhost/Users/a` 命中。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/secret-scan.ts",
    "checks/run-gates/path-hygiene.ts",
    "checks/lib/shared/path-hygiene.ts",
    "tests/run/gates/path-hygiene.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1118\" tests/run/gates/path-hygiene.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-1118：小写 /users/ 必须命中 (0 !== 1)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1118\" tests/run/gates/path-hygiene.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/path-hygiene.spec.ts"
  }
}
```
