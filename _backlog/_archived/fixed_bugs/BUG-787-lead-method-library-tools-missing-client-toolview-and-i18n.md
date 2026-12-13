---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-787：Lead 专属 lead_method_library_* 缺失客户端 toolview 映射且 presentCall 硬编码中文漏进英文 UI

> 严重级别：P1｜发现：2026-12-13｜状态：已修

## 症状

Goal A（提交 `f4fa188c`）在 Host 侧向 Lead 新增了三把专用工具：`lead_method_library_save`、`lead_method_library_set_default`、`lead_method_library_remove`。
但在双端渲染与国际化契约上漏掉了客户端映射：
1. `packages/deep-research-pack/src/client/apply.ts:529-534` 与 `src/client/contract/keys.ts:85-92` 仅向 `RESEARCH_TOOLVIEW_SLOT`（`tool.call.toolview`）注册了 Method Editor 的三把工具 `method_library_upsert` / `method_library_remove` / `method_library_set_default`，完全未注册 `lead_method_library_save` / `lead_method_library_set_default` / `lead_method_library_remove`（`tests/cockpit/client/browser-plugin.spec.ts:477-483` 也直接钉死了这组不含 `lead_method_library_*` 的清单）；
2. 结果客户端走 DSH 默认 generic tool call card 兜底渲染：`MethodLibraryToolCard.tsx` 本就只消费 `args.entry` Markdown（而 `lead_method_library_save` 传入的是结构化 `{ name, source, verify, report, limit }`，即使直接挂上也会因缺 `args.entry` 退化成泛称）；
3. 与此同时，`src/method-library-tool.ts:329-335` 里的 `presentUpsertCall` / `presentSetDefaultCall` / `presentRemoveCall` 直接返回硬编码中文 `title`（`'写入方法库'` / `'设定方法默认'` / `'清除方法默认'` / `'删除方法库条目'`），在英文 UI 下泄露未翻译中文且暴露原始工具参数。

## 分诊与授权

- 严重级：P1 — 主对话里 Lead 每次写/改/设默认方法库都会在对话流呈现原始英文参数 + 硬编码中文 generic 卡（既破坏结构化人话卡片，又破坏中英双语一致）
- 表面 / 边界：`client` + `host plugin`（`src/client/` + `src/method-library-tool.ts`） / ③ 注册 & ② 行为（`tool.call.toolview` 槽位注册与 `presentCall` 元数据）
- DSH 不变量：bilingual UI parity & cockpit toolview contract（所有 pack 自有工具必须在 `tool.call.toolview` 注册结构化 i18n 卡片，禁止靠 host `presentCall` 硬编码中文充当客户端文案）
- 触及面：none — 补齐 3 个工具的 `toolview` 键、参数适配与 `en`/`zh` 文案
- 授权：自授权（P1 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 挂载 `method-library-tool` (`mode: 'lead'`) 读取 `presentCall` 输出，对照 `src/client/apply.ts` 与 `tests/cockpit/client/browser-plugin.spec.ts` `toolviewKeys` 100% 稳定复现。
边界：`client` + `host plugin` — `src/client/apply.ts:529-534`、`src/client/method-library/MethodLibraryToolCard.tsx`、`src/method-library-tool.ts:329-335`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts | sed -n '/=== CHARTER 5/,/zwsp call/p'
```

实测输出：
```text
presentCall(lead_method_library_save): {"card":"generic","title":"写入方法库","kind":"other"}
presentCall(lead_method_library_set_default): {"card":"generic","title":"设定方法默认","kind":"other"}
presentCall(lead_method_library_set_default): {"card":"generic","title":"清除方法默认","kind":"other"}
presentCall(lead_method_library_remove): {"card":"generic","title":"删除方法库条目","kind":"other"}
registered toolview method-library keys in apply.ts: [3 x method_library_* only; 0 lead_method_library_*]
```

## 根因（假设 → 已证）

Goal A 在 Host 侧拆分出三把面向 Lead 的新工具名 `lead_method_library_{save,set_default,remove}` 及其平铺参数 `{ name, source, verify, report, limit }`，但客户端仅更新了静态契约测试基线，未将这 3 个 wire 名称接入 `src/client/contract/keys.ts`、`src/client/apply.ts` 的 `RESEARCH_TOOLVIEW_SLOT` 注册以及 `MethodLibraryToolCard.tsx`（后者仅按 `args.entry` regex 提取标题名、`toolName === METHOD_LIBRARY_REMOVE` 判删除、`toolName === METHOD_LIBRARY_DEFAULT` 判设默认）；同时 `method-library-tool.ts` 把硬编码中文 `presentCall` 直接共用到 Lead 模式上。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts` Charter 5 验证全部 3 个 Lead 工具 `presentCall` 返回中文标题；`packages/deep-research-pack/src/client/` 全树零出现 `lead_method_library_`。
DSH 不变量：UI 文本必须走双语字典（client `t()` 映射），且新增 host 工具应同步闭环对应 `tool.call.toolview`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 建立 host tool 名清单与客户端 `tool.call.toolview` 注册覆盖一致性守卫（含参数形状适配测试与流式不完整 JSON 前缀测试）。

