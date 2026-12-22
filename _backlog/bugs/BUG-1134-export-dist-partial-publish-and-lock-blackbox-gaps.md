---
status: 修复落地
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1134：export-dist 打包/清单失败仍覆写 _dist 元数据且误删 .github；session-lock-scan 部分报错 fail-open；dev-blackbox 脱敏漏项

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.05 / 运维工具链审计。

## 症状

① `export-dist.ts:154` 失败不中止，删旧产物后仍覆写 `安装手册.md`/`market.json`/`build-manifest.json`，且 `.includes("/.git")` 误删 `.github`/`.gitignore`；② `session-lock-scan.ts:265` 在 `lsof` 部分 stdout+stderr 且 0 命中时返回 `clear`；③ `dev-blackbox.ts` 漏脱敏 `client_secret`/`access_token`/转义 `\"` 且 `1e20` 时间戳抛 `RangeError`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：release + channel tools（export-dist.ts:145,154,169-204 · session-lock-scan.ts:265 · dev-blackbox.ts:19-23,70,129） / ② 行为
- DSH 不变量：fail-loud — 失败构建不得发布更新元数据，脱敏与扫描不得漏网
- 触及面：release / 运维通道安全
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：`report(..., false)` 无 throw；子串过滤误伤 `.github`；`lsof` 仅在 stdout 为空时判 `unverified`；脱敏规则缺键名与转义处理。

## 牵出的失败类

同机制第 1 次｜处置：类修（三工具分别补负控）。

## 修法

`export-dist` 在 pack/inventory 失败时立即中止且仅精确过滤 `.git` 段；`session-lock-scan` 遇非空 stderr 且 exit!=0 返回 `unverified`；`dev-blackbox` 补全敏感键、转义引号处理与时间戳范围保护。

## 修复判据

- 打包/清单校验失败时不改写 `_dist` 元数据且保留 `.github`/`.gitignore`；`lsof` 带 stderr 报错不判 `clear`；`client_secret`/`access_token` 被完整脱敏。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "tools/release/export-dist.ts",
    "checks/lib/channel/session-lock-scan.ts",
    "checks/lib/channel/dev-blackbox.ts",
    "tests/run/channel/session-lock-scan.spec.ts",
    "tests/run/channel/dev-blackbox.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1134\" tests/run/channel/session-lock-scan.spec.ts tests/run/channel/dev-blackbox.spec.ts",
    "exit": 1,
    "output": "AssertionError: client_secret 未脱敏 (true !== false); lsof 部分 stderr 误判 clear"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1134\" tests/run/channel/session-lock-scan.spec.ts tests/run/channel/dev-blackbox.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/channel/dev-blackbox.spec.ts"
  }
}
```
