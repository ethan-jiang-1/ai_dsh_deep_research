---
status: 已修
severity: P1
opened: 2026-12-20
source: audit
---

# BUG-881：`startup/boot.ts` 孤儿会话与竞态 + `reconcileColdSessions` 缓存空转/永久泄漏活 Agent 与写锁 + `team/mode` 污染复用会话

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；workspaceId+取消检查、inject wait、冷对账 no rename + cache write + summaryKeys、preset 切换清 team/mode；去向：none — 机械修复；审查：通过 — agent 自审，四 spec 35 passed）

## 抓法
读 `startup/boot.ts`、`src/index.ts` 的 `reconcileColdSessions` 与 `agent/created` 监听，对照 vendor `session-controller/src/commands.ts` 的 `create`、`session-projection-cache/src/index.ts` 的缓存写路径、`agent-preset/selected` 事件。

## 症状
- `boot.ts` 传 `cwd` 不传 `workspaceId`，上游仅在 `workspaceId` 时 `attachSession` → 所有启动 Lead 会话脱离工作区分组；`inject:['workspaceRegistry']` 同步 `ctx.get('sessionController')` 竞态；取消后无 `cancelled()` 检查即写 settings。
- `reconcileColdSessions` 只读 `open` + `getProjections(data,undefined)` 不写 `sessionProjectionCache`（单测 mock 掩盖），把 `summary:false` 投影泄给 `api-session/added`；无标题冷会话 `sessionController.rename()` 会 `agents.resume()` 永久泄漏活 Agent 与写锁、强制迁移旧版会话并把兜底标题钉死为 user。
- `src/index.ts` 只听 `agent/created` 不听 `agent-preset/selected` → 空白 lead 复用为 method-editor 时泄漏 `team/mode: true` 且跳过 composedPreset。

## 分诊与授权
- 严重级：P1 — 会话归属错位 / 资源永久泄漏 / Team 权限污染。
- 表面 / 边界：host plugin + startup / ③ 注册
- DSH 不变量：registrations are effects / 资源生命周期 — 冷对账不得 resume
- 触及面：入口链 / pack 公共行为
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：未复现 — 读法协议：对照 `boot.ts` 的 `sessions.create({cwd, agentPreset, sessionId})`（无 workspaceId）与 vendor `create` 的 `attachSession` 分支、`reconcileColdSessions` 的只读 `open` + `getProjections(data,undefined)` 与 `session-projection-cache` 的写入条件即可判定；实跑需真启动 profile。

## 根因（假设 → 已证）
`boot.ts` 传 `cwd` 而非 `workspaceId`；`ctx.get` 同步竞态；`reconcile` 使用只读 API 却假定有副作用；preset 变更未监听了。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「对 0.3.0 API 的副作用假设错误；事件订阅缺一」。

## 修法
传 `workspaceId` 而非 `cwd`；用 `ctx.inject` 等 sessionController；reconcile 改走官方缓存 / 不要用 `rename` 冷会话；监听 `agent-preset/selected` 并清理 `team/mode`。

## 修复判据
启动会话归属工作区；缓存行存在；无泄漏；preset 切换后 `team/mode` 不污染。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；host-session-titles / startup / startup-effect / host-projection 四 spec 35 passed；`pnpm typecheck:noemit` 通过）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/index.ts", "packages/deep-research-pack/src/startup/boot.ts", "packages/deep-research-pack/src/startup/index.ts", "tests/pack/contract/host-session-titles.spec.ts", "tests/pack/startup/startup.spec.ts", "tests/pack/startup/startup-effect.spec.ts", "tests/pack/contract/host-projection-plugin.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/pack/startup/startup.spec.ts tests/pack/startup/startup-effect.spec.ts tests/pack/contract/host-session-titles.spec.ts tests/pack/contract/host-projection-plugin.spec.ts -t BUG-881", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/pack/startup/startup.spec.ts tests/pack/startup/startup-effect.spec.ts tests/pack/contract/host-session-titles.spec.ts tests/pack/contract/host-projection-plugin.spec.ts -t BUG-881", "exit": 0 },
  "guard": { "path": "tests/pack/contract/host-session-titles.spec.ts" }
}
```
