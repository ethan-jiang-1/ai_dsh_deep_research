---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-784：research:defaults prompt 段向所有角色全量注入 Lead 专属 HITL1 指令，污染 method-editor 与子代理上下文

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；P1 修理型自授权；去向：none — 角色白名单过滤修复）

## 症状

`packages/deep-research-pack/src/defaults/index.ts:75-86` 注册的 `research:defaults` `systemPrompt.context` 注入函数仅检查 `cwd`，没有任何 preset 过滤。
只要当前工作区存在 `research-defaults.json` 或含 `〔默认偏好〕` 的 `method-library.md`，`defaultsSectionFor(cwd)` 就会把仅面向 Lead 的立项指令原文注入进**每一个 preset**：
- `method-editor`
- `critic`
- `scout`
- `analyst`
- `research-worker` / `research-wave`

注入文本（`src/defaults/context.ts:84-90`）直接向模型声称：
> *"这是立项起点：HITL1 三问仍照发……未列出的维度 = 自动：由你（Lead）按题型与证据判断……偏离记 question.md §Decisions"*

这与 `method-editor` 的核心人格边界（`presets/method-editor.patch.yml`：*"你是「方法编辑」，不是研究者，也不是 Lead……发研究 HITL 卡——出现即错"*）以及子代理/Critic/Worker 的角色职责正面对冲，同时在 Goal A/B 控制 token 预算的目标下向非 Lead 角色无故多注入多余系统提示。

## 分诊与授权

- 严重级：P1 — 角色指令隔离契约被破坏，只要工作区配置过任何默认，即跨预设把 Lead 专属 HITL1 立项指令注给 `method-editor` 和全部队员/Worker
- 表面 / 边界：`host plugin`（`src/defaults/index.ts`） / ② 行为（`SystemPrompt` context 装配）
- DSH 不变量：role isolation & token hygiene（与 `src/content/index.ts` 通过 `manualTextForPreset` 按角色过滤手册同一基准；非 Lead 不得收到「你是 Lead、请发 HITL1 三问」）
- 触及面：none — 属于 `defaults` prompt section 角色白名单过滤修复
- 授权：自授权（P1 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 在真实 `Context` 挂载 `deep-research-defaults` 并传入不同 preset 的 session header 100% 稳定复现。
边界：`host plugin` — `packages/deep-research-pack/src/defaults/index.ts:75-86`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts
```

实测输出：
```text
preset=lead gets Lead HITL1 section: true
preset=method-editor gets Lead HITL1 section: true
preset=critic gets Lead HITL1 section: true
preset=scout gets Lead HITL1 section: true
preset=analyst gets Lead HITL1 section: true
preset=research-worker gets Lead HITL1 section: true
```

## 根因（假设 → 已证）

`src/content/index.ts:56-65,101`（`research:manual`）显式通过 `agentPresets.composedPreset` / `presetForSession` / `session.header.agentPreset` 解析当前组装 preset 并做裁剪隔离（`manualTextForPreset`）；而同属 Host `systemPrompt.context` 注入的 `src/defaults/index.ts:79-85` 未解析当前 preset 也未限定仅对 `'lead'`（以及不含 `subagent`）生效，而是无条件向所有预设返回 `section.text`。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts` Charter 11 调用真实 `deep-research-defaults` 注册的 `systemPrompt.context` 回调，`method-editor`、`critic`、`scout`、`analyst`、`research-worker` 全部收到 `"HITL1 三问仍照发"`。
DSH 不变量：同一宿主服务向不同 agent preset 注入上下文时必须基于 preset 作用域裁剪，避免角色串台。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修（同时抽取共用 `resolveAssemblyPreset` 供 `src/content/index.ts` 与 `src/defaults/index.ts` 复用，消除跨宿主层预设解析分裂）

## 修法

在 `packages/deep-research-pack/src/defaults/index.ts` 的 `systemPrompt.context` 回调中复用与 `src/content/index.ts` 同源的 preset 识别（`composedPreset` → `presetForSession` → `session.header.agentPreset`，并可结合 `session.header.origin !== 'subagent'`）：仅当组装对象为 `lead` 根会话时注入 `research:defaults`；其余所有 preset（`method-editor`、`scout`、`analyst`、`critic`、`research-worker`、`research-wave`）与无 preset 标识的默认策略一致返回 `''`（或者对已知非 `lead` preset 返回 `''`，注意保持仅在确实是 Lead 时注入或确认无 preset 测试兼容基线）。

## 修复判据

1. 报告例：存在 `research-defaults.json` 或默认方法时，`lead` 会话仍拿到完整 `## 本项目研究默认`；`method-editor`、`critic`、`scout`、`analyst`、`research-worker`、`research-wave` 组装请求均不包含该 Lead HITL1 段落（返回 `''`）。
2. 邻接变体：`origin === 'subagent'` 但意外未覆写 `agentPreset` 的子代理同样不拿到 Lead HITL1 段落；经 `composedPreset` 解析的非 `lead` 会话（`header.agentPreset` 缺失但 `ctx` 挂载了 `critic`）也不误注入。
3. 负控：`lead` 根会话 + 合法 `research-defaults.json` 与库默认方法的提示词快照保持与当前合同完全一致（不破坏 KV-cache 前缀稳定性，需复核 `host-tool-pipeline.spec.ts` 与 `defaults-probe.ts`）。

## 修复落地

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/host/assembly-preset.ts",
    "packages/deep-research-pack/src/content/index.ts",
    "packages/deep-research-pack/src/defaults/index.ts",
    "tests/pack/defaults/defaults-effect.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/defaults/defaults-effect.spec.ts",
    "exit": 1,
    "output": "BUG-784 defaults: preset=analyst 不得注入 Lead HITL1 research:defaults"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/defaults/defaults-effect.spec.ts tests/pack/defaults/research-defaults.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/defaults/defaults-effect.spec.ts"
  }
}
```
