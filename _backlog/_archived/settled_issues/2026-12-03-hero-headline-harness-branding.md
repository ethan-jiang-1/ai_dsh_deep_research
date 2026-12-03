---
status: 已结
opened: 2026-12-03
---

# 推敲：空会话首屏 Hero 标题「探索未至之境 · 预览版」替换为 Deep Research Harness 品牌标题

> 立卡：2026-12-03 ｜ 状态：已结（2026-12-03）— 按用户拍板方案 A 落地：零改 `vendor/dsh/`，在 `BrandMark.tsx` 新增 `OrcaHeroBrand`（zh `Orca 深度研究` ＋ `多智能体` / en `Orca Deep Research` ＋ `Agent Teams`）并在 `styles.ts` 通过 `[data-slot="conversation.hero.brand.mark"]` 契约锚点隐藏原生 `.titleGroup`。审查：agent — 独立子代理对照工作树 diff 与实测日志复核；可关闭：是 ｜ 类型：Feature ｜ 结论倾向：现在做
> 归档：2026-12-03 ｜ 去向：implemented — [Hero 品牌标题 Note](../../../notes/implemented/feature/2026-12-03-hero-headline-harness-branding.md)（业务验收 owner：用户）

**问题与期望结果：** 启动本插件后，空白新会话中央 Hero 区虽然已通过 `conversation.hero.brand.mark` 把鱼形图标替换为虎鲸 `OrcaMark`，但紧邻的标题与徽标仍固定显示 DSH 原生文案 `探索未至之境 预览版`（en：`Into the Unknown` `Preview`）。期望在不修改 `vendor/dsh/` 只读子模块的前提下，将其调整为与本深度研究 Harness（Orca Deep Research / Agent Teams 研究工作台）一致的双语标题，或明确是否接受对应的下游实现边界与上游扩展提案。

**已定部分：** 用户于 2026-12-03 拍板选择 **方案 A**（严守 `vendor/dsh/` 零修改红线，通过 `conversation.hero.brand.mark` + `styles.ts` 契约锚点隐藏同级 `.titleGroup`）。

**当前情况（已查证的源码事实）：**

1. **原生物料来源**：`vendor/dsh/packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx`（L132–L164）的 `HeroShell` 组件内：
   - 仅声明并渲染了品牌图标槽 `conversation.hero.brand.mark`（L148：`kind: 'single', scope: 'root'`，已由本包 `BrandMark.tsx` 的 `OrcaMark` 占用）；
   - 右侧标题组直接硬编码渲染 `<span className={css.titleGroup}><span>{t('hero.headline')}</span><span className={css.previewBadge}>{t('hero.preview')}</span></span>`（L152–L156）；
   - 字典住 `vendor/dsh/packages/client/ui-conversation/src/client/locales.ts`（`NS = 'conversation'`）：zh `hero.headline = '探索未至之境'` / `hero.preview = '预览版'`（L77–L78），en `'Into the Unknown'` / `'Preview'`（L458–L459）；
   - `ui-conversation` 的 `Config`（`apply.ts` L65–L73）仅含 `maxConcurrentFileUploads`，**无**标题配置项，也**未**像 `ui-sidebar`（`SidebarRoot.tsx` L279–L284，同时声明 `sidebar.brand.mark` + `sidebar.brand.name`）那样暴露 `conversation.hero.brand.name` / `conversation.hero.headline` / `conversation.hero.preview` 槽位。
2. **原生扩展通道逐一核验结果（均不可直接覆写）**：
   - **覆写 `conversation` 词典**：不可行。`vendor/dsh/packages/client/locale/src/client/index.ts`（L415–L419）的 `LocaleRuntime.register` 强制单占位，`conversation` 命名空间已由 `ui-conversation` 注册 `zh`/`en`，再次注册直接抛错 `locale namespace "conversation" already has locale "zh"`。
   - **新增语言包 `ctx.locale.addLanguage`**：不可行。只能新增独立语言 ID（破坏用户设置中 `zh`/`en` 双语切换）。
   - **替换 `conversation.content` Factory 或 `main.conversation`**：不可行。`SlotCore.registerFactory`（`vendor/dsh/packages/client/ui-slots/src/index.ts` L1033–L1035）禁止重复定义同名 Factory；shadow `main.conversation` 无法重新声明已被 `ui-conversation` 占用的 `conversation.header`（会抛 `already declared`），且禁用 `ui-conversation` 会破坏 `ui-chat` 与整个会话壳。
   - **仅靠 `conversation.hero.brand.mark` 槽加字**：单独使用会导致 `OrcaMark + 自定义标题` 与原生 `.titleGroup`（`探索未至之境 预览版`）并列重复出现。
   - **环境变量 `DSH_CLIENT_TITLE` / `DSH_CLIENT_BUILD_PROFILE`**：已核查仅用于顶栏/标题栏与侧栏官方品牌，不影响 `EmptyHero`。
