---
status: 修复落地
severity: P0
opened: 2026-12-22
source: contract
---

# BUG-998：validatePresentGuard 丢弃原始词法路径——drt_<slug>/final 为目录 symlink 时绕过 present-prereq 交付未审稿

> 严重级别：P0｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C1（RE-51 / RE-31）：对照 `guards/policy.ts` 写守卫（保留 `rawGuardCandidates`）与 `validatePresentGuard` 及 vendor `tool-present/src/index.ts:86-91` 差分；tmpdir symlink 动态复现。

## 症状

工作区内存在目录符号链接 `drt_demo/final -> /ws/data-v2`（内含 `v1.md`，但 `readiness: FAIL` 且无 HITL2）。调用 `present({ files: [{ path: "drt_demo/final/v1.md" }] })` 时，守卫返回 `null` 放行，而 vendor `tool-present` 仅对叶子 `lstat`，直接将未审稿作为交付件呈出。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/可用性主路径，须优先处理
- 表面 / 边界：pack guards（guards/policy.ts）× vendor `tool-present` / ② 行为
- DSH 不变量：fail-loud — 交付前置守卫与 `tool-present` 实际读取路径同源不可绕过
- 触及面：pack 公共行为 / 运行态硬边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — tmpdir 创建 symlink `drt_demo/final -> data-v2` 后直调 `validatePresentGuard`

```text
symlinkSync(join(root, 'data-v2'), join(root, 'drt_demo', 'final'))
validatePresentGuard({ args: { files: [{ path: 'drt_demo/final/v1.md' }] }, cwd: root, workspaceRoot: root, io })
// Actual:   null (bypassed!)   Expected: '[guard:present-prereq] ...'
```

## 根因（假设 → 已证）

已证：`guards/policy.ts:561-575,714-730`：`extractPresentPaths` → `presentPathForRoot` → `normalizeGuardPath` 先把目录 symlink 物理展开为 `data-v2/v1.md`，丢失了 `drt_demo/final/` 词法身份，导致 `resolveFinalWithinCwd` 与终稿族正则同时失配（`targets.length === 0`）。

## 牵出的失败类

- 同机制第 2 次（目录 symlink 丢失 `drt_` 身份；写守卫已用 `rawGuardCandidates` 修复，present 守卫漏接）｜处置：类修。

## 修法

`validatePresentGuard` 同时检查原始词法候选（`rawGuardCandidates`）与物理落点候选；任一候选命中 `drt_*`/`final` 族即走严格前置校验， symlink 逃逸一律返回 `PRESENT_PREREQ_UNMET`。

## 修复判据

- `drt_demo/final -> data-v2` 时 `present("drt_demo/final/v1.md")` 与 `cd drt_demo/final` + `present("v1.md")` 均被拒。
- 负控：普通非 `drt_*` 目录 `data-v2/v1.md`（无 `drt_` symlink）仍正常放行。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-998",
    "exit": 1,
    "output": "AssertionError: symlinked final/ 必须被 present-prereq 拦截"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-998",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
