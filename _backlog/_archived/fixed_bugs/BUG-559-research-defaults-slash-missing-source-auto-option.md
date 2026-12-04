---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-559：`/research-defaults` 命令弹窗与参数翻译器缺失 `source:auto`，无法单独撤销来源权威度设置

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — /research-defaults 命令窗与引用解析补齐 source:auto（unset source），去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在 Composer 输入 `/research-defaults` 打开交互选择列表时：
- 「深度（effort）」分组提供了 `depth:auto`（撤回为自动）；
- 「输出形态（output）」分组提供了 `output:auto`（撤回为自动）；
- **「来源（source）」分组只有 `source:primary`、`source:secondary`、`source:any`，没有对应的 `source:auto`（「来源不限/自动」或撤销权威度）选项**；同时 `defaultsCommandLineForOption('source:auto', revision)` 也返回 `null`。用户通过斜杠命令设置来源权威度后，无法通过同命令将其单独退回自动（除非 `reset:clear` 清空全部研究默认）。

## 分诊与授权
- 严重级：P2（三轴斜杠命令选项对称性缺口；已有 `DefaultsPanel` 面板中存在 `auto`，斜杠命令面遗漏）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-commands.ts`、`packages/deep-research-pack/src/lib/events/research-references.ts`
- DSH 不变量：同一控制面的轴应提供对等的设置与回退「自动」能力
- 触及面：同上 2 文件 + locale 字典键
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — `r2-rtl-probe.mjs` P3 与真实 Chromium Playwright（`r2-e2e.mjs` `slashDefaultsPopup`）。

实测输出：
```json
{
  "sourceAutoOption": null,
  "commandLineForSourceAuto": null,
  "hasUnsetSourceAuthorityCmd": false,
  "hasSourceAuto": false
}
```

## 根因（假设 → 已证）
已证：`research-commands.ts` `buildDefaultsOptions` 的来源组只列出 `source:primary`、`source:secondary`、`source:any` 三项；`research-references.ts` `defaultsCommandLineForOption` 的 `switch` 分支缺少 `source:auto` 映射（host `defaults/command.ts` 本身支持 `/research-defaults unset source`）。

## 牵出的失败类
斜杠命令参数构造表未与 `DefaultsPanel` 提供的轴复位选项逐一对齐。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：评估在 `/research-defaults` 补齐 `source:auto`（或 `unset source`）并在 `defaultsCommandLineForOption` 中映射到对应 `/research-defaults unset` 命令。

## 修复判据
1. `defaultsCommandLineForOption('source:auto', 1)` 与弹窗来源分组选项存在非空命令映射；
2. 单测与 E2E 验证可在不影响深度/输出默认的前提下把 `source` 退回自动。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-references.ts",
    "packages/deep-research-pack/src/client/research-commands.ts",
    "tests/cockpit/lib/events/research-references.spec.mjs",
    "tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/events/research-references.spec.mjs tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-559：/research-defaults 候选项缺少 source:auto 且 /research-defaults source:auto 无法翻译为 unset source"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/events/research-references.spec.mjs tests/cockpit/client/research-commands-shortcuts.spec.mjs",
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