3. **不改 `vendor/dsh/` 唯一可行的下游技术路径（有界组合变通）**：
   - `vendor/dsh/packages/client/ui-renderer/src/client/scoped-slots.tsx`（L1089–L1098）保证每个 slot 渲染点外层都有契约锚点 `<span data-slot="conversation.hero.brand.mark" style="display: contents">`。
   - `EmptyHero.tsx`（L137–L157）中 `.headline` 下恰有两个直接子节点：`span.fishHitbox`（包住 `[data-slot="conversation.hero.brand.mark"]`）和紧邻的 `span.titleGroup`（`探索未至之境` + `预览版`）。注：CSS Modules 类名带构建哈希 `[hash]_[local]`（`tsdown.client.ts` L595），不能按类名匹配，但 `[data-slot="conversation.hero.brand.mark"]` 是平台契约锚点。
   - 历史背景记录：2026-11-26 调研曾以「`EmptyHero` 结构变更风险」否决纯粹的 CSS 选择器文字覆写，2026-11-28 账本 U10 也记录了同组件的 `composer.placeholder` 缺口；同时本仓 `src/client/styles.ts` 允许带 `html[data-dsh-deep-research]` 引用计数标记与明确移除条件的有界样式补丁（如 `installQuestionCardNarrowFix`）。

**未决问题：** 无（方案 A 与品牌一体化双语文案已定稿）。

**下一步：** 按 `改驾驶舱` 工作流落地实现与验证：先红后绿补双语/装配单测 → `BrandMark.tsx` / `BrandMark.module.css` / `styles.ts` / `locales` / `index.ts` → `pnpm build` + `client-load.entry.mjs` 真浏览器验证 → `reviewing-a-delivery` 自审 → 写 `implemented` Note 并同变更归档本卡。

## 已知与未决

- **已知**：
  - `vendor/dsh/` 只读铁律（`dsh-v0.2.1-rc.5` @ `b830ec950f`）下，DSH 未提供替换 `HeroShell` 文案的原生 slot、locale override 或 config 接口。
  - 已定 **方案 A** + 文案 **①**（zh：`Orca 深度研究` ＋ `多智能体`；en：`Orca Deep Research` ＋ `Agent Teams`）。
  - 既有相关记录：[cockpit-ux-ui 可行性调研](../research/cockpit-ux-ui/2026-11-26-dsh-native-feasibility-and-design.md)（§3 #2 与 §5）、[DSH 上游反馈账本](../research/cockpit-ux-v2/2026-11-28-dsh-upstream-feedback.md)（U10）。
- **未决**：无（实施与实证待完成）。

## 方案与取舍

| 方案 | 做法 | 优点 | 代价 / 风险 |
|---|---|---|---|
| **A · 槽位渲染 + 契约锚点隐藏原 `.titleGroup`（推荐若需立即生效）** | ① 在 `styles.ts` 新增 `installHeroHeadlineOverrideStyles()`（挂 `html[data-dsh-deep-research]` + `scoped.effect` refcount），利用稳定锚点 `span:has(> [data-slot="conversation.hero.brand.mark"]) + span` 隐藏原生 `.titleGroup`；② 扩展 `conversation.hero.brand.mark` 占用组件（`BrandMark.tsx` 新增 `OrcaHeroBrand`），通过标准 `PropsLocale<'deepResearchPack'>` 渲染 `OrcaMark` + `--dsw-alias-*` 样式化的双语主标题与可选徽标；③ 对齐 `HeroShell.module.css` 字体字号（26px/32px wt500）与窄屏换行，并在 `client-load.entry.mjs` 实测断言旧文案不可见、新标题中英可见。 | 零修改 `vendor/dsh/`；不依赖哈希 CSS 类名；支持 `zh` ↔ `en` 实时响应、无障碍可读 DOM 与 HMR 干净卸载；`client-load` 真浏览器可立刻捕获上游 DOM 变更。 | 依赖 `EmptyHero` 内部「`fishHitbox` + `titleGroup` 相邻两子元素」结构（属 `:has(...)` 结构补丁，与本仓既有消除 `:has(...)` 的洁癖存在张力）；若未来上游重构 `EmptyHero` DOM 而未加新槽，可能出现双标题或隐藏失灵（可由 `client-load` 在 `bumping-vendor-pin` 时拦截）。需在 `styles.ts` 与 Note 写明移除条件（上游提供 `conversation.hero.brand.name` / `headline` 时拆除）。 |
| **B · 仅在 `StartCard` / `HeroResearchOptions` 强化研究语境，保留原生 Hero 标题 + 等上游开槽** | 不写任何 `:has(...)` 隐藏规则；保留 `探索未至之境 预览版`，仅推动上游 `ui-conversation` 增加 `conversation.hero.brand.name`（对齐 `ui-sidebar`）与 `conversation.hero.preview` 槽位后升级 pin 接入。 | 零 DOM/CSS 结构补丁，100% 符合 `2026-11-26` 架构纯净基线。 | 当前版本用户仍会在空白首屏看到通用的 `探索未至之境 预览版`，无法满足本轮视觉定制诉求。 |
| **C · 纯 CSS `display:none` + `::after` 伪元素替换文字** | 仅靠 CSS 隐藏原字并用 `content: "..."` 伪元素画字。 | 不改 `BrandMark.tsx`。 | **不推荐**：双语切换不走 `LocaleRuntime` reactive 更新、无障碍读屏仍读出被隐藏的原文或读不到伪元素、无法优雅排版徽标。 |

