---
status: 已结
opened: 2026-12-06
---

# 推敲：单入口（Lead）深研产品的 Preset 零选择器架构与边界收口

> 立卡：2026-12-06 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做（路线 D · 零选择器架构） ｜ 可关闭：是
> 去向：implemented — [notes/implemented/feature/2026-12-06-single-entry-preset-surface.md](../../../notes/implemented/feature/2026-12-06-single-entry-preset-surface.md)（技术验收：agent 已完成；业务验收：用户）

**问题与期望结果：** 当前 `dsh-deep-research-pack` 在首页空白会话 Hero、会话顶栏与 Settings →「Agent 预设」暴露 DSH 原生预设选择器，导致唯一用户入口 `lead` 与 10 个内部/worker/共创/出厂编码预设（`scout` / `analyst` / `critic` / `method-editor` / `research-worker` / `research-wave` / `standard` / `ptc` / `minimal` / `cordis`）混排，制造认知过载、390px 窄屏挤压（`BUG-642`/`BUG-657`）、空白会话误复用（`BUG-545`）、冷非 Lead 会话提升（`BUG-562`）与 `cordis` 创造模式后门。期望在零改动 `vendor/dsh/` 前提下落地「零选择器架构」：用户无需也不再看到角色/Preset 选择器，同时完整保留 Host 注册、内部子代理校验与历史会话兼容。
**当前情况：** 已完成跨仓与 `vendor/dsh`（`dsh-v0.2.1-rc.5`）一手机制调研，用户已于 2026-12-06 拍板定案路线 D（彻底零选择器 + 历史非 Lead 异常态只读提示 + 保留 Host 出厂预设以兼容老会话），本卡各验收口径与 DSH 兼容细节已齐备。
**未决问题：** 无未决架构问题；相邻的 Settings → General「Coding Tools / 开发者工具」开关与「内置插件 → 全部」清单减法不混入本卡，后续按需另议。
**下一步：** 待用户明确授权实施后，按本卡 `## 方案与取舍` 落地改动，跑通全量验证，并将决策与证据回写至 `notes/implemented/feature/2026-12-06-single-entry-preset-surface.md` 同变更归档。

## 已知与未决

- **调研依据**：[preset-surface-and-visibility](../research/preset-surface-and-visibility/README.md) · [2026-12-06-single-entry-preset-surface-architecture.md](../research/preset-surface-and-visibility/2026-12-06-single-entry-preset-surface-architecture.md)
- **历史 ADR 与否决边界核对**：
  - [client-ui.md](../../../docs/contracts/client-ui.md)（§2.0 出厂面白名单用 Loader `disabled: true` 关面、不用 CSS 隐藏；§5.2 高危接缝登记表禁止未经评审新增逆向接缝）；
  - [roles.md](../../../docs/contracts/roles.md)（`lead` 为唯一研究入口与出口，其余 6 个包内预设仅限内部协作/子代理/方法编辑 portal）；
  - [presets.md](../../../docs/contracts/presets.md)（人/流程/方法/政策四槽边界，不造冗余配置层）；
  - `notes/rejected/`（确认不触犯 [ui-skin](../../../notes/rejected/feature/2026-09-24-ui-skin.md) 等已否决项，不重造品牌皮肤或全套自定义 preset 选择器）；
  - 活跃 `notes/implemented/`（与 `manager-research-sidebar-ux`、`hero-headline-harness-branding`、`cockpit-round2-23-bug-batch` 及 `ui-ux-invariant-defense-v3` 保持同构）。

## 方案与取舍

采用**路线 D（零选择器架构）**，不照搬多角色插件的自建下拉芯片（路线 B），不在本轮硬删 Host 出厂编码模式（路线 C），不走 CSS 隐藏：

1. **Bundle 层声明式裁剪（DSH 原生 Loader `disabled: true`）**：
   - 在 [cordis.patch.yml](../../../packages/deep-research-pack/cordis.patch.yml) 新增 `- id: ui-agent-preset` + `disabled: true`；
   - Host `agent-preset-registry` 的 11 个 preset（包内 7 个 + `web-app` 出厂 4 个）保持原生注册不动，`default: lead` 不动；
   - 在 [bundle-composition.vendor.spec.mjs](../../../tests/vendor/bundle-composition.vendor.spec.mjs) 的 `SURFACE_HIDDEN` 新增 `'ui-agent-preset'`，并在 [client-ui.md](../../../docs/contracts/client-ui.md) §2.0 登记；
   - `ui-conversation` 的 `conversation.hero.agentPreset` 空槽自动返回 `null`，`.heroWorkspaceRow` 自然收口为 `WorkspaceChip`（左）+ `HeroResearchOptions`（右），`styles.ts` 的 `HERO_OPTIONS_NARROW_RULES` 保持兼容，零新增高危接缝。
