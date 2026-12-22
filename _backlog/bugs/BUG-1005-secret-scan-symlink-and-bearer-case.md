---
status: 修复落地
severity: P0
opened: 2026-12-22
source: contract
---

# BUG-1005：secret-scan 交付物/过程文件穿透 symlink 读取宿主文件，且 bearer-token 正则大小写敏感

> 严重级别：P0｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：在 tmpdir 将 `final.md` 换为指向外部 `secret.txt` 的 symlink 并测试小写 `bearer`；动态复现。

## 症状

14 个白名单交付物/过程文件（6 `DELIVERABLE_FILES` + 8 `PROCESS_FILES`）绕过 `isSymbolicLink()` 过滤直接 `readFileSync`（读穿宿主文件，指目录则 `EISDIR` 崩溃）；另 `bearer-token` 正则缺 `/i`，小写 `Authorization: bearer eyJ...` 漏检返回 `exitCode: 0`。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/可用性主路径，须优先处理
- 表面 / 边界：run-gates（checks/lib/shared/secret-scan.ts） / ② 行为
- DSH 不变量：fail-loud — 数据区扫描不得跟随 symlink，敏感凭据模式须覆盖 RFC 6750 大小写无关 scheme
- 触及面：门禁与验收合同 / 安全扫描
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — tmpdir 直调 `evaluateSecretScan`

```text
symlinkSync(secretTxt, join(bundle, 'final.md'))
evaluateSecretScan(bundle) // Actual: symlinkExit=1 (read through to external secret.txt!)
writeFileSync(join(bundle, 'final.md'), 'Authorization: bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9abc')
evaluateSecretScan(bundle) // Actual: lowercaseBearerExit=0 (findings=0)  Expected: exitCode=1
```

## 根因（假设 → 已证）

已证：`checks/lib/shared/secret-scan.ts:82-83,97,100-108,124` 的 `add(rel)` 用 `existsSync` 而非 `lstatSync(...).isFile()`，并将这些文件预塞进 `seen` 跳过后续 `walk()` 的 symlink 检查；`:17` 的 `bearer-token` 正则无 `/i`。

## 牵出的失败类

- 同机制第 2 次（BUG-868/895 只补了 `walk()`，漏了固定白名单 `add()`；BUG-968 大小写 Bearer 同源）｜处置：类修。

## 修法

`add(rel)` 改用 `lstatSync` 拒绝 symlink/非普通文件（并报 finding），同时给 `bearer-token` 正则补 `/i` 标志（或对齐共享 RFC 6750 scheme 判定）。

## 修复判据

- symlinked `final.md`（指向文件或目录）被显式拒绝且不读取目标内容。
- `Bearer` / `bearer` / `BEARER` 均被检出 `bearer-token`（`exitCode: 1`）。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/secret-scan.ts",
    "tests/run/shared/secret-scan.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/shared/secret-scan.spec.ts -t BUG-1005",
    "exit": 1,
    "output": "AssertionError: symlinked final.md 不得进扫描面 (true !== false)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/shared/secret-scan.spec.ts -t BUG-1005",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/shared/secret-scan.spec.ts"
  }
}
```