**候选标题与徽标文案（供拍板，均需遵守 day-one zh/en 双语）：**

| 候选 | 主标题（zh / en） | 右上角徽标（zh / en） | 定位说明 |
|---|---|---|---|
| **① 品牌一体化（推荐）** | `Orca 深度研究` / `Orca Deep Research` | `多智能体` / `Agent Teams`（或 `研究工作台` / `Research`） | 与左栏 `brandName`（`Orca 深度搜索` / `Orca Deep Research`）及 `StartCard` 副标题保持统一心智 |
| **② 聚焦 Harness / 工作台** | `深度研究工作台` / `Deep Research Harness` | `Orca` 或取消徽标 | 强调这是基于 DSH 构建的 Deep Research Harness |
| **③ 保留产品语感** | `深度求索 · 研究` / `Deep Research` | `Orca` / `Agent Teams` | 简短克制，窄屏不易换行 |

## 判据形状（引入/修改判据时必填；否则写「不适用」）

不适用（本问题涉及 UI 呈现与 slot/样式边界，不引入或修改运行期状态判据；若采纳方案 A，样式移除条件 = 上游 `ui-conversation` 提供 `conversation.hero.brand.name` 或 `conversation.hero.headline` 公开槽位）。

## 验收标准

1. **零改上游**：`vendor/dsh/` 保持干净（`vendor-clean` 门禁通过）。
2. **双语组件与装配单测（先红后绿）**：`OrcaHeroBrand` 在 zh 下渲染 `Orca 深度研究` ＋ `多智能体`、en 下渲染 `Orca Deep Research` ＋ `Agent Teams`（`en` 零 CJK）；`index.ts` 为 `conversation.hero.brand.mark` 声明 `locale: 'deepResearchPack'`；`installHeroHeadlineOverrideStyles()` 挂 `html[data-dsh-deep-research]` refcount 且 `fiber.dispose()` 后 `<style data-dsh-deep-research>`（4 条全归 0）与 `<html data-dsh-deep-research>` 完整卸载无残留。
3. **真浏览器替换与可见性**：`client-load.entry.mjs` 在空白新会话 Hero 区实测 `探索未至之境` 与 `预览版`（及英文 `Into the Unknown` / `Preview`）不可见，新标题与徽标真实渲染可见（且无双标题、无 console/page error）。
4. **L0 与构建检查全绿**：`pnpm build`、`pnpm verify`、`pnpm test`、`pnpm typecheck`、`pnpm lint` 全通过，且 `docs/contracts/client-ui.md` 与 `docs/reference/cockpit-registry.generated.md` 同步。

## 关闭条件

- 完成代码实现与双语单测、`pnpm build`、`client-load.entry.mjs` 真浏览器验证及全量 L0/类型/静态检查；
- 经 `reviewing-a-delivery` 自审无阻断项，写出 `notes/implemented/feature/2026-12-03-hero-headline-harness-branding.md`（含移除条件与验证证据），并在同次变更把本卡 `git mv` 归档至 `_backlog/_archived/settled_issues/`（`status: 已结`、`可关闭：是`）。
