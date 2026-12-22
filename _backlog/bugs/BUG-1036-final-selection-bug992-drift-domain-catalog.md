---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1036：domain.ts 与 runs-catalog.ts 仍违背 BUG-992——丢弃合法 readable-v2 且选中孤儿 brief-v3/readable-v3

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：按 RE-51 多投影差分对拍 `domain.selectPreferredFinalFiles`、`runs-catalog.preferredFinalPathOf`、`final-target.finalTargetOf`；动态复现。

## 症状

`selectPreferredFinalFiles(["v2.md", "readable-v2.md", "readable-v3.md"], false)` 丢弃合法的 `readable-v2.md`（返回 `reader: null`）；`["v2.md", "brief-v3.json"]` 选中不存在 `v3.md` 的孤儿 `brief-v3.json`；`runs-catalog` 让孤儿 `readable-v3.md` 覆盖 `v2.md`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/domain.ts · src/lib/workspace/runs-catalog.ts） / ② 行为
- DSH 不变量：fail-loud — 终稿与伴随件版本选择必须与 `final-target.ts:537` 同源
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 动态复现

```text
selectPreferredFinalFiles(['v2.md', 'readable-v2.md', 'readable-v3.md'], false).reader // Actual: null (Expected: 'final/readable-v2.md')
selectPreferredFinalFiles(['v2.md', 'brief-v3.json'], false).brief // Actual: 'final/brief-v3.json' (Expected: null)
preferredFinalPathOf({ rootPath: 'drt_x', hasFinalMd: false, latestFinalVersion: 2, latestReaderVersion: 3 }) // Actual: 'drt_x/final/readable-v3.md'
```

## 根因（假设 → 已证）

已证：`domain.ts:687` 比的是 `latestReaderVersion === latestFinalVersion` 而非 `includes("readable-v" + latestFinalVersion + ".md")`；`:701` 允许 `latestBriefVersion >= latestFinalVersion`；`runs-catalog.ts:276` 允许 `latestReaderVersion >= latestFinalVersion`。

## 牵出的失败类

- 同机制第 3 次（终稿版本选择多实现漂移，参考 BUG-992）｜处置：类修。

## 修法

三处统一委托 `final-target.ts` 的 `finalTargetOf` / `briefTargetOf`（或同源共享辅助函数），删除重复的版本比较逻辑。

## 修复判据

- 上述三例在 `domain.ts`、`runs-catalog.ts`、`final-target.ts` 输出完全一致：选 `readable-v2.md`、忽略孤儿 `brief-v3.json` 与 `readable-v3.md`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/domain.ts",
    "packages/deep-research-pack/src/lib/workspace/runs-catalog.ts",
    "tests/pack/contract/core-decoupling.spec.ts",
    "tests/cockpit/lib/workspace/runs-catalog.spec.ts",
    "tests/cockpit/client/research-hub-panel.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/contract/core-decoupling.spec.ts -t BUG-1036",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/contract/core-decoupling.spec.ts -t BUG-1036",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/core-decoupling.spec.ts"
  }
}
```
