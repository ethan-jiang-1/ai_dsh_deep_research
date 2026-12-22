---
status: 修复落地
severity: P0
opened: 2026-12-22
source: contract
---

# BUG-997：isRepoScaffoldPath 用可变 cwd 而非 workspaceRoot——cd drt_<slug> 后写 notes/ 或 docs/ 直接绕过 Critic/Method-Editor 只读守卫

> 严重级别：P0｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C1（RE-51 / RE-31）：按 RE-31 ParseGap 思路测试可变 `cwd`（`workingDirectory.get()`）与不可变 `workspaceRoot`（`session.header.cwd`）差异；独立 Node 脚本复现。

## 症状

会话 `cd drt_demo` 后，相对路径 `notes/final.md`、`docs/x.md`、`tests/x.md`、`packages/x.md` 或 `content/templates/x.md` 被 `isRepoScaffoldPath` 误判为仓级脚手架目录并豁免，`isCriticRestrictedTarget` 与 `isMethodEditorRestrictedTarget` 均返回 `false`（直接放行越权写入）。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/可用性主路径，须优先处理
- 表面 / 边界：pack guards（guards/policy.ts · guards/index.ts） / ② 行为
- DSH 不变量：fail-loud — 只读角色在 bundle 内的写守卫不得受会话 `cd` 影响
- 触及面：pack 公共行为 / 运行态硬边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `guards/policy.ts`

```text
isCriticRestrictedTarget('notes/final.md', '/Users/alice/drt_demo')
// Actual:   false (allowed!)   Expected: true
isMethodEditorRestrictedTarget('docs/foo.md', '/ws/drt_demo')
// Actual:   false (allowed!)   Expected: true
```

## 根因（假设 → 已证）

已证：`guards/policy.ts:260` 的 `isRepoScaffoldPath(norm, cwd)` 将 `normalizeGuardPath` 返回的**相对可变 `cwd`** 拼写拿去匹配 `REPO_SCAFFOLD_REL_RE`（`/^(?:docs|notes|tests|packages)\//i`）与 `TEMPLATE_DIR_RE`；且 `guards/index.ts:452,465,477` 传入可变 `cwd` 而非 `workspaceRoot`。

## 牵出的失败类

- 同机制第 1 次（mutable cwd vs workspaceRoot 混淆）｜处置：类修 — 脚手架豁免与 bundle 归属判定统一以 `workspaceRoot` 为锚。

## 修法

`isRepoScaffoldPath` 须先按 `cwd` 解析到绝对路径，再对照不可变 `workspaceRoot` 计算相对路径并拒绝位于任何 `drt_*/` 内的子路径；`guards/index.ts` 将 `workspaceRoot` 一并传给写守卫。

## 修复判据

- `cd drt_demo` 后 `notes/final.md`、`docs/x.md`、`tests/x.md`、`packages/x.md`、`content/templates/x.md` 在 Critic 与 Method-Editor 下全被拒绝。
- 负控：工作区根（非 `drt_*` 内）写仓级 `docs/foo.md` 与 `notes/foo.md` 仍保持原有脚手架豁免语义。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-997",
    "exit": 1,
    "output": "AssertionError: false !== true for notes/final.md under cd drt_demo"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-997",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
