---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1014：BUG-879 修复不全：guards 仍有 6 处用 POSIX isAbsolute() / startsWith("/") 破坏 Windows 盘符路径

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C1（RE-51 / RE-31）：在 macOS 上向 `validatePresentGuard` 传入 `C:/ws/drt_x/final/v1.md`；动态复现。

## 症状

6 处（`policy.ts:262,349,516,564,567,700`、`guards/index.ts:274,292`）仍用 POSIX `isAbsolute()` 或 `.startsWith("/")`，导致 `C:/ws/drt_x/final/v1.md` 在 POSIX 上被拼成 `<repo>/C:/ws/drt_x` 而失配。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack guards（guards/policy.ts · guards/index.ts） / ② 行为
- DSH 不变量：fail-loud — 路径判定在 POSIX/Windows 盘符路径上语义一致
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `validatePresentGuard`

```text
validatePresentGuard({ args: { files: [{ path: 'C:/ws/drt_x/final/v1.md' }] }, cwd: 'C:/ws', workspaceRoot: 'C:/ws', io })
// Actual: '[guard:present-prereq] 无法定位在盘的 drt_<slug> bundle 目录（/Users/bowhead/ai_dsh_deep_research/C:/ws/drt_x）'
```

## 根因（假设 → 已证）

已证：BUG-879 新增 `isAnyAbsolutePath` 后未替换 `guards/` 内全部 `isAbsolute` / `startsWith("/")` 调用点。

## 牵出的失败类

- 同机制第 2 次（BUG-879 漏改调用点）｜处置：类修。

## 修法

统一替换为 `isAnyAbsolutePath`，并对 `path.relative`/`path.resolve` 做盘符根保护（不让 POSIX `resolve` 吞掉 `C:/`）。

## 修复判据

- 上述 6 处在 POSIX 宿主下处理 `C:/ws/drt_x/final/v1.md` 均能正确识别绝对盘符路径，不再拼接 `process.cwd()`。
- 负控：普通相对路径 `drt_x/final/v1.md` 行为不变。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1014",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1014",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