2. **收口 1：`'settings.agentPreset'` 8 条兜底字典（零新依赖 + `cjk-source` 兼容）**：
   - `ui-settings-plugin-inventory` 仍处于启用状态，会调用 `ctx.locale.bind('settings.agentPreset')` + `presetDisplayText()` 翻译 `standard`/`ptc`/`minimal`/`cordis`；
   - 在 `packages/deep-research-pack/src/client/locales/` 新增子模块（如 `preset-fallback.ts`，天然符合 `tests/checks/repo/cjk-source.test.mjs` 对 `locales/` 目录的放行规则，且不污染 `deepResearchPack` 主字典键空间）；
   - 通过 DSH `locale` 服务的 3 参数非泛型重载 `scoped.locale.register('settings.agentPreset', 'zh', ...)` 与 `'en'`（`vendor/dsh/packages/client/locale/src/client/index.ts:399`）在 `scoped.effect` 内注册并返回双 disposer；**无需**新增 `@deepseek-ai/dsh-client-ui-agent-preset` 依赖或 `declare module` 合并。
3. **收口 2：历史脏 `selectedDefault` 幂等自愈（零 `package.json` 依赖增量）**：
   - 点击 `WorkspaceChip` 时 `ui-conversation` 调 `selectWorkspace` 不显式传 `agentPreset`，依赖 Host `defaultId = selectedDefault ?? config.default`；
   - **不**新增 `@deepseek-ai/dsh-client-ui-settings`（`configForms`）依赖；改用本包已声明的 `@deepseek-ai/dsh-api-remotes` 下的可选子作用域 `scoped.inject(['remote.settings'], ...)`，直接调用 `remote.settings.describe()` 与 `remote.settings.update('agent-preset-registry', { selectedDefault: 'lead' }, revision)`（契约源 = `vendor/dsh/packages/api/settings-controller/src/index.ts:48-59,97-122`）；
   - 仅当 `writable === true` 且 `'agent-preset-registry'` 命名空间中 `user?.selectedDefault ?? value?.selectedDefault` **明确存在且不等于 `'lead'`** 时，才发起一次带 `expectedRevision` 的 `update`（遇 `settings/conflict` 至多重试 1 次；全新安装用户 `selectedDefault === undefined` 时**零写入**）；
   - 在挂载、`connection/reset` 与 `remote.$on('settings/document-updated', ns)`（仅 `ns === 'agent-preset-registry'`）触发，全量纳入 `scoped.effect` 并以取消标记清理，满足 HMR-safety。
4. **收口 3：异常态只读顶栏提示 `NonLeadHeaderBadge`（人话双语 + 子代理免打扰）**：
   - 在 `packages/deep-research-pack/src/client/keys.ts` 新增 `RESEARCH_NON_LEAD_BADGE_ID = 'deep-research-pack/non-lead-preset-badge'`，挂入 `RESEARCH_HEADER_PILL_SLOT`（`conversation.session.header.actions`，`order: -10`），包在 `scoped.effect` 内满足 `client-keys` 与 `client-effect-wrap`；
   - 读取当前会话行（`useSessions`）：当 `row?.origin === 'subagent'`（队员/子代理观测会话）或 `agentPreset === undefined || agentPreset === 'lead'` 时直接返回 `null`（正常 Lead 会话零噪音、零额外 `agentPresets.list()` RPC）；
   - 仅当顶层历史/异常会话运行在非 `lead` 时渲染极简只读徽标（zh/en 词条住 `locales/{zh,en}.ts`，对已知内置/内部预设提供人话标签与悬停解释，未知自定义 ID 安全回退原 ID）。
5. **模块化与单文件预算**：
   - `packages/deep-research-pack/src/client/index.ts` 已达 500 行上限，新增逻辑拆入独立模块（`src/client/preset-surface.ts`、`src/client/NonLeadHeaderBadge.tsx`、`src/client/locales/preset-fallback.ts`），`index.ts` 仅增加 1 行装配调用。
6. **明确排除项**：不改 `ui-settings-general`（Coding Tools 开关）、不关 `ui-settings-plugin-inventory`、不禁用 4 个出厂 `preset-*` 行。

## 判据形状

- **权威事实**：
  - Host 组合树：`cordis.patch.yml` 中 `ui-agent-preset` 为 `disabled: true`；11 个 preset 仍在 Host 注册且 `default: lead`；
  - 设置态：`remote.settings.describe()` 中 `'agent-preset-registry'` 的 `writable` / `revision` / `selectedDefault`；
  - 会话态：`sessions.list` 的 `projectionValues.agentPreset` 与 `origin`（以及可选的 `agentPreset` 字段）。
