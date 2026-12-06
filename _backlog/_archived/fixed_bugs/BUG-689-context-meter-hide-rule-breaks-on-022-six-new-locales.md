---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-689：DSH 0.2.2 新增 6 种内置语言下 `ContextMeter` 隐身规则失效，上下文百分比环回漏进输入栏

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `CONTEXT_METER_HIDE_RULES` 重构为语言无关结构锚点 `[data-composer-dock] > span:has(> button[aria-haspopup="dialog"])`，覆盖全部 8 种内置语言，去向：none — V5.5 C1 隐身规则加固，审查：agent（2026-12-07）

## 症状

在 DSH `0.2.2-rc.5` 中将界面语言切为新增的内置语言（`ja`/`fr`/`es`/`de`/`ru`/`pt`）并打开已绑定研究会话时，底部输入栏下方重新出现上下文占用百分比环（例如日文 `コンテキストの10%を使用中`、法文 `10% de contexte utilisé`），违背 V5.5 决策 C1（面向消费级研究用户隐藏 token / 上下文容量百分比环）。

## 分诊与授权

- 严重级：P1 — 违背 V5.5 明确合同（C1），在 DSH `0.2.2` 新增的 6 种内置语言下全部失效
- 表面 / 边界：客户端样式补丁（`packages/deep-research-pack/src/client/styles.ts`） / ② 单测 + ④ 真实 Chromium 多语言验证
- DSH 不变量：zero-brittle-locale-selectors · surface-contract-integrity
- 触及面：none — 修复已定 V5.5 C1 隐身规则在 0.2.2 新语言下的回归
- 授权：用户 2026-12-07 显式授权全自主探索发现、修复并归档本批 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 探索性测试修复批（BUG-687…692）

## 复现

复现状态：稳定 — 真实 Chromium 切 `ja` / `fr` 100% 稳定复现
边界：② 样式单测 + ④ 真实 Chromium

1. 启动 DSH `0.2.2` Web，打开已绑定研究会话；
2. 将 `locale.preference` 切为 `ja` 或 `fr`；
3. 观察底部输入栏：`button[aria-haspopup="dialog"][aria-label="コンテキストの10%を使用中"]`（`64×22px`）及 `10% de contexte utilisé` 完整可见。

## 根因（已证）

- `packages/deep-research-pack/src/client/styles.ts:56-58` 的 `CONTEXT_METER_HIDE_RULES` 仅匹配中文前缀 `aria-label^="上下文已用"` 与英文后缀 `aria-label$="of context used"`；
- DSH `0.2.2` 在 `vendor/dsh/packages/client/ui-conversation/src/client/locales.ts` 新增 6 种语言（`ja`/`es`/`fr`/`de`/`ru`/`pt`）的 `context.aria` 译文，全部绕过上述选择器；
- 查阅 `vendor/dsh/packages/client/ui-conversation/src/client/skeleton/InputBar.tsx:596-601`：`<ContextMeter>` 直接作为 `<div data-composer-dock>` 的直接子元素 `<span>` 渲染（与位于 `[data-slot="conversation.composer.dock"]` 内的 `StartCard`/`StatsPills` 结构隔离），其内部触发器为直接子 `button[aria-haspopup="dialog"]`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 将选择器重构为语言无关结构锚点 `html[data-dsh-deep-research] [data-composer-dock] > span:has(> button[aria-haspopup="dialog"])`，免疫未来上游再新增任何语言；并在单测中用 8 种语言 + `[data-slot="conversation.composer.dock"]` 同胞负例双向钉死。

## 修法

1. 将 `packages/deep-research-pack/src/client/styles.ts` 的 `CONTEXT_METER_HIDE_RULES` 改为语言无关结构选择器：`html[${MARKER}] [data-composer-dock] > span:has(> button[aria-haspopup="dialog"]){display:none !important}`（同时 `COCKPIT_HOST_OVERRIDE_SELECTORS['context-meter']` 自动派生）；
2. 在 `tests/client/` 对应样式单测（及 `client-load.entry.mjs`）验证全部 8 种语言的 `ContextMeter` DOM 结构均可命中隐藏，且不误伤 `[data-slot="conversation.composer.dock"]` 内的按钮。

## 修复判据

1. 新增多语言（含 `ja`/`fr`/`de`/`es`/`ru`/`pt`）与同胞负例测试在修复前红、修复后绿；
2. 真实 Chromium 切 `ja`/`fr` 复测 `ContextMeter` 完全不可见，且 `client-load.entry.mjs` 的 `COCKPIT_HOST_OVERRIDE_SELECTORS['context-meter']` 真 DOM 命中检查继续全绿；
3. `pnpm verify` 与 `pnpm test` 全绿。

## 修复关联

- 落地：将 `packages/deep-research-pack/src/client/styles.ts` 的 `CONTEXT_METER_HIDE_RULES` 重构为语言无关结构锚点 `html[data-dsh-deep-research] [data-composer-dock] > span:has(> button[aria-haspopup="dialog"])`，同步更新 `tests/vendor/bundle-composition.vendor.spec.mjs` 上游契约守卫，并在 `tests/cockpit/client/browser-plugin.spec.mjs` 以 8 语言正例 + 槽位同胞负例锁定；真实 Chromium `ja`/`fr`/`de` 切换与 `client-load.entry.mjs` 实测通过。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/styles.ts",
    "tests/cockpit/client/browser-plugin.spec.mjs",
    "tests/vendor/bundle-composition.vendor.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/browser-plugin.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-689：8 种内置语言 ContextMeter 必须全部命中且不得误伤 conversation.composer.dock 槽内或外部弹窗按钮"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/browser-plugin.spec.mjs && pnpm test:vendor",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/browser-plugin.spec.mjs"
  }
}
```
