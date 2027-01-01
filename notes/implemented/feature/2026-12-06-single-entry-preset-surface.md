# Agent Note: 单用户入口（Lead）深研产品的 Preset 零选择器架构与边界收口

Status: implemented

## Problem

在通用 DSH Web 底座下，用户向 `AgentPresetRegistry` 注册的 11 个 preset（唯一用户入口 `lead` + 3 个内部研究角色 `scout`/`analyst`/`critic` + 1 个无状态 worker `research-worker` + 1 个隐形方法编辑共创档 `method-editor` + 5 个出厂 preset `standard`/`chat`/`ptc`/`minimal`/`cordis`）会由 `@deepseek-ai/dsh-client-ui-agent-preset` 1:1 直通渲染到首页 Hero 下拉菜单、会话顶栏与 Settings →「Agent 预设」页。与存在多个用户入口角色（`ceo`、`vp-eng` 等）的多角色插件不同，深研产品的终端用户只有一个研究入口 `lead`，暴露角色选择器本身即伪需求，并在本仓连续诱发 Hero 窄屏挤压（`BUG-642/657`）、空白会话误复用（`BUG-545`）、冷非 Lead 会话提升防御（`BUG-562`）、`method-editor` 泄漏以及 Settings 中已被禁用的 `cordis` 创造模式后门。0.4.0-rc.2 移除了 `research-wave` 并新增出厂 `chat`，总 preset 数仍为 11（[0.4 迁移 Note](../process/2027-01-01-vendor-pin-bump-040rc2.md)）。

## Decision

在严格遵守 `vendor/dsh/` 绝对只读与零新增运行时依赖前提下，采用**零选择器架构**（决策调研与方案细则归档于 归档卡（`_backlog/_archived/settled_issues/2026-12-06-single-entry-preset-surface.md`） 与 调研目录（`_backlog/_archived/research/preset-surface-and-visibility/README.md`））：

