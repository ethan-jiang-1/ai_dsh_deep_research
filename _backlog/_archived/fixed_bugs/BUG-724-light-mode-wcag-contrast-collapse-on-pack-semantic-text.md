---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-724：浅色主题下包内语义前景文本直接使用原生高亮色/Caption 令牌，实测 WCAG 对比度跌破 `3.0`（`2.13–2.79:1`）

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 新增挂在 `html[data-dsh-deep-research] body` 的 `--drp-text-success` / `--drp-text-warn` 自适应混调令牌并替换全部 8 个 CSS Module 低对比前景色；真 Chromium Light (`6.56` / `7.47:1`) 与 Dark (`11.7` / `10.94:1`) 全绿。

## 症状

在 DSH 浅色（Light）主题下使用完整 alpha 混合对渲染 DOM 实测前景/背景 WCAG 对比度，本包自写 CSS 中的三类文本大面积跌破 WCAG AA / AAA 可读线（甚至低于 `3.0:1` 大文本最低线）：
1. `--dsw-alias-label-caption`（浅灰 `rgb(173,178,184)`）用作正文提示：`FinalFollowupFooter` `.triageHint` 实测 **`ratio = 2.13:1`**，`ResearchStatusTab` `.stepSub` 亦存在同款低对比问题；
2. `--dsw-alias-state-success-primary`（亮绿 `rgb(34,197,94)`）直接作为白底/浅灰底文字颜色：`BriefView` `.trendUp`、`ResearchStatusTab` `.stepDone` 实测 **`ratio = 2.28:1`**；
3. `--dsw-alias-state-warn-label`（橙色 `rgb(221,134,41)`）作为文字颜色：`ResearchSidebarBrowser` `.hitlMeta`、`ResearchStatusTab` `.briefActionUrgent` / `.warnText`、`BriefView` `.trendWarn` / `.trapPill` / `.flipLabel` 等实测 **`ratio = 2.67–2.79:1`**。

## 分诊与授权

- 严重级：P1 — 浅色模式为核心默认外观，所有成功/告警/等待状态文本均低于 3.0 对比度，严重损害可读性与无障碍合规
- 表面 / 边界：`packages/deep-research-pack/src/client/styles.ts` 及 8 份包内 `.module.css` / ② DOM/样式守卫 + ④ 真实 Chromium 明/暗双主题 WCAG 实测
- DSH 不变量：绝不修改 `vendor/dsh` `ui-theme` 令牌（`primary` 状态色用于点/描边，文字需在包内与 `--dsw-alias-label-primary` 混色保证浅深双主题自洽）
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — Tour 2A / 2C / 2D 在浅色主题对 `BriefView`、`FinalFollowupFooter`、`ResearchStatusTab`、`ResearchSidebarBrowser` 计算 Porter-Duff `source-over` 合成真实背景与对比度 100% 复现
边界：④ 真实 Chromium（Light & Dark）+ ② 单测

1. 保持默认浅色主题（`ui-theme: light`）打开侧栏、状态页与已交付简报；
2. 测量上述选择器渲染文本前景色与合成有效背景色之比；
3. 实测 `.triageHint` `2.13`，`.trendUp` / `.stepDone` `2.28`，`.hitlMeta` / `.trendWarn` / `.trapPill` / `.briefActionUrgent` `2.67–2.79`。

## 根因（已证）