- **读取方**：`bundle-composition.vendor.spec.mjs`（组合树）、`research-client` 客户端（自愈逻辑、兜底字典、`NonLeadHeaderBadge`）、`checks/smoke/client-load.entry.mjs`（真浏览器像素/DOM 巡检）。
- **坏输入**：
  - `remote.settings` 不可用、只读（`writable: false`）、缺少 `'agent-preset-registry'` 命名空间或 `update` 失败 → fail-soft 仅通过 `reportClientSoftError` 记诊断，不阻断对话与启动，`settings/conflict` 最多重试 1 次；
  - 历史会话 `agentPreset` 为未知字符串 → 安全回退显示原始 ID；`row.origin === 'subagent'` → 视为子代理会话直接返回 `null`，不误判为异常顶层会话。
- **旧形态**：升级前已写入 `selectedDefault: 'standard'`（或非 `lead`）的 `$DSH_HOME` 配置在客户端挂载后幂等自愈为 `'lead'`；历史非空白 `standard` 会话保留完整挂载与只读顶栏提示。
- **反证**：`bundle-composition.vendor.spec.mjs` 先把 `'ui-agent-preset'` 加入 `SURFACE_HIDDEN` 验证必红，补入 `cordis.patch.yml` 后转绿；单测覆盖脏 `selectedDefault` 自愈、无写入幂等、冲突有限重试、`NonLeadHeaderBadge` 正常/子代理隐藏与异常态展示。

## 验收标准

1. **组合树与出厂面白名单（L0 / vendor spec，先红后绿）**：`tests/vendor/bundle-composition.vendor.spec.mjs` 的 `SURFACE_HIDDEN` 新增 `'ui-agent-preset'`，未改 `cordis.patch.yml` 前必红，加上 `- id: ui-agent-preset` + `disabled: true` 后绿且零跳过。
2. **Keyless 单测（`pnpm test`）**：
   - 脏 `selectedDefault: 'standard'` 在 `writable: true` 时调用 `remote.settings.update('agent-preset-registry', { selectedDefault: 'lead' }, revision)`；`selectedDefault` 缺席、已为 `'lead'` 或 `writable: false` 时零写入；`settings/conflict` 最多重试一次；卸载/HMR 后订阅与在途异步零泄漏。
   - `'settings.agentPreset'` 兜底字典覆盖 `standard`/`ptc`/`minimal`/`cordis` 全部 8 键且 zh/en 完整平衡，`presetDisplayText` 不返回裸 key。
   - `NonLeadHeaderBadge` 对 `lead`、`undefined` 与 `origin === 'subagent'` 均返回 `null`；对历史根会话 `standard`/`scout`/`analyst`/`critic`/`method-editor` 及未知自定义 ID 正确渲染双语人话只读标签与悬停说明。
   - `cjk-source.test.mjs`、`client-locale.spec.mjs`、`client-keys`、`client-effect-wrap`、`client-tokens` 全绿。
3. **类型与全量静态门禁**：`pnpm verify && pnpm test && pnpm typecheck && pnpm lint` 全绿，且 `packages/deep-research-pack/package.json` 不新增非必要的 runtime/peer 依赖。
4. **真浏览器端到端（`checks/smoke/client-load.entry.mjs` 与 `checks/smoke/preset.e2e.mjs`）**：
   - `preset.e2e.mjs` 仍证全部 7 个包内 preset 挂载健康、零 broken；
   - 空白会话 Hero 控件行不存在 `AgentPresetSeat` 下拉芯片（`[data-slot="conversation.hero.agentPreset"]` 为空），仅留工作区芯片与「自动托管 · 偏好」，`390px` 窄视口无溢出裁切；
   - Settings 侧栏无「Agent 预设」页签，且「内置插件 → 全部」中内置预设名无 `preset*Name` 裸 key；
   - 正常 Lead 会话顶栏无 `Deep Research Lead` 冗余标签，保留 `ResearchHeaderPill`。
5. **文档与 Note 闭环**：同步更新 [client-ui.md](../../../docs/contracts/client-ui.md) §2.0；交付同变更落盘 `notes/implemented/feature/2026-12-06-single-entry-preset-surface.md` 并把本卡与关联研究题按规则归档。

## 关闭条件

上述 5 项验收标准全部通过（含业务验收：用户确认首屏无预设选择器且正常/异常会话顶栏体验符合预期），`notes/implemented/feature/2026-12-06-single-entry-preset-surface.md` 成立并在同变更将本卡归档至 `_backlog/_archived/settled_issues/`（及关联研究题归档至 `_backlog/_archived/research/`）。
