---
status: 修复落地
severity: P0
opened: 2026-12-22
source: contract
---

# BUG-999：bundleRelativeOf 双重失效——cd drt_demo/review 后击穿 BUG-942，且 drt_* 命名工作区误拦非 bundle 文件

> 严重级别：P0｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C1（RE-51 / RE-31）：围绕 BUG-942（嵌套 `drt_notes/`）与 BUG-859（祖先目录 `drt_projects/`）做 `cwd` × 目标路径正交矩阵；独立 Node 脚本复现。

## 症状

(a) `cd drt_demo/review` 后写 `../drt_notes/review.md` 或 `../drt_notes/review/readiness.json`，`isCriticRestrictedTarget` 返回 `false`（允许 Critic 越权写嵌套目录）；`artifactOwnerRestriction("../drt_notes/final.md", "/ws/drt_demo/evidence", ...)` 误把嵌套文件当根 `final.md`。(b) 工作区叫 `/Users/alice/drt_projects` 时，非 bundle 文件 `drafts/x.md`、`scratch.md`、`final.md` 全被误拦。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/可用性主路径，须优先处理
- 表面 / 边界：pack guards（guards/policy.ts · guards/index.ts） / ② 行为
- DSH 不变量：fail-loud — 守卫边界不因 `cwd` 位置或工作区目录名发生漏拦或误拦
- 触及面：pack 公共行为 / 运行态硬边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `guards/policy.ts`

```text
isCriticRestrictedTarget('../drt_notes/review.md', '/ws/drt_demo/review')
// Actual: false (Expected: true)
isCriticRestrictedTarget('drafts/x.md', '/Users/alice/drt_projects')
// Actual: true  (Expected: false)
isMethodEditorRestrictedTarget('scratch.md', '/Users/alice/drt_projects')
// Actual: true  (Expected: false)
artifactOwnerRestriction('final.md', '/Users/alice/drt_projects', { isCritic: false, isTopLevelLead: false })
// Actual: { owner: 'lead', rel: 'final.md' } (Expected: null)
```

## 根因（假设 → 已证）

已证：`guards/policy.ts:316-340,478-482` 与 `guards/index.ts:465,477`：`common` 前缀用可变 `cwd` 而非 `workspaceRoot` 计算，导致 `cd` 进 bundle 后跳过外层 `drt_demo`；而当工作区自身以 `drt_` 开头时，正向循环为空后落回逆向循环（`:334-337`）把工作区名当成 bundle 根。`isMethodEditorRestrictedTarget` 也在 `rawGuardCandidates` 上裸匹配 `DRT_BUNDLE_RE`。

## 牵出的失败类

- 同机制第 3 次（BUG-859 / BUG-942 未收口）｜处置：类修 — 统一以 `workspaceRoot` 之后首个 `drt_*` 段为 bundle root，删去逆向兜底。

## 修法

给 `bundleRelativeOf` 显式传 `workspaceRoot`，只扫描 `workspaceRoot` 之后的第一个 `drt_*` 段；工作区根本身名为 `drt_*` 不视为 bundle。`isMethodEditorRestrictedTarget` 复用同一判定。

## 修复判据

- `cd drt_demo/review` 写 `../drt_notes/review.md` 与 `../drt_notes/review/readiness.json` 均被 Critic 守卫拒绝。
- 在 `/Users/alice/drt_projects` 下写 `drafts/x.md`、`scratch.md`、`final.md` 均不被误拦；写 `drt_projects/drt_real/final.md` 仍受 owner 保护。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-999",
    "exit": 1,
    "output": "AssertionError: ../drt_notes/review.md under cd drt_demo/review returned false"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-999",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
