---
status: 修复落地
severity: P1
opened: 2026-12-22
source: toolchain
---

# BUG-1061：write-boundary 与 secrets-untracked 可被 .env.example 后缀、大小写及直接 A 进 notes/archived/ 绕过

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：构造 4 条绕过条目直调 `evaluateStagedWriteBoundary`；动态复现。

## 症状

`[claude.md, .ENVRC, prod.key.env.example, notes/archived/decisions/2026-12-22-fake.md]`（`status: "A"`）全部通过，返回 `{ ok: true, reasons: [] }`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：harness / verify（checks/lib/harness/write-boundary.ts · checks/verify/gates/f-repo.ts） / ② 行为
- DSH 不变量：fail-loud — pre-commit 写边界守卫必须大小写无关且不豁免私钥文件
- 触及面：门禁与验收合同
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `evaluateStagedWriteBoundary`

```text
evaluateStagedWriteBoundary({ stagedEntries: [
  { status: 'A', path: 'claude.md' }, { status: 'A', path: '.ENVRC' },
  { status: 'A', path: 'prod.key.env.example' },
  { status: 'A', path: 'notes/archived/decisions/2026-12-22-fake.md' },
], allowVendorBump: false })
// Actual: { ok: true, reasons: [] }
```

## 根因（假设 → 已证）

已证：`write-boundary.ts:9,12,111,115-120` 与 `f-repo.ts:48-55`：`!rel.endsWith(".env.example")` 宽豁免覆盖 `.key`/`.pem`/`.credentials.yaml`；正则大小写敏感；`validArchiveMove` 放行无 `oldPath` 的 `status: "A"`。

## 牵出的失败类

- 同机制第 1 次（RE-51 守卫豁免过宽 + 大小写绕过）｜处置：类修。

## 修法

只对精准 basename `.env.example`（或 `*.env.example` 且不含 `.key`/`.pem`/`.credentials`）豁免；正则加 `/i`；归档区仅允许来自 `notes/implemented|proposed/` 的 `R`（带 `oldPath`）。

## 修复判据

- 上述 4 条全部被 `evaluateStagedWriteBoundary` 与 `secrets-untracked` 拒绝；`.env.example` 模板本身与合法 `git mv` 归档仍放行。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/write-boundary.ts",
    "checks/verify/gates/f-repo.ts",
    "tests/checks/harness/write-boundary.test.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/checks/harness/write-boundary.test.ts -t BUG-1061",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/checks/harness/write-boundary.test.ts -t BUG-1061",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/harness/write-boundary.test.ts"
  }
}
```
