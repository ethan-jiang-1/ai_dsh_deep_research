---
status: 已修
severity: P0
opened: 2026-12-20
source: contract
---

# BUG-858：`validatePresentGuard` 与 `tool-present` 的 cwd 分裂（绕过交付前置 + 误拒合法交付）

> 严重级别：P0｜发现：2026-12-20｜状态：已修（2026-12-20；present 前置守卫按会话 cwd 解析并用 workspaceRoot 判 bundle 归属；去向：none — 机械修复；审查：通过 — agent 自审，guards-effect.spec.ts 29 passed）

## 抓法
对照 `vendor/dsh/packages/deliverables/tool-present/src/index.ts` 的 `ctx.workingDirectory.ensure(exec.agent)` 与 `guards/index.ts` 调 `validatePresentGuard` 时硬塞 `cwd: workspaceRoot` 的差异；用临时 node 脚本调用 `validatePresentGuard({args, cwd: ws, io})` 验证。

## 症状
- `cd drt_demo/final` 后 `present({files:[{path:"v1.md"}]})` 被护栏按 `<ws>/v1.md` 解析 → 不匹配 `drt_*`/`final/` → targets 为空 → 放行；真实 `tool-present` 按 session cwd 解析为 `drt_demo/final/v1.md`，交付未审稿。
- `cd drt_demo` 后合法 `present({files:[{path:"final/readable-v1.md"},{path:"final/v1.md"}]})` 被护栏按 `<ws>/final/...` 拒绝。

## 分诊与授权
- 严重级：P0 — 交付前置（readiness PASS / HITL2 / 读者版）可被相对路径完整绕过，同时误杀合法交付。
- 表面 / 边界：pack lib（`guards`） / ② 行为
- DSH 不变量：fail-loud — 守卫与真实执行器解析同一输入必须同判
- 触及面：pack 公共行为 — present 前置守卫
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`validatePresentGuard`）

```js
validatePresentGuard({ args: { files: [{ path: 'v1.md' }] }, cwd: ws, io }) // => null（放行）
validatePresentGuard({ args: { files: [{ path: 'final/readable-v1.md' }, { path: 'final/v1.md' }] }, cwd: ws, io })
// => '[guard:present-prereq] 交付副本必须在当前研究工作区内且属于 drt_<slug>/final 族…'
```

## 根因（假设 → 已证）
`guards/index.ts` 调 `validatePresentGuard` 时强制用 `workspaceRoot`，而非 `workingDirectory.ensure` 的会话 cwd；`resolveFinalWithinCwd` / `finalPathOfWithin` 依赖 cwd 与 `tool-present` 一致。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「护栏与执行器各自解析相对路径，未共享同一 cwd 解析入口」。

## 修法
守卫侧解析 present 路径时使用与 `tool-present` 相同的 `workingDirectory.ensure(exec.agent, signal)`（或等价的会话 cwd 同步解析），不要硬塞 `workspaceRoot`。

## 修复判据
同一 `cd drt_demo/final` + present `v1.md` 被 `present-prereq` 拒；同一 `cd drt_demo` 合法 present 通过；负控：workspace root present 合法通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/pack/guards/guards-effect.spec.ts` 29 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/guards/policy.ts", "packages/deep-research-pack/src/guards/index.ts", "tests/pack/guards/guards-effect.spec.ts"],
  "red": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t \"BUG-857|BUG-858|BUG-859\"", "exit": 1, "output": "Tests 3 failed | 26 skipped (29)" },
  "green": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t \"BUG-857|BUG-858|BUG-859\"", "exit": 0, "output": "Tests 3 passed | 26 skipped (29)" },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
