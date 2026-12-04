---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-561：`/method` 在英文界面把本地化显示名而非 canonical 名称写入草稿指令

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — /method 斜杠命令 onSelect 从 option.id 提取 canonical 方法名写入草稿，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在英文 locale 下于 Composer 输入 `/method` 并选中内置打法（例如「Fact check」）时，插件填入输入框的指令是 `[Research Method] Please run this research using the "Fact check" method: `，向模型传递了本地化显示名 `"Fact check"` 而非 pack 约定的 canonical 标识符 `"事实核查"`（违背 `builtin-display.ts` 与 `ResearchConfigTab.tsx` 严格的“显示名只进 JSX、指令载荷只用 canonical 键”契约）。

## 分诊与授权
- 严重级：P2（英文界面的 `/method` 快捷命令与「研究配置」面板发出不同名称契约）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-commands.ts`、`builtin-display.ts`
- DSH 不变量：内置方法显示投影与模型指令载荷解耦（`BUG-069` canonical 键不变量）
- 触及面：`packages/deep-research-pack/src/client/research-commands.ts`（`/method` `onSelect`）
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — 真实 Chromium Playwright 英文 locale 启动会话执行 `/method` 并选中第一条内置方法 `Fact check`（`r2-e2e-2.mjs`）。

实测输出：
```json
{
  "optCount": 6,
  "insertedDraft": "[Research Method] Please run this research using the \"Fact check\" method: "
}
```

## 根因（假设 → 已证）
已证：`research-commands.ts` 第 227–239 行在构建选项时把 `id` 设成 `` `builtin:${pref.name}` ``，把 `label` 设成 `displayNameOf(pref.name, t)`，但在 `onSelect`（第 237 行）直接把 `option.label` 传给了 `buildMethodDraftInstruction(option.label, t)`，而非从 `option.id` 提取 canonical `pref.name`。

## 牵出的失败类
同一斜杠命令把展示用 `option.label` 误当成命令语义 key 写入面向 Lead 的提示草稿。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：在 `/method` 的 `onSelect` 中由 `option.id` 剥离 `custom:` / `builtin:` 前缀还原 canonical 名称传给 `buildMethodDraftInstruction`（或确认英文模式下 Lead 手册对照契约）。

## 修复判据
1. 英文 locale 选择 `/method` 内置条目后填入草稿的 method 名与 `BUILTIN_PREFERENCES[i].name` 一致（或经确认与 `question.md` / `protocol.json` 对齐），并补入 `research-commands-shortcuts.spec.mjs`。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-commands.ts",
    "tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-561：英文 locale 下 /method 选中将本地化 displayName 插入草稿"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-commands-shortcuts.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
