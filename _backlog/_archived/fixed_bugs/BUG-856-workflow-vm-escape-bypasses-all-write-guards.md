---
status: 已修
severity: P0
opened: 2026-12-20
source: contract
---

# BUG-856：`research-wave` workflow VM 沙箱逃逸绕过全部写护栏

> 严重级别：P0｜发现：2026-12-20｜状态：已修（2026-12-20；guards 新增 workflow 固定配方 allowlist，任意 script 在工具体前被 WORKFLOW_RECIPE_FORBIDDEN；去向：none — 机械修复；审查：通过 — agent 自审，guards-effect 30 passed）

## 抓法
读 `workers/research-wave.patch.yml` 的 workflow 行与 `src/guards/index.ts` 的 `WRITE_TOOLS` 闭集，再读 `vendor/dsh/packages/workflow/workflow-ptc/src/runtime.ts` 的 `vm.createContext` 与 `ptc-runtime-node` 的 `disableNodeApi` 默认值；用 `node --input-type=module --import tsx/esm` 临时脚本复刻 `vm.createContext({})` + `Object.freeze(log)`，执行 `log.constructor.constructor("return process")().getBuiltinModule("node:fs")`。

## 症状
`research-wave` 的 `workflow` 脚本可通过宿主 realm 函数原型链拿到 `process` → `node:fs`，在 OS `workspace-write` 沙箱内任意写（伪造 `review/readiness.json`、`final/v1.md`、裸改 `method-library.md` / `research-defaults.json`）并发起任意外联，绕过 `fetch-fallback` 外发策略。`guards/index.ts` 只检查 `WRITE_TOOLS` 四个工具（write/edit/apply_patch/multiedit），`workflow` 不在其中。

## 分诊与授权
- 严重级：P0 — 写护栏与 SSRF 边界的整体绕过，worker 可伪造交付与审查工件。
- 表面 / 边界：pack preset（`workers/research-wave.patch.yml` workflow 行） / ③ 注册（vm 沙箱配置）
- DSH 不变量：硬边界优先于散文（R1）——写守卫不覆盖 workflow 脚本执行面
- 触及面：pack 公共行为 — workflow/guard 边界
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本（读 vendor 源码 + 复刻 vm 逃逸原语）
边界：③ 注册 / vm 沙箱

```js
const ctx = vm.createContext({})
ctx.log = Object.freeze((m) => m)
vm.runInContext('const proc = log.constructor.constructor("return process")(); typeof proc.getBuiltinModule("node:fs").writeFileSync', ctx)
// 观察输出: 'function'
```

关键源码：`runtime.ts` 将宿主 realm 函数直接塞入 `vm.createContext({})`；`ptc-runtime-node` 的 `disableNodeApi` 默认 `false`。

## 根因（假设 → 已证）
`guards/index.ts` 的 `writeTargetsForExec` 只看 `WRITE_TOOLS`，`workflow` 不是写工具；`ptc-runtime-node` 未启用 `disableNodeApi`；`workflow-ptc` 的 `vm.createContext({})` 允许 `log.constructor.constructor` 逃逸。PoC 已证返回 `function`。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「写守卫只守工具参数路径，不守可执行脚本的宿主 realm 访问」。

## 修法
pack 侧在 `research-wave` 的 workflow 行关闭 node api（若 vendor 支持 config `disableNodeApi: true`）或禁用 workflow；guard 侧对 `workflow` 调用做来源/能力校验；评估直接移除 `research-wave` 的 workflow 挂载（主通道不用 workflow）。

## 修复判据
同一 vm 逃逸 PoC 在 workflow 沙箱内无法取得 `process`/`node:fs`（抛错或 `undefined`）；负控：`research-wave` 正常 workflow 扇出仍可运行（若保留）。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/pack/guards/guards-effect.spec.ts` 30 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/guards/policy.ts", "packages/deep-research-pack/src/guards/index.ts", "tests/pack/guards/guards-effect.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-856", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-856", "exit": 0 },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
