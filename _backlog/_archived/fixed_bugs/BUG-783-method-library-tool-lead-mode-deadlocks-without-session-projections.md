---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-783：method-library-tool 在 mode='lead' 硬声明依赖 sessionProjections，无该服务时静默未挂载并与裸写守卫死锁

> 严重级别：P1｜发现：2026-12-13｜状态：已修

## 症状

Goal A（提交 `f4fa188c`）在 `packages/deep-research-pack/src/method-library-tool.ts` 中新增 `mode: 'lead'`，由 `presets/lead.patch.yml` 挂上并向 Lead 注册 `lead_method_library_save` / `lead_method_library_set_default` / `lead_method_library_remove`，同时注释明确写明 *"lead：不注册 UI projection"*，且 `registerLeadTools(ctx)` 全程不触碰 `ctx.sessionProjections`。
然而模块顶层第 50 行依然硬编码：
```ts
export const inject = ['tools', 'sessionProjections']
```
而同批禁止 Lead 裸改 `method-library.md` 的守卫插件 `packages/deep-research-pack/src/guards/index.ts:33` 仅声明 `export const inject = ['tools']`。
因此，在任意仅提供 `tools` 而不挂载 `sessionProjections` 的组合（headless runner、轻量化测试 harness、不含 API 投影服务的 CLI 宿主）中：
1. `method-library-tool`（`mode: 'lead'`）因 Cordis 依赖未齐被无限期挂起/静默不注册 `lead_method_library_*` 工具；
2. `deep-research-guards` 正常挂载并拦截 Lead 用 `write`/`edit`/`apply_patch` 修改 `method-library.md`（报错要求改用 `lead_method_library_save`）；
3. Lead 陷入完全死锁：既不能裸写，也没有专用工具可调。

## 分诊与授权

- 严重级：P1 — 在无 `sessionProjections` 宿主中导致 Goal A Lead 方法库写能力与护卫产生静默装配死锁（`method-library-tool` 零报错不挂载，`guards` 强阻断）
- 表面 / 边界：`host plugin`（`src/method-library-tool.ts`） / ③ 注册（Cordis `ctx.plugin` 依赖注入组合）
- DSH 不变量：registrations are effects & fail-loud（Host 插件仅对实际需要的服务声明强 `inject`；可选/模式专属服务应使用 `ctx.inject(['sessionProjections'], ...)`）
- 触及面：none — 使 `mode: 'lead'` 只硬依赖 `['tools']`，`mode: 'method-editor'` 才延迟注入 `'sessionProjections'`，与现行生产行为兼容
- 授权：自授权（P1 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 在仅提供 `tools` + `SystemPrompt` + `NativeToolExecutor` 的真 Cordis `Context` 上同时挂 `deep-research-guards` 与 `method-library-tool({ mode: 'lead' })` 100% 稳定复现死锁。
边界：`host plugin` — `packages/deep-research-pack/src/method-library-tool.ts:50`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts
```

实测输出：
```text
headless tools registered lead_method_library_save: false
headless bare write isError: true msg: Error: [guard:method-library-tool-only] Lead 禁止用 write/edit/apply_patch 直接修改工作区根 method-library.md；请改用专用窄工具 lead_method_library_save / lead_method_library_set_default / lead_method_library_remove。
```

## 根因（假设 → 已证）

`method-library-tool.ts:50` 将原本仅服务于 `mode: 'method-editor'`（`registerMethodEditorTools`）的 `'sessionProjections'` 留在模块级 `export const inject = ['tools', 'sessionProjections']` 中；当 Goal A 将同一插件扩展出不依赖 UI projection 的 `mode: 'lead'` 分支时，Cordis 在 `apply` 执行前就因缺少 `'sessionProjections'` 卡住插件挂载。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts` Charter 8 在真实 Cordis `Context` 上证明 `lead_method_library_save` 未注册（`false`），而同组 `deep-research-guards` 已生效并拦截 `write` 指向一个不存在的工具。
DSH 不变量：插件 `inject` 应精确反映最小必需服务依赖；若无 `sessionProjections` 服务，`lead` 模式本不应受阻塞。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修（可类比 `src/defaults/index.ts:96` 使用 `ctx.inject(['commands'], ...)` 分离必选与条件依赖的写法，排查所有带可选模式 `inject` 的 pack 插件）

## 修法

将 `packages/deep-research-pack/src/method-library-tool.ts:50` 收窄为 `export const inject = ['tools'] as const`：
- 当 `config.mode === 'lead'` 时直接注册 `lead_method_library_*`（完全不碰 `sessionProjections`）；
- 当 `config.mode === 'method-editor'` 时使用 `ctx.inject(['sessionProjections'], async (scoped) => ...)` 等待并注册 projection 与 `method_library_*` 工具（并用 `scoped.effect` 托管其生命周期，保持 `mode === 'method-editor'` 的 HMR-safety）。
注意同步核对 `tests/` 与 `checks/smoke/preset.e2e.ts` 中有关 `method-library-tool` `inject` 的既有断言。

## 修复判据

1. 报告例：仅有 `tools`（无 `sessionProjections`）的 Cordis `Context` 上挂载 `method-library-tool({ mode: 'lead' })` 能立即完成挂载并注册全部 3 个 `lead_method_library_*` 工具，不再出现与 `deep-research-guards` 的死锁。
2. 邻接变体：在 `method-editor` 模式下当 `sessionProjections` 先缺失后被提供时延迟挂载、`dispose` 后撤销彻底；在完整 Web 组合（含 `sessionProjections`）下 `lead` 与 `method-editor` 两套工具隔离保持不变。
3. 负控：`method-editor` 模式在 `sessionProjections` 永久缺席时绝不能绕过 UI claim 注册无鉴权的 `method_library_*`。

## 修复落地

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/method-library-tool.ts",
    "tests/pack/contract/method-library-tool-hmr.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/contract/method-library-tool-hmr.spec.ts",
    "exit": 1,
    "output": "AssertionError: inject=['sessionProjections', 'tools'] & BUG-783 deadlock without sessionProjections"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/contract/method-library-tool-hmr.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/method-library-tool-hmr.spec.ts"
  }
}
```
