---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1076：0f724974 修漏（BUG-985）：sanitizeHostPaths 原样泄漏 file:///、UNC 路径与含空格路径尾部

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：围绕 BUG-985 构造 `file:///`、`\\server\share\...`、无引号含空格路径；动态复现。

## 症状

`sanitizeHostPaths` 对 `file:///Users/alice/secret/job.json` 与 `\\server\share\secret.txt` 完全不脱敏；对 `C:\Program Files\app\secret.txt` 仅脱掉前段泄漏 `Files\app\secret.txt`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：mcp（mcp/src/service.ts） / ② 行为
- DSH 不变量：fail-loud — 公开错误文本不得泄漏宿主绝对路径
- 触及面：mcp 公共行为（`0f724974` 不完整修复）
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `sanitizeHostPaths`

```text
sanitizeHostPaths('Failed loading file:///Users/alice/secret/job.json')
// Actual: 'Failed loading file:///Users/alice/secret/job.json'
sanitizeHostPaths('Open \\\\server\\share\\secret.txt failed')
// Actual: 'Open \\\\server\\share\\secret.txt failed'
sanitizeHostPaths('Open C:\\Program Files\\app\\secret.txt failed')
// Actual: 'Open <path> Files\\app\\secret.txt failed'
```

## 根因（假设 → 已证）

已证：`mcp/src/service.ts:50-65` 的 `PUBLIC_HOST_PATH_RE` 使用 `\/(?!\/)` 跳过 `file:///`，未收 UNC 形态，且在首个空白处截断。

## 牵出的失败类

- 同机制第 2 次（BUG-985 正则覆盖不全）｜处置：类修。

## 修法

先脱敏 `file://` URI 与 UNC 路径（`\\\\[^\\\s]+\\[^\\\s]+`），再脱敏引号内与常见含空格绝对路径（如 `Program Files`/`My Docs` 等非终止扩展段），并保持 URL `https://` 不误伤。

## 修复判据

- `file:///`、UNC、含空格 POSIX/Windows 绝对路径均被完整替换为 `<path>`；普通 `https://` URL 不被破坏。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1076",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1076",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
