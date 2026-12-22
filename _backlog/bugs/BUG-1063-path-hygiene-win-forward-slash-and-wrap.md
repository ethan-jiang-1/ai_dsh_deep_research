---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1063：path-hygiene 漏检 C:/Users/... 正斜杠路径且把 C:\Users\alice\x.md 包成 drt_x/C:/Users/alice/x.md

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：对照 `f-repo.ts:116` 与 `path-hygiene.ts:11,102-118`；动态复现。

## 症状

`HOME_PATH` 只认反斜杠 `C:\Users\` 漏掉 `C:/Users/alice`；`portableBundlePath("C:\\Users\\alice\\x.md", "/ws/drt_x")` 在 POSIX 返回 `"drt_x/C:/Users/alice/x.md"` 而非 `null`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：run-gates（checks/lib/shared/path-hygiene.ts） / ② 行为
- DSH 不变量：fail-loud — 与 `f-repo.ts:116` `host-paths` 规则同源
- 触及面：门禁与验收合同
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `portableBundlePath`

```text
portableBundlePath('C:\\Users\\alice\\x.md', '/ws/drt_x')
// Actual:   'drt_x/C:/Users/alice/x.md'
// Expected: null
```

## 根因（假设 → 已证）

已证：`path-hygiene.ts:11` 与 `:102-118` 未覆盖正斜杠盘符 home 路径及 POSIX 上盘符绝对路径判定。

## 牵出的失败类

- 同机制第 3 次（跨平台路径差分）｜处置：类修。

## 修法

`HOME_PATH` 统一 `[\\/]`；`portableBundlePath` 改用盘符感知的 `isAnyAbsolutePath`。

## 修复判据

- `C:/Users/alice` 与 `file:///C:/Users/alice` 被拦截；`portableBundlePath("C:\\Users\\alice\\x.md", "/ws/drt_x")` 返回 `null`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/path-hygiene.ts",
    "tests/run/gates/path-hygiene.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/path-hygiene.spec.ts -t BUG-1063",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/path-hygiene.spec.ts -t BUG-1063",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/path-hygiene.spec.ts"
  }
}
```
