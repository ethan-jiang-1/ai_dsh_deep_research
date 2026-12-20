---
status: 已修
severity: P0
opened: 2026-12-20
source: contract
---

# BUG-861：`research:run-anchor` 在真实 Cordis 启动中静默永不注册 + 重开态锚点失真

> 严重级别：P0｜发现：2026-12-20｜状态：已修（2026-12-20；`ctx.inject(['systemPrompt'])` 替代同步 get、`runAnchorTextOf` 消费 `reopenedAt`；去向：none — 机械修复；审查：通过 — agent 自审，run-anchor.spec.ts 6 passed）

## 抓法
读 `src/index.ts` 的 `getOptionalHostService(ctx,'systemPrompt')` 同步取服务与 vendor `system-prompt/src/index.ts` 的 `static inject = ['sessionProjections']` + 异步 `[Service.init]()`；用真实 `vendor/dsh/vendor/cordis/lib/index.js` 建 `Context`，先挂 pack、10ms 后异步 `provide('systemPrompt', ...)`，观察 `research:run-anchor` 是否注册（false）。

## 症状
`inject = []` 的 pack 首 tick 同步 `apply` 时 `systemPrompt` 还未由 SystemPrompt（inject sessionProjections + async init）提供 → `getOptionalHostService` 拿到 undefined → 跳过注册，且整个生命周期 / HMR 后都不再注册（单测同步 `ctx.provide` 掩盖）。另 `run-anchor.ts` 未消费 `reopenedAt` → 重开补查经 compaction 后仍注入 `phase=delivered`。

## 分诊与授权
- 严重级：P0 — 压缩后的 runtime context 锚点永不生效；重开会话仍被注入已交付态。
- 表面 / 边界：host plugin（`src/index.ts` + `lib/events/run-anchor.ts`） / ③ 注册
- DSH 不变量：registrations are effects — 注册须随服务就绪重挂
- 触及面：pack 公共行为 — runtime context 注入
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 真实 `vendor/dsh/vendor/cordis/lib/index.js` 启动序
边界：③ 注册（真实 Cordis 启动）

```js
const ctx = new Context()
ctx.plugin({ name: 'pack', inject: [], apply: applyPack })
await sleep(10)
ctx.provide('systemPrompt', { context: (spec) => { /* research:run-anchor */ } })
await sleep(20)
// 观察输出: registeredAnchor === false
```

## 根因（假设 → 已证）
同步 `ctx.get` 竞态；`run-anchor` 的投影视图缺 `reopenedAt`。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「同步 get 服务 vs vendor async init；锚点漏消费 reopenedAt」。

## 修法
用 `ctx.inject(['systemPrompt'], scoped => ...)` 在服务就绪后注册（同其他行）；`run-anchor.ts` 用 `reopenedAt` 派生 phase。

## 修复判据
真 Cordis 启动序（先挂 pack 后 provide）后 `research:run-anchor` 已注册；`reopenedAt != null` 时 anchor 文本体现重开态；负控：method-editor 仍返回空串。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/pack/contract/run-anchor.spec.ts` 6 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/index.ts", "packages/deep-research-pack/src/lib/events/run-anchor.ts", "tests/pack/contract/run-anchor.spec.ts"],
  "red": { "command": "pnpm exec vitest run tests/pack/contract/run-anchor.spec.ts -t BUG-861", "exit": 1, "output": "Tests 2 failed | 4 skipped (6)" },
  "green": { "command": "pnpm exec vitest run tests/pack/contract/run-anchor.spec.ts -t BUG-861", "exit": 0, "output": "Tests 2 passed | 4 skipped (6)" },
  "guard": { "path": "tests/pack/contract/run-anchor.spec.ts" }
}
```
