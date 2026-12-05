---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-642：窄视口（390×844）下空白首屏 `HeroResearchOptions` 被挤出右边界裁切不可达

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `390×844` 窄视口（即使左侧栏已自动收起为 55px rail）进入空白研究首屏时，Hero 控件行内的「自动托管 · 偏好」（`data-testid="hero-opt-preferences"`）被挤压出 `390px` 视口右侧并被宿主 `.centerCol { overflow: hidden }` 裁切，完全不可见也无法点击（`document.elementFromPoint` 返回 `null`）；英文界面下预设选择器 `Deep Research Lead` 同样被半截裁出视口（`left: 371, right: 425`）。

## 分诊与授权
- 严重级：P1 — 窄屏/分屏/移动端视口下，空白首屏唯一研究偏好入口（方法库/透镜/工作台）彻底不可见且不可交互
- 表面 / 边界：`packages/deep-research-pack/src/client/HeroResearchOptions.tsx`（28–63 行）、`HeroResearchOptions.module.css`（1–27 行）、`styles.ts`（72–82 行） / 真实 Chromium 客户端窄视口边界
- DSH 不变量：窄视口可操作性（受 `vendor/dsh` 只读约束时，包内样式补丁与响应式紧凑策略须保证自身槽位不溢出父容器）
- 触及面：none — 客户端样式与响应式适配缺失
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium + DSH Web 将视口设为 `390×844`，在空白新会话检查 `hero-opt-preferences` 的 `getBoundingClientRect()` 与 `document.elementFromPoint`。
边界：`client` / `HeroResearchOptions` 真浏览器窄视口边界 —
命令：`node --import tsx/esm runtime/smoke-workspace/exp-s1/explore6.mjs`（以及 `explore4.mjs` 英文场景）

实测输出：
```json
{
  "viewportWidth": 390,
  "heroOptsRect": { "left": 419.296875, "right": 558.609375, "width": 139.3125 },
  "hitAtHeroOptsCenter": null
}
```
英文 `en` 视口 `390×844` 下：`Deep Research Lead` 位于 `{left: 371, right: 425}`，`hero-opt-preferences` 位于 `{left: 427, right: 588}`。

## 根因（假设 → 已证）
已证：
1. 上游 `vendor/dsh/packages/client/ui-conversation/src/client/skeleton/ConversationRoot.module.css:559-579` 将 `.heroWorkspaceRow` 设为不换行的 `display: flex; min-width: 0`，且 `.heroOptions` 为 `flex: none; margin-left: auto`；
2. 390px 视口扣除 55px 侧栏 rail 后中间列仅约 335px，`WorkspaceChip` + `AgentPresetChip` + 完整文案的 `HeroResearchOptions` 按钮宽度之和超过 335px；而 `HeroResearchOptions` 未做窄容器紧凑收口，且 `styles.ts` 仅对 `EmptyHero` 标题做了换行适配、未对 `.heroWorkspaceRow` 或 `conversation.hero.options` 所在行做有界换行/压缩。

## 牵出的失败类
- 同机制第 1 次｜处置：检查 `StartCard` 与 `DefaultsButton` 在 390px 窄屏下的换行与可点击性。

## 修法

新增 `installHeroOptionsNarrowStyles()`（契约锚点 `[data-slot="conversation.hero.options"]`）：允许 hero 控件行 `flex-wrap`、options 槽可收缩；偏好按钮文案走 `.chipLabel` 省略号，`.chip` 补 `max-width:100%`、图标 `flex:none`；经 `installCockpitStylePatches` 统一挂载。


## 修复判据

- 390×844（zh/en）下 `hero-opt-preferences` 的 `rect.right <= 390` 且 `elementFromPoint` 命中自身；长文案走省略号而不是顶出右边界。
- 负控：宽视口下按钮不被无端压缩（`flex-wrap` 不改变单行形态）。
- 守卫 = 源码契约（BUG-642 例）；真机几何复测欠（批 Note §4）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/styles.ts",
    "packages/deep-research-pack/src/client/HeroResearchOptions.module.css",
    "packages/deep-research-pack/src/client/HeroResearchOptions.tsx",
    "packages/deep-research-pack/src/client/index.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-642\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "缺少 hero 窄视口收口补丁"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-642\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
