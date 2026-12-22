---
status: 修复落地
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1120：pre-commit write-boundary 被 C 转义文件名绕过、漏常见私钥/凭据文件、vendor/dsh 大小写敏感与缺失静默

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.05 三域写边界门禁审计。

## 症状

`git diff --name-status`（无 `-z`）对含引号/换行/制表符文件名输出 C 转义串绕过全部正则；`prod-secrets.env.example`/`api_key.env.example` 与 `.npmrc`/`.p12`/`.pfx`/`.jks`/`id_rsa`/`credentials.yaml` 未拦截；`vendor/dsh` 判断大小写敏感；`vendor/dsh` 目录缺失时跳过脏检。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：hooks toolchain（checks/lib/harness/write-boundary.ts:10,17-24,51-58,97-122 · tools/hooks/write-boundary-check.ts:27） / ② 行为
- DSH 不变量：vendor/dsh 只读铁律与凭据防入库
- 触及面：门禁与验收合同
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：解析未使用 `-z` NUL 分隔；`isSafeEnvExample` 与 `SECRET_PATTERNS` 覆盖过窄；路径比较未做小写归一。

## 牵出的失败类

同机制第 2 次（BUG-1061 残留）｜处置：类修。

## 修法

改用 `git diff --cached --name-status -M -z` 并解析 NUL 分隔条目；收紧 `isSafeEnvExample` 仅放行精确 `.env.example` 并扩充凭据模式；`vendor/dsh` 比较忽略大小写且目录异常时 fail-loud。

## 修复判据

- 含引号/中文/制表符的 `.env`、`prod-secrets.env.example`、`.npmrc`、`id_rsa`、`Vendor/dsh/x` 均被拦截。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/write-boundary.ts",
    "tools/hooks/write-boundary-check.ts",
    "tests/checks/harness/write-boundary.test.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1120\" tests/checks/harness/write-boundary.test.ts",
    "exit": 1,
    "output": "AssertionError: 五类绕过必须全部拦截 (true !== false)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1120\" tests/checks/harness/write-boundary.test.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/harness/write-boundary.test.ts"
  }
}
```