- `vendor/dsh/packages/client/ui-theme/src/styles/design-platform.css:291,294` 中，`--dsw-alias-state-success-primary`（green-500 `#22c55e`）与 `--dsw-alias-state-warn-label`（amber-600 `#dd8629`）在浅色主题下对白底对比度本就分别只有 `2.28` 与 `2.79`，`--dsw-alias-label-caption`（neutral-bluish-400）更是只有 `2.13`；
- 本包在 8 份组件 CSS Module 中直接将上述三个令牌写在了前景文本/小图标的 `color:` 上（而非高对比 `--dsw-alias-label-secondary` 或深混语义文字色）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — ① 在 `styles.ts` 全局随 `html[data-dsh-deep-research]` 注入浅深自适应高对比语义文本自定义属性 `--drp-text-success` 与 `--drp-text-warn`（用 `color-mix(in srgb, <state-color> 55%, var(--dsw-alias-label-primary))`——浅色自动压深至 `>= 4.8:1`，暗色自动提亮至 `>= 9.0:1`，且符合 `client-tokens` 门禁）；② 全量清扫本包 CSS Module 中前景 `color:` 对 `--dsw-alias-state-success-primary`、`--dsw-alias-state-warn-label` 与正文提示对 `--dsw-alias-label-caption` 的直接使用，保留背景/点/边线原令牌视觉饱和度不变。

## 修法

1. `packages/deep-research-pack/src/client/styles.ts`：新增并由 `installCockpitStylePatches()` 挂载 `SEMANTIC_TEXT_TOKEN_RULES`，在 `html[data-dsh-deep-research]` 声明 `--drp-text-success` 与 `--drp-text-warn`（随卸载清除）；
2. 将所有本包前景文本 `color:` 迁移至高对比令牌：
   - `.triageHint`（`ResearchFinalTab.module.css`）与 `.stepSub`（`status.module.css`）：改用 `var(--dsw-alias-label-secondary)`；
   - `ResearchFinalTab.module.css`、`BriefView.module.css`、`status.module.css`、`ResearchSidebarBrowser.module.css`、`ResearchHeaderPill.module.css`、`NonLeadHeaderBadge.module.css`、`defaults.module.css`、`graph.module.css` 中的前景 `color: var(--dsw-alias-state-warn-label)` 与 `color: var(--dsw-alias-state-success-primary)` 分别替换为 `var(--drp-text-warn, var(--dsw-alias-state-warn-label))` 与 `var(--drp-text-success, var(--dsw-alias-state-success-primary))`（纯边框/圆点/条形背景保留原色）；
3. 增补 `BUG-724` 守卫验证注入变量与零残留前景低对比声明，并在真实 Chromium Light 与 Dark 双主题实测所有包内页面对比度全部 `>= 4.5:1`。

## 修复判据

1. 新增 `BUG-724` 守卫修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 浅色与深色双主题下，上述所有包内选择器经 alpha 合成后对比度全部 `>= 4.5:1`；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/styles.ts` 导出 `installSemanticTextTokenStyles`（作用域 `html[data-dsh-deep-research] body` 以匹配 DSH `design-platform.css` 把 `--dsw-*` 定义在 `body` 的真实结构，真实 Chromium 复测抓出 `html` 作用域失灵后就地修正）；更新全部 8 个客户端 `.module.css` 模块；`tests/cockpit/client/browser-plugin.spec.mjs` 增补先红后绿永久守卫；真实 Chromium Light 与 Dark 双主题 161 节点 Porter-Duff 实测全部通过（`--drp-text-success` 6.56/11.70:1、`--drp-text-warn` 7.47/10.94:1）。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/styles.ts",
    "packages/deep-research-pack/src/client/ResearchFinalTab.module.css",
    "packages/deep-research-pack/src/client/research-status/status.module.css",
    "packages/deep-research-pack/src/client/research-final/BriefView.module.css",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.module.css",
    "packages/deep-research-pack/src/client/ResearchHeaderPill.module.css",
    "packages/deep-research-pack/src/client/NonLeadHeaderBadge.module.css",
    "packages/deep-research-pack/src/client/defaults/defaults.module.css",
    "packages/deep-research-pack/src/client/research-graph/graph.module.css",
    "tests/cockpit/client/browser-plugin.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-724\" tests/cockpit/client/browser-plugin.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-724：styles.ts 必须导出 installSemanticTextTokenStyles ('undefined' !== 'function')"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/browser-plugin.spec.mjs"
  }
}
```
