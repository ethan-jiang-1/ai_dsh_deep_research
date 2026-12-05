---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-657：390px 窄视口下空白首屏「自动托管 · 偏好」仍被右裁切出屏（BUG-642 补丁选择器错位）

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 390×844 窄视口（移动端/窄窗）打开空白新会话首屏时，Hero 控件行右侧的「自动托管 · 偏好」按钮（`[data-testid="hero-opt-preferences"]`）仍然被右侧裁切出视口（实测 `rect = { left: 315, right: 454, width: 139 }` vs `viewport.width = 390`，右端 64px 越界不可见），`BUG-642` 未在真 Chromium 窄视口下生效。

## 分诊与授权
- 严重级：P1 — 窄视口（≤400px）空白首屏右侧核心配置菜单按钮被裁切出屏 64px，用户无法完整点击或看清菜单入口。
- 表面 / 边界：client（`styles.ts` × `vendor/dsh` `ui-conversation` `EmptyHero` / `ConversationContent`）/ 真浏览器（Chromium 390×844）
- DSH 不变量：plugins not loop changes（vendor seam 样式契约锚点命中失败）
- 触及面：none — 局部 CSS 选择器补丁修正
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — `node --import tsx/esm runtime/scratch/explore-cockpit.mjs`（真 Chromium `390×844` 实测）
边界：真浏览器 `390×844` 空白新会话 Hero 控件行
1. 启动任意 DSH Web 会话（带 `dsh-deep-research-pack`），进入空白新会话 Hero 首屏；
2. 将浏览器视口设为 `390×844`；
3. 检查 `[data-testid="hero-opt-preferences"]` 的 `getBoundingClientRect()`：`{ left: 315, right: 454, width: 139 }`，超出 `window.innerWidth = 390` 右侧 64px。

## 根因（假设 → 已证）
`vendor/dsh/packages/client/ui-conversation/src/client/skeleton/ConversationContent.tsx:111-134` 的真实 DOM 层级为：
```tsx
<div className={css.heroWorkspaceRow}>
  <WorkspaceChip ... />
  ...
  <div className={css.heroOptions}>{renderSlot('conversation.hero.options', {})}</div>
</div>
```
`renderSlot('conversation.hero.options', {})` 生成 `<div data-slot="conversation.hero.options">` 包在 `.heroOptions` 内部，而不是 `.heroWorkspaceRow` 的直接子元素。
因此 `packages/deep-research-pack/src/client/styles.ts:99-100` 的规则：
- `html[...] :has(> [data-slot="conversation.hero.options"])` 匹配的是 **`.heroOptions`**（不是 `.heroWorkspaceRow`！），导致 `.heroWorkspaceRow` 仍是不换行的 `display: flex`；
- `html[...] [data-slot="conversation.hero.options"]` 把 `flex: 0 1 auto; margin-left: 0` 设在子元素 `[data-slot=...]` 上，而外层 `.heroOptions` 仍保留 `ConversationRoot.module.css:572-579` 的 `flex: none; margin-left: auto`。
因 `BUG-642` 仅在 JSDOM/源码字符串门禁验证、未重跑真 Chromium 几何复测，该选择器层级错位直接漏出。

根因证据：`ConversationContent.tsx:111-134` + `ConversationRoot.module.css:559-579` + `styles.ts:95-105` + Chromium 390×844 实测 `rect.right = 454 > 390`。
DSH 不变量：不适用（包内样式补丁对上游 DOM 包装层级假设错位）。

## 牵出的失败类
- 同机制第 2 次（`BUG-642` 复发/未闭合）｜处置：类修（须在真实 DSH `ConversationContent` DOM 结构 + 真 Chromium 390×844 下验证 `rect.right <= window.innerWidth`）
同机制启示：仅用 JSDOM 字符串断言测 `styles.ts` CSS 补丁无法发现选择器错配上游真实 DOM 嵌套层。

## 修法
在 `packages/deep-research-pack/src/client/styles.ts` 的 `installHeroOptionsNarrowStyles()` 中同时对齐真实的两层父级：
- `:has(> * > [data-slot="conversation.hero.options"])`（即 `.heroWorkspaceRow`）设为 `flex-wrap: wrap; row-gap: 6px; min-width: 0; max-width: 100%`；
- `:has(> [data-slot="conversation.hero.options"])`（即 `.heroOptions`）设 `flex: 0 1 auto; min-width: 0; max-width: 100%; margin-left: 0`（而非只设在 `[data-slot=...]` 内层）。

## 修复判据
1. 390×844 窄视口下打开空白新会话，`[data-testid="hero-opt-preferences"]`（无论中文「自动托管 · 偏好」还是英文「Auto · Preferences」）`getBoundingClientRect().right <= 390`，且 `elementFromPoint` 命中按钮本身；
2. 1280×800 常规视口下保持单行右对齐（`margin-left: auto` 不应被无条件覆盖或破坏桌面单行排布，或仅在换行/窄视口下收敛）；
3. 负控：未挂载本插件或退回 `BUG-642` 旧选择器时在真浏览器 390px 下重现越界。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/styles.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-657\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "样式必须通过 > * > [data-slot] 命中 .heroWorkspaceRow 触发 wraps 换行并保留桌面右对齐"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-657\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
