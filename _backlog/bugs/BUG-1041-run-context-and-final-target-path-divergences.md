---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1041：run-context 放行 Windows 绝对路径；finalPathOf/finalPathOfWithin/isFinalAddress 存在四处边界分歧

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：围绕 `run-context.ts` 与 `final-target.ts` 执行路径矩阵；动态复现。

## 症状

(1) `run-context.ts` `safeFile`/`safeDir` 仅拒 `/` 不拒 `C:/`，`view.read("C:/etc/passwd")` 返回 `drt_x/C:/etc/passwd`；(2) `finalPathOf("/ws/backups/drt_x/final/v1.md")` 返回 `"drt_x/final/v1.md"`（与 `finalPathOfWithin` 及 `run-context` 不一致），且未折叠 `notes/../`；(3) `finalPathOfWithin("/drt_x/final/v1.md", "/")` 返回 `null`；(4) `isFinalAddress` 解码 `%2F` 后误认领 `archive%2Fdrt_x/final.md`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（run-context.ts · final-target.ts） / ② 行为
- DSH 不变量：fail-loud — 工作区路径包含性与终稿族识别必须单一口径
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 动态复现

```text
finalPathOf('/ws/backups/drt_x/final/v1.md')                         // Actual: 'drt_x/final/v1.md'
finalPathOfWithin('/drt_x/final/v1.md', '/')                           // Actual: null
isFinalAddress('dsh-resource://file/session/s1/archive%2Fdrt_x/final.md') // Actual: true
```

## 根因（假设 → 已证）

已证：`run-context.ts:129-158,183-189` 与 `final-target.ts:179,215,571` 各自手写路径规则，未共享盘符/根 `cwd` 尾斜杠处理与段内 `%2F` 拒收。

## 牵出的失败类

- 同机制第 2 次（跨模块路径规则漂移）｜处置：类修。

## 修法

拒绝 `C:/` 绝对路径、`backups/`/`fixtures/` 非束前缀与段内 `%2F`/`%5C`；先 `normalizeAbsolute` 再检前缀；根 `cwd`（`/`、`C:/`）不再双拼斜杠。

## 修复判据

- `C:/etc/passwd`、`backups/drt_x/...`、`archive%2Fdrt_x/...` 均返回拒绝/`null`；根 `cwd` 下 `/drt_x/final/v1.md` 正常返回 `drt_x/final/v1.md`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/run-context.ts",
    "packages/deep-research-pack/src/lib/run/final-target.ts",
    "tests/run/gates/run-context.spec.ts",
    "tests/run/gates/final-target.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/final-target.spec.ts -t BUG-1041",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/final-target.spec.ts -t BUG-1041",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/final-target.spec.ts"
  }
}
```
