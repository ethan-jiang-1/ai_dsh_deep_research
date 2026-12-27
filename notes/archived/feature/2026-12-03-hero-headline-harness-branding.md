# Agent Note: 空白首屏 Hero 标题替换（零改 vendor/dsh）

Status: implemented
Archived: 2026-12-27

## Problem

DSH `ui-conversation` 在空白新会话 `HeroShell`（`vendor/dsh/packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx`）仅暴露图标槽 `conversation.hero.brand.mark`，而右侧标题组 `<span className={css.titleGroup}>` 直接渲染 `conversation` 字典的 `hero.headline`（`探索未至之境` / `Into the Unknown`）与 `hero.preview`（`预览版` / `Preview`），未提供 `conversation.hero.brand.name`、`conversation.hero.headline` 或词典覆写入口。在不修改只读 `vendor/dsh/` 子模块的前提下，空白首屏会持续显示通用编程壳文案而非 Deep Research Harness 品牌标题。

## Decision

在 `packages/deep-research-pack/src/client/` 内采用有界组合方案，作为 [二期 UX/UI 决定](./2026-11-28-cockpit-ux-v2-and-dsh-showcase.md)「零宿主 DOM hack」原则针对 `EmptyHero` 缺槽边界的受限特例（沿用 [styles.ts](../../../packages/deep-research-pack/src/client/contract/styles.ts) 的 `html[data-dsh-deep-research]` refcount 隔离与显式移除条件模式）：

1. **槽位双语渲染**：[BrandMark.tsx](../../../packages/deep-research-pack/src/client/contract/BrandMark.tsx) 新增 `OrcaHeroBrand` 与 [BrandMark.module.css](../../../packages/deep-research-pack/src/client/contract/BrandMark.module.css)，在 [index.ts](../../../packages/deep-research-pack/src/client/index.ts) 以 `locale: 'deepResearchPack'` 注入 `conversation.hero.brand.mark`，按 `--dsw-alias-*` 令牌渲染 `OrcaMark`、双语主标题（zh `Orca 深度研究` / en `Orca Deep Research`）及徽标（现行文案随 [manager-research-sidebar-ux](./2026-12-04-manager-research-sidebar-ux.md) 去黑话为 zh `研究助手` / en `Research Assistant`），并把宿主传入的 `className` 保留在 `<svg>` 上以复用原悬停游动动画。
2. **契约锚点有界隐藏**：[styles.ts](../../../packages/deep-research-pack/src/client/contract/styles.ts) 新增 `installHeroHeadlineOverrideStyles()`（挂 `html[data-dsh-deep-research]` 与 `scoped.effect` refcount 卸载回收），通过 `ui-renderer` 对外承诺的 `[data-slot="conversation.hero.brand.mark"]` 契约锚点隐藏紧邻的原生 `.titleGroup`（附加 `:not([data-slot]):not(:has([data-slot]))` 防止误伤未来新增槽位），并放开外层 hitbox 的 `flex: none` 以支持窄屏换行。
3. **强制移除条件**：一旦上游 `ui-conversation` 提供 `conversation.hero.brand.name` 或 `conversation.hero.headline` 公开槽位，随 `bumping-vendor-pin` 将标题迁入正牌槽位并删除 `installHeroHeadlineOverrideStyles()`（同期登记于 [client-ui.md §6](../../../docs/contracts/client-ui.md#6-已知限制与延后工作)）。

## Alternatives considered

- **覆写 `conversation` 词典或新增语言包**：`LocaleRuntime.register` 强制 `(namespace, locale)` 单占位，重复注册直接抛错；`addLanguage` 会破坏 Settings 中标准 `zh`/`en` 切换。
- **替换 `conversation.content` Factory 或 shadow `main.conversation`**：`SlotCore.registerFactory` 禁止同名重定义；shadow `main.conversation` 无法重新声明已被占用的 `conversation.header`，禁用 `ui-conversation` 会破坏对话主流程。
- **纯 CSS `display: none` + `::after` 伪元素写字**：无法响应 `LocaleRuntime` 双语切换、读屏无障碍语义受损且难与徽标协同换行。
- **修改 `vendor/dsh/` 或等待上游开槽后才改**：前者违反 `vendor-clean` 只读铁律；后者使当前产品首屏仍保留通用壳标题。

## Verification

- **单元测试（先红后绿）**：[locales.spec.mjs](../../../tests/cockpit/client/method-library/locales.spec.ts)（`OrcaHeroBrand` zh/en 渲染、en 零 CJK、`<svg>` className 保留）与 [browser-plugin.spec.mjs](../../../tests/cockpit/client/browser-plugin.spec.ts)（`locale: 'deepResearchPack'` 挂载、4 条样式表不重复叠加、`fiber.dispose()` 与 refcount 归零卸载），连同 `client-locale.spec.mjs` / `i18n.spec.mjs` 共 23/23 通过；仓级检查测试（`client-tokens`、`cjk-source`、`script-file-size`、`shipped-surface`、`backlog-liveness`、`note-tree`、`note-format`、`note-owner`）47/47 通过。
- **构建与静态门禁**：`cd packages/deep-research-pack && pnpm build`、`pnpm typecheck`、改动 11 个源码/测试文件 `oxlint`（0 warnings / 0 errors）、以及 `node checks/verify/verify.ts --only=md-utf8-newline,md-links,md-anchors,doc-paths,doc-drefs,archived-note-pointer,count-free,doc-now-only,doc-budgets,docs-reference-fresh,client-keys,client-effect-wrap,client-tokens,note-tree,note-format,note-status,note-seal,note-graduation-rewrite,note-owner,vendor-pin,vendor-clean,backlog-liveness,port-exclusive,hooks-active` 24/24 通过，`vendor/dsh/` 零变更。（注：验证期间工作区存在并发修改的非本任务文件 `preset.e2e.mjs` 与 `session-title-fallback.ts`，故全量 `pnpm verify`/`pnpm test` 受其影响未作整仓全绿宣称。）
- **真浏览器验证（zh / en 双语言 + 干净沙箱首启）**：
  - `DSH_CLIENT_LOAD_ALLOW_UNHEALTHY=1 node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home` ALL PASS（zh 首屏可见 `Orca 深度研究 多智能体` 且隐藏原生 `探索未至之境` / `预览版`；注：主机因他仓常驻进程负载高于 1.5 使用诊断开关）；
  - `node --import tsx/esm checks/smoke/cockpit-locale.entry.ts --scenario S30` 3/3 PASS（en 首屏可见 `Orca Deep Research Agent Teams` 且隐藏原生 `Into the Unknown` / `Preview`）；
  - `node checks/smoke/product-boot.entry.ts` 16/16 GREEN（干净沙箱安装 → 首屏 `Orca 深度研究 · 多智能体` 且无 `探索未至之境`/`预览版`、`Preview Notice` 场景下也不误报）。

## Consequences

- 空白新会话首屏在零改 `vendor/dsh/` 前提下呈现统一的双语研究品牌与多智能体标识，支持 `zh ↔ en` 实时切换与插件热卸载完整清理。
- `installHeroHeadlineOverrideStyles()` 依赖 `EmptyHero` 内 `fishHitbox` 与 `.titleGroup` 为相邻 `<span>` 的 DOM 结构（不依赖哈希类名）；若上游调整 DOM 结构，`client-load.entry.mjs` 与 `cockpit-locale.entry.mjs` 会立刻拦截并定位。
