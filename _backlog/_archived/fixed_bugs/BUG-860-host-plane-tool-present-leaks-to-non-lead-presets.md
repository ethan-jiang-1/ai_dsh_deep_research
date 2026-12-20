---
status: 已修
severity: P0
opened: 2026-12-20
source: contract
---

# BUG-860：Host 平面 `tool-present` 泄漏到全部非 Lead 角色，独立非 Lead 会话绕过 `validateTeamToolGuard`

> 严重级别：P0｜发现：2026-12-20｜状态：已修（2026-12-20；移除 host 根 bundle 的 tool-present insert，仅在 lead preset 声明；去向：none — 机械修复；审查：通过 — agent 自审，presets.spec + bundle-composition 32 passed）

## 抓法
读 `cordis.patch.yml` 的 `tool-present` 行（Host 平面全局挂载）与 vendor `tools/src/index.ts` 的 `visible` 过滤逻辑，再读 `guards/policy.ts` 的 `validateTeamToolGuard`；用临时脚本直接调 `validateTeamToolGuard({toolName:"present", preset:"method-editor", isSubagent:false})` 与 critic root。

## 症状
`cordis.patch.yml` 在全局 Host 层挂载 `tool-present` → `ToolsService.visible` 把 `present` 注入 method-editor/scout/analyst/critic/research-worker/research-wave；`validateTeamToolGuard` 只在 `isSubagent === true` 时禁 `present`，独立根会话（method-editor 始终是根会话、critic root）都放行 → 可调用 `ctx.fs.lstat/stat` 探测文件并写入 `deliverables/presented` 事件。

## 分诊与授权
- 严重级：P0 — 非 Lead 角色获得 Lead 独有 `present` 工具，违反 `roles.md` 的工具面边界并可在无 fs 权限的会话探测文件。
- 表面 / 边界：host plugin（`cordis.patch.yml`） / ③ 注册
- DSH 不变量：registrations are effects — 工具面应只在 Lead preset 的 scoped 组合
- 触及面：pack 公共行为 — 工具面
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本（纯函数）
边界：③ 注册（`validateTeamToolGuard`）

```js
validateTeamToolGuard({ toolName: 'present', preset: 'method-editor', isSubagent: false }) // => null
validateTeamToolGuard({ toolName: 'present', preset: 'critic', isSubagent: false }) // => null
```

## 根因（假设 → 已证）
`tool-present` 被挂到 Host 全局（bundle 行）而非只在 lead preset 的 scoped 组合；`validateTeamToolGuard` 的「present 仅 Lead」规则漏了根会话分支。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「Host 平面工具泄漏到所有 preset；guard 只看 isSubagent 不看根 preset」。

## 修法
把 `tool-present` 移到 `presets/lead.patch.yml`（或 guard 里对非 lead preset 根会话也禁 present）；按 `roles.md` 的「仅 Lead 持有 tool-present」落实。

## 修复判据
method-editor/scout/analyst/critic/research-worker/research-wave 的可见工具面没有 present（真挂载）；lead 有；subagent 无。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`presets.spec.ts` + `bundle-composition.vendor.spec.ts` 32 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/cordis.patch.yml", "packages/deep-research-pack/presets/lead.patch.yml", "tools/record/research.overlay.yml", "packages/deep-research-pack/README.md", "packages/deep-research-pack/README.zh.md", "docs/architecture.md", "docs/reference/package-catalog.generated.md", "tools/release/product-manual.md", "_dist/安装手册.md", "tools/record/render-overlay.ts", "checks/smoke/preset.e2e.ts", "tests/pack/scripts/presets.spec.ts", "tests/vendor/bundle-composition.vendor.spec.ts", "tests/fixtures/guard-ledger/ledger.json", "tests/checks/repo/shipped-surface.test.ts"],
  "red": { "command": "pnpm exec vitest run tests/pack/scripts/presets.spec.ts tests/vendor/bundle-composition.vendor.spec.ts", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/pack/scripts/presets.spec.ts tests/vendor/bundle-composition.vendor.spec.ts", "exit": 0 },
  "guard": { "path": "tests/vendor/bundle-composition.vendor.spec.ts" }
}
```
