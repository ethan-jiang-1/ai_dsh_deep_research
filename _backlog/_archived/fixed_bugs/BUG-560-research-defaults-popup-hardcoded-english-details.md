---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-560：`/research-defaults` 中文界面弹窗候选项的 `detail` 说明硬编码 14 处英文

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — /research-defaults 候选项 detail 全量接入 zh/en cockpit 字典，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在中文界面下于 Composer 触发 `/research-defaults` 选择弹窗时，所有条目标题来自中文 locale，但右侧/副标题 `detail` 字段全部显示硬编码英文（如 `effort: quick`、`unset effort`、`full_report`、`one_page_memo`、`primary`、`clear all defaults` 等共 14 项）。

## 分诊与授权
- 严重级：P2（高可见度主输入框斜杠命令菜单的中英文混杂）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-commands.ts`（`buildDefaultsOptions`）
- DSH 不变量：用户可见 UI 文本不得绕过 `t()` 硬编码单一语言（`changing-ui-copy`）
- 触及面：`research-commands.ts`、`locales/zh-cockpit.ts`、`locales/en-cockpit.ts`
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — `r2-rtl-probe.mjs` P3（`englishDetailsInZhCount: 14`）与真实 Chromium Playwright 中文界面 `r2-e2e.mjs`（`slashDefaultsPopup`）。

实测输出（真实 Chromium 弹窗读取）：
```json
[
  "快答档effort: quick",
  "标准档effort: standard",
  "深度档effort: deep",
  "自动（由 Lead 判断）unset effort",
  "完整报告full_report",
  "自动（由 Lead 判断）unset output",
  "一手优先primary",
  "权威二手secondary",
  "不限any",
  "清除本项目默认清除本项目全部研究默认"
]
```

## 根因（假设 → 已证）
已证：`research-commands.ts` 第 63–91 行 `buildDefaultsOptions(t)` 中仅最后一个选项 `reset:clear` 调用 `t('cmdDefaultsClearDetail')`，其余 14 个选项的 `detail` 直接写成英文字符串字面量。

## 牵出的失败类
命令菜单选项表只对菜单标题做 i18n，遗漏 `detail` 说明列的多语言字典化。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：将 14 条 `detail` 迁入 `zh-cockpit.ts` / `en-cockpit.ts` 或由已本地化的轴标签/值组合生成。

## 修复判据
1. 中文与英文 locale 下 `/research-defaults` 选项 `detail` 均符合当前语言、中文界面零未翻译英文说明词组。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "packages/deep-research-pack/src/client/research-commands.ts",
    "tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-560：中文界面 /research-defaults 弹窗候选项 detail 出现英文硬编码说明"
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