1. **Host 全量注册不动 + Bundle Loader 第一类语义禁用 `ui-agent-preset`**：
   - [cordis.patch.yml](../../../packages/deep-research-pack/cordis.patch.yml) 通过 `- id: ui-agent-preset` + `disabled: true` 关闭官方预设界面插件（同步登记于 [bundle-composition.vendor.spec.mjs](../../../tests/vendor/bundle-composition.vendor.spec.ts) 的 `SURFACE_HIDDEN` 与 [client-ui.md §2.0](../../../docs/contracts/client-ui.md#cockpit-surface)）；
   - Host `AgentPresetRegistry` 全部 11 个 preset 与 `default: lead` 保持原生注册不变，继续支撑 `tool-subagent` 校验、`method-editor` portal、历史非空白 `standard` 会话恢复与 L1/L4 冒烟通道；`conversation.hero.agentPreset` 空槽由 DSH `ui-conversation` 静默返回 `null`，Hero 控件行自然收口为 `WorkspaceChip`（左）+ `HeroResearchOptions`（右）。
2. **三处极小客户端边界收口（[preset-surface.ts](../../../packages/deep-research-pack/src/client/start-and-chrome/preset-surface.ts) · [NonLeadHeaderBadge.tsx](../../../packages/deep-research-pack/src/client/start-and-chrome/internal/NonLeadHeaderBadge.tsx) · [preset-fallback.ts](../../../packages/deep-research-pack/src/client/locales/preset-fallback.ts)）**：
   - **兜底字典**：通过 `locale.register('settings.agentPreset', 'zh'|'en', ...)` 补齐 5 个出厂 preset 的 10 条双语词条，防止仍启用的 `ui-settings-plugin-inventory` 在 Settings →「内置插件 → 插件列表」渲染 `presetStandardName` 等裸 key；
   - **脏默认自愈**：通过已有 `remote.settings.describe()` / `update()` 在挂载、`connection/reset` 与目标命名空间 `settings/document-updated` 事件时幂等检查 `agent-preset-registry`：仅当 `writable === true` 且 `selectedDefault` 明确存在且不为 `'lead'` 时写回 `'lead'`（全新安装零写入，`settings/conflict` 最多重试 1 次，失败 fail-soft 记 `reportClientSoftError`），堵死点击 `WorkspaceChip` 切工作区落入旧 `standard` 默认的缝隙；
   - **异常态顶栏提示**：`NonLeadHeaderBadge` 挂于 `conversation.session.header.actions`（`order: -10`），对 `lead`、`undefined` 与 `origin === 'subagent'`（经 `RESEARCH_TOOL_KEYS[3]` 锚定）返回 `null`，仅对顶层历史/异常非 Lead 会话渲染人话双语只读提示标。

## Alternatives considered

- **照搬多角色插件的自建白名单下拉选择器**：为唯一合法入口 `lead` 维护 ~250 行下拉选择器与 `seat-store` 竞态逻辑属反模式，且继续占用 Hero 窄视口宽度。
- **同步在 `cordis.patch.yml` 禁用 5 个出厂 `preset-standard/chat/ptc/minimal/cordis`**：虽可彻底从 Host 清掉编码模式，但会导致老用户的历史非空白 `standard` 会话打开时触发 `agent-preset/not-found`，兼容性代价高于保留 + 10 条兜底字典的收益。
- **保留 `ui-agent-preset` 并用 CSS 隐藏芯片与 Settings 页签**：违背 [client-ui.md §2.0](../../../docs/contracts/client-ui.md#cockpit-surface) Loader 白名单契约，仍会留下 `reconcileCodingTools()` 硬编码写回 `'standard'` 的运行时副作用。

## Verification

- **先红后绿组合守卫**：在 `tests/vendor/bundle-composition.vendor.spec.ts` 将 `'ui-agent-preset'` 加入 `SURFACE_HIDDEN`，未加 patch 行前 `pnpm test:vendor` 报红点名 `ui-agent-preset`，加上 `cordis.patch.yml` 行后 `pnpm test:vendor` 9/9 全绿。
- **构建、类型、静态与全量回归**：`node tools/release/export-dist.ts`、`pnpm verify`（61 门禁全绿，含 `role-list-sync` 与 `dist-tarball`）、`pnpm typecheck`、`pnpm typecheck:tests`（294 文件 `checkjs` 诊断 595 <= 基线 599）、`pnpm lint`（762 文件 0 警告 0 错误）、`pnpm release:check` 与 `pnpm test:silent`（2547 executed, 0 failed, 0 skipped，含 [preset-surface.spec.mjs](../../../tests/cockpit/client/preset-surface.spec.ts) 对 `settings.agentPreset` 8 键、`connection/reset`、`dispose()` 中途取消阻塞等待及 `useSessions` 原始字符串 selector 引用稳定性的覆盖，以及 [browser-plugin.spec.mjs](../../../tests/cockpit/client/browser-plugin.spec.ts)、[client-locale.spec.mjs](../../../tests/cockpit/client/locales/client-locale.spec.ts)、`semantic-guardrails`、`cjk-source`、`tests-typecheck` 棘轮、`pack-mirror` 与 `readme-bilingual`）全绿。
- **L1 真挂载、L2 安装形态与 L3 真 Chromium 端到端**：`source tools/env.sh && DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts` ALL PASS（5 角色 + 2 worker profile 全量挂载绿）；`source tools/env.sh && node checks/smoke/release.entry.ts` ALL PASS（干净室 tarball 安装 `--no-patch` 启动、manifest、`doctor`、卸载与端口释放全绿）；`node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home --port 3109` ALL PASS（验证 Host 11 项名册健康且 `default=lead`、全新态 `selectedDefault` 保持缺席零写盘、空白首屏零角色选择器且 390px/350px 窄屏无裁切、Settings 无「Agent 预设」页签、「内置插件 → 插件列表」内置预设已中文翻译无裸 key、正常 Lead 会话顶栏无 `non-lead-preset-badge`、非 Lead 顶层 `scout` 会话顶栏正确渲染只读 `non-lead-preset-badge`）。

## Consequences

- **所得**：消除终端用户在深研产品中无意义的预设选择与误选入口，释放首屏 Hero 空间，关闭 `cordis` 创造模式与非 Lead 默认漂移后门，且未新增任何 `package.json` 依赖或红区逆向接缝。
- **退回条件**：若未来新增第二个需独立工具面的用户入口角色，应演进为基于禁用 `ui-agent-preset` 的白名单选择器；若上游 `vendor/dsh` 原生支持 `visibility: 'internal'` 与单可见入口自动折叠，升级 pin 后即可整体退役本包的 `disabled: true` 与三处收口。

## Related

- 现行合同正本：[client-ui.md](../../../docs/contracts/client-ui.md) · [roles.md](../../../docs/contracts/roles.md)
- 归档卡与调研：`_backlog/_archived/settled_issues/2026-12-06-single-entry-preset-surface.md` · preset-surface-and-visibility 调研（`_backlog/_archived/research/preset-surface-and-visibility/README.md`）
- 核心实现与守卫：[cordis.patch.yml](../../../packages/deep-research-pack/cordis.patch.yml) · [preset-surface.ts](../../../packages/deep-research-pack/src/client/start-and-chrome/preset-surface.ts) · [NonLeadHeaderBadge.tsx](../../../packages/deep-research-pack/src/client/start-and-chrome/internal/NonLeadHeaderBadge.tsx) · [preset-fallback.ts](../../../packages/deep-research-pack/src/client/locales/preset-fallback.ts) · [preset-surface.spec.mjs](../../../tests/cockpit/client/preset-surface.spec.ts)