## 修法

1. 在 `src/client/contract/keys.ts` 补充 `LEAD_METHOD_LIBRARY_SAVE = 'lead_method_library_save'`、`LEAD_METHOD_LIBRARY_DEFAULT = 'lead_method_library_set_default'`、`LEAD_METHOD_LIBRARY_REMOVE = 'lead_method_library_remove'`，并在 `src/client/apply.ts` 一并注册到 `RESEARCH_TOOLVIEW_SLOT`；
2. 扩展 `MethodLibraryToolCard.tsx` 支持两类工具名与入参：当工具为 `lead_method_library_save` 时从完整或流式 `args.name`（而非仅 `args.entry`）读取条目名，当携带 `defaultAction === 'set'` 且成功时亦可体现设默认反馈；`lead_method_library_remove` 与 `lead_method_library_set_default` 复用移除/默认分支；
3. 更新 `tests/cockpit/client/browser-plugin.spec.ts` `toolviewKeys` 断言，并补充 `MethodLibraryToolCard` 对 `lead_method_library_*` 的 `zh` / `en` 及流式截断测试。

## 修复判据

1. 报告例：`en` 与 `zh` 界面下渲染 `lead_method_library_save`、`lead_method_library_set_default`、`lead_method_library_remove` 调用均走 `MethodLibraryToolCard`，显示对应语言人话标题（如 `Saved method “SaaS 报价对比”` / `已保存方法「SaaS 报价对比」`），不再落回 generic 中文标题与裸 JSON。
2. 邻接变体：流式生成过程中半截 JSON `{"name":"Foo","sou`（`argsRaw` 未闭合）仍通过 `stringFieldOfArgsRaw` 提取目标名，三态（`running` / `ok` / `error` / `stopped`）均正常。
3. 负控：`method_library_{upsert,set_default,remove}` 既有行为与呈现保持 100% 不变。

## 修复落地

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/keys.ts",
    "packages/deep-research-pack/src/client/apply.ts",
    "packages/deep-research-pack/src/client/locales/zh.ts",
    "packages/deep-research-pack/src/client/locales/en.ts",
    "packages/deep-research-pack/src/client/method-library/MethodLibraryToolCard.tsx",
    "packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx",
    "packages/deep-research-pack/src/method-library-tool.ts",
    "tests/cockpit/client/browser-plugin.spec.ts",
    "tests/cockpit/client/method-library/method-library-tool-card.spec.ts",
    "tests/pack/contract/method-library-tool-defaults.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/browser-plugin.spec.ts tests/cockpit/client/method-library/method-library-tool-card.spec.ts tests/pack/contract/method-library-tool-defaults.spec.ts",
    "exit": 1,
    "output": "BUG-787 toolviewKeys missing lead_method_library_*, MethodLibraryToolCard fallback & Chinese presentCall"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/browser-plugin.spec.ts tests/cockpit/client/method-library/method-library-tool-card.spec.ts tests/pack/contract/method-library-tool-defaults.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/method-library-tool-card.spec.ts"
  }
}
```
