---
topic: preset-surface-and-visibility
intent: 基于 vendor/dsh（dsh-v0.2.1-rc.5）与 packages/deep-research-pack 一手源码，分析单用户入口（Lead）深研产品的 Preset 零选择器架构、跨插件隐性耦合与边界收口方案
---

# 单用户入口（Lead）深研产品的 Preset 零选择器架构与原生能力复用

> 基线：`vendor/dsh` 钉住 `dsh-v0.2.1-rc.5`（commit `b830ec950f`，绝对只读）；本仓合约参照 [roles.md](../../../../docs/contracts/roles.md)、[presets.md](../../../../docs/contracts/presets.md) 与 [client-ui.md](../../../../docs/contracts/client-ui.md)；跨仓对照为 `/Users/bowhead/ai_dsh_company/_backlog/research/preset-surface-and-visibility/`。

---

## 1. 问题本质：为何本仓与 `ai_dsh_company` 同源却不应同解

在 `ai_dsh_company` 中，终端用户本来就需要挑选跟哪位高管对话（`ceo`、`vp-eng`、`cmo`、`vp-sales`、`coo`、`cfo` 共 6 个入口角色），因此它的核心问题是**从 15 个混排项里筛出 6 个入口高管**——最优解是禁用原生 `ui-agent-preset` 后挂载一套 ~250 行的「白名单下拉选择器」。

而 `ai_dsh_deep_research`（`dsh-deep-research-pack`）的产品结构截然不同：**终端用户只有一个入口身份——`lead`（Deep Research Lead）**。其余角色全部是团队内部协作档、无状态一次性子代理、或者特定界面的后台共创会话。

| 维度 | `ai_dsh_company`（多高管公司） | `ai_dsh_deep_research`（单入口深研产品） |
|---|---|---|
| 终端用户入口角色数 | 6 个（`ceo` / `vp-eng` / `cmo` / `vp-sales` / `coo` / `cfo`） | **1 个（`lead`）** |
| 用户是否需要「选角色」 | 需要（决定对话对象） | **不需要（只有一个角色，选择动作本身是伪需求）** |
| 首页 Hero 理想交互 | 保留干净的「高管白名单下拉芯片」 | **零选择器**：只留「工作区芯片（左）+ 自动托管·偏好（右）」 |
| 自建前端代码量 | ~200–300 行白名单下拉选择器 + `seat-store` 状态机 | **~60–80 行极小边界收口（零选择器组件、零菜单状态机）** |

### 1.1 本仓当前暴露给用户的 11 个 Preset 全量盘点

实读 `packages/deep-research-pack/{presets,workers}/*.patch.yml` 与 `vendor/dsh/packages/bundle/web-app/presets/*.patch.yml`，当前运行期 `AgentPresetRegistry` 共注册 **11 个 preset**，全部无差别进入首页 Hero 下拉菜单与 Settings →「Agent 预设」页面：

| 类别 | `id` | `order` | 声明来源 | 真实职责与误选后果 |
|---|---|---|---|---|
| **唯一用户入口（1）** | `lead` | `5` | [lead.patch.yml](../../../../packages/deep-research-pack/presets/lead.patch.yml) | 研究主编；唯一合法的顶层研究入口，拥有 HITL1/HITL2、组队与 `present` 交付权（`cordis.patch.yml` 设 `default: lead`） |
| **内部研究角色（3）** | `scout` | `6` | [scout.patch.yml](../../../../packages/deep-research-pack/presets/scout.patch.yml) | 广度侦察；无 `ask_user_question`/`goal`/`present`，误选开会话后无法立项与交付 |
| 内部研究角色 | `analyst` | `7` | [analyst.patch.yml](../../../../packages/deep-research-pack/presets/analyst.patch.yml) | 深度挖掘；无 `ask_user_question`/`goal`/`present`，误选开会话后无法立项与交付 |
| 内部研究角色 | `critic` | `8` | [critic.patch.yml](../../../../packages/deep-research-pack/presets/critic.patch.yml) | 对抗核查；只读把关（`src/guards/index.ts` 单调阻断写非审阅文件），误选开会话几乎无法推进研究 |
| **内部隐形共创档（1）** | `method-editor` | `9` | [method-editor.patch.yml](../../../../packages/deep-research-pack/presets/method-editor.patch.yml) | 方法库页右侧专属共创会话（`src/client/coach-sessions.ts:143` 以 `method-coach-<draftKey>` 在 `shell.overlay` portal 驱动）；无 `tool-web`/`tool-fs`，仅允许写 `method-library.md` |
| **非角色 Worker（2）** | `research-worker` | `20` | [research-worker.patch.yml](../../../../packages/deep-research-pack/workers/research-worker.patch.yml) | 一次性叶子取证 worker（无 Team/goal/ask/present/subagent/workflow）；仅限 `subagent(agent_preset=research-worker)` |
| 非角色 Worker | `research-wave` | `21` | [research-wave.patch.yml](../../../../packages/deep-research-pack/workers/research-wave.patch.yml) | 同质 wave executor；唯一挂 `workflow-ptc` 的 preset，仅限 `subagent(agent_preset=research-wave)` |
| **DSH 出厂编码模式（4）** | `standard` | `1` | `vendor/dsh/packages/bundle/web-app/presets/standard.patch.yml` | 通用编码助手（排在 `lead` 之前，Order 1） |
| DSH 出厂编码模式 | `ptc` | `2` | `vendor/dsh/packages/bundle/web-app/presets/ptc.patch.yml` | 批量代码/PTC 编码模式 |
| DSH 出厂编码模式 | `minimal` | `3` | `vendor/dsh/packages/bundle/web-app/presets/minimal.patch.yml` | 极简终端对比模式 |
| DSH 出厂编码模式 | `cordis` | `4` | `vendor/dsh/packages/bundle/web-app/presets/cordis.patch.yml` | 创造模式（写 DSH 插件；本仓已在 `cordis.patch.yml` 禁用 `entry-customization` 与 `ui-plugin-manager` 明确收窄） |

### 1.2 暴露选择器已在本仓真实制造的连锁工程债

把这 11 个定位完全不对等的 preset 暴露给终端用户，已经在本仓反复制造出真实 bug 与防御代码：

1. **Hero 窄屏挤压（`BUG-642` / `BUG-657`）**：在 `390px` 窄视口下，[styles.ts](../../../../packages/deep-research-pack/src/client/styles.ts)（L130–L147） 明确记录「`WorkspaceChip + AgentPresetChip + 自动托管 · 偏好` 之和超出 335px 宽」，导致偏好按钮被右边界裁掉，不得不专门注入 `:has()` 覆盖规则让 `.heroWorkspaceRow` 换行。一个用户本来就不需要点的芯片白白抢占了 ~140px 横向空间。
2. **空白会话错复用防御（`BUG-545`）**：用户一旦在 Hero 下拉选过 `scout`/`analyst`/`critic`，就会留下非 Lead 空白会话；[startup.ts](../../../../packages/deep-research-pack/src/client/startup.ts)（L98–L109） 不得不在 `buildStartResearchOptions` 中处处硬锁 `agentPreset: 'lead'`，防止 `ui-workspace` 的 `createInWorkspace()` 复用错角色的空白草稿。
3. **冷非 Lead 会话提升防御（`BUG-562`）**：用户在「其他对话」里误建了非 Lead 会话后点「转为研究」，[research-sidebar-wiring.ts](../../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts)（L340–L354） 不得不在打开后二次等待水合校验 `agentPreset !== 'lead'` 再另起 Lead 会话。
4. **`method-editor` 泄漏通道**：[sidebar-partition.ts](../../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts)（L82–L96） 费尽心思把 `method-editor` 与 `method-coach-*` 从左侧栏隐藏，但首页下拉和 Settings 页仍堂而皇之列出 `Method Editor`。
5. **Settings 后门与默认漂移**：Settings →「Agent 预设」暴露出 `cordis` 创造模式入口（「让 Agent 帮我创建预设模式」），直接绕过 [cordis.patch.yml](../../../../packages/deep-research-pack/cordis.patch.yml)（L25–L29） 对 `entry-customization` / `ui-plugin-manager` 的产品面收窄；同时任何用户误点「设为新任务默认」或切换 Coding Tools 开关，就会把默认 preset 写成非 `lead`。
6. **会话顶栏重复占位**：原生 `AgentPresetLabel`（`order: -10`）在每一个正常的深研对话顶栏重复展示 `Deep Research Lead`，与本包的 [ResearchHeaderPill.tsx](../../../../packages/deep-research-pack/src/client/ResearchHeaderPill.tsx) 共同挤压顶栏空间。

---

## 2. DSH 原生机制一手实证（基线 `dsh-v0.2.1-rc.5`）

以下结论全部来自 `vendor/dsh/` 源码实读（严格遵守零改动铁律）：

### 2.1 Host 注册表与子代理/历史会话绑定

- **Schema 无可见性字段**：`vendor/dsh/packages/preset/agent-preset/src/index.ts` 与 `vendor/dsh/packages/preset/agent-preset-registry/src/definition.ts` 中，`PresetDefinition` 只有 `id`、`name`、`description`、`order`、`plugins` 五个字段，无 `visibility` / `internal` / `hidden`。
- **内部 preset 绝不能从 Host 注册表删除**：`tool-subagent` 的 `SubagentPresetSelection.validate()`（`vendor/dsh/packages/subagent/tool-subagent/src/preset-selection.ts:57-72`）调用 `presets.readDocument(id)` 校验子代理预设。因此 `scout` / `analyst` / `critic` / `research-worker` / `research-wave` 必须保留在 Host `AgentPresetRegistry`；`method-editor` 亦由 `coach-sessions.ts:143` 直接传 `agentPreset: 'method-editor'` 创建。
- **默认值的真实优先级**：`vendor/dsh/packages/preset/agent-preset-registry/src/index.ts:75`：
  ```ts
  get defaultId(): string { return this.config.selectedDefault.get() ?? this.config.default }
  ```
  `cordis.patch.yml` 的 `default: lead` 只是兜底；一旦 `$DSH_HOME` 的 `settings` 里写过 `agent-preset-registry.selectedDefault`（例如旧版本选中过 `standard`，或原 `ui-agent-preset` 写过默认值），**`selectedDefault` 会覆盖 `default: lead`**。
- **历史非空白会话挂载依赖**：`session-controller`（`vendor/dsh/packages/api/session-controller/src/agent.ts:275`、`skill-catalog.ts:100`）恢复或打开非空白历史会话时调用 `agentPresets.mount()` / `acquireScope(agentPreset)`；若对应的 preset 行被从 Host 禁用/删除，会抛出 `agent-preset/not-found`（仅空白会话在 `ui-workspace/src/client/navigation.ts:274` 做了缺失回落）。

### 2.2 官方客户端插件 `@deepseek-ai/dsh-client-ui-agent-preset`

- **Host 半为空壳**：`vendor/dsh/packages/client/ui-agent-preset/src/index.ts:9` 的 `apply()` 是空函数，不提供任何 Host 服务，不被其他 Host 插件 `inject`。
- **Client 半包办 4 个槽位**（`vendor/dsh/packages/client/ui-agent-preset/src/client/index.ts:224-290`）：
  1. `conversation.hero.agentPreset`（`AgentPresetSeat`）：首页/空白会话的下拉芯片；
  2. `conversation.session.header.actions`（`AgentPresetLabel`，`order: -10`）：会话顶栏只读标签；
  3. `settings.section`（`id: 'agent-presets'`, `order: 20`，`AgentPresetSection`）：设置页「Agent 预设」完整名册与 YAML 查看/默认切换/创造模式入口；
  4. `plugins.add.actions`（`id: 'create-plugin'`，`CreatePluginMenuItem`）：插件管理页下拉菜单项（本仓已禁用 `ui-plugin-manager`）。
- **隐藏的默认值篡改点**：`vendor/dsh/packages/client/ui-agent-preset/src/client/section-store.ts:85-99` 的 `reconcileCodingTools()` 在 Coding Tools 关闭且当前默认需要 Coding Tools 时，**硬编码写入 `selectedDefault: 'standard'`**。

### 2.3 空槽退场与 Hero 行几何验证

实读 `vendor/dsh/packages/client/ui-conversation/src/client/skeleton/ConversationContent.tsx:110-135` 与 `ConversationRoot.module.css:559-583`：

```tsx
const heroWorkspaceRow = (
  <div className={css.heroWorkspaceRow}>
    <WorkspaceChip ... />
    {renderSlot('conversation.hero.workspace', { ... })}
    {renderSlot('conversation.hero.agentPreset', {})}
    {sessionId === undefined ? null : <div className={css.heroOptions}>{renderSlot('conversation.hero.options', {})}</div>}
  </div>
)
```

- `conversation.hero.agentPreset` 是标准 `kind: 'single'`, `scope: 'session-maybe'` 槽位（`slots.ts:268`）。当没有任何插件向该槽注册时，`renderSlot` 直接返回 `null`——**不会渲染占位符、不会留空白间隔、不会抛错**。
- `.heroOptions` 自带 `margin-left: auto`；撤掉 `AgentPresetSeat` 后，`.heroWorkspaceRow` 自动变成「左 `WorkspaceChip` + 右 `HeroResearchOptions`（自动托管·偏好）」的两端对齐布局，与 [styles.ts](../../../../packages/deep-research-pack/src/client/styles.ts)（L50–L54） 中锚定在 `conversation.hero.options` 的 `HERO_OPTIONS_NARROW_RULES` 完全正交，反而大幅缓解 `390px` 窄屏换行压力。

### 2.4 本仓独有的跨插件隐性耦合（实证关键发现）

对照 `ai_dsh_company` 与本仓 `cordis.patch.yml` 发现一个极其隐蔽的差异：
- 本仓禁用了 `ui-plugin-manager`（左侧栏插件页），但**保留了** `ui-settings-plugins` 与 `ui-settings-plugin-inventory`（见 `vendor/dsh/packages/bundle/web-app/cordis.patch.yml:323-324, 437-438`），用于承载 Settings →「内置插件」及其子页签（Web 搜索、Agent 循环、子代理等）。
- `vendor/dsh/packages/client/ui-settings-plugin-inventory/src/client/index.ts:46-48` 在不依赖 `ui-agent-preset` 运行时的情况下，直接读取 `ctx.locale.bind('settings.agentPreset')` 并调用 `presetDisplayText(preset, agentPresetCopy)`（来自 `@deepseek-ai/dsh-agent-preset-registry/display`）去翻译 `standard` / `ptc` / `minimal` / `cordis` 的显示名称。
- 若禁用 `ui-agent-preset` 而未保留这 4 个出厂 ID 的字典，当用户打开 Settings →「内置插件 → 全部」并用顶部预设下拉查看时，`ctx.locale.bind('settings.agentPreset')` 查无词条（`vendor/dsh/packages/client/locale/src/client/index.ts:470`），会直接回退渲染裸 key（`presetStandardName`、`presetPtcName`、`presetMinimalName`、`presetCordisName`）。

---

## 3. 五条实现路线横向对比（零改 `vendor/dsh/` 约束下）

| 路线 | 核心做法 | 用户是否还需选角色 | Hero / 顶栏 / Settings 表现 | 副作用与维护成本 | 结论 |
|---|---|---|---|---|---|
| **A. 仅调 `order` 或改描述** | 把 `lead` 放 `order: 1`，其余放后面 | ❌ 仍暴露 11 项 | 芯片与设置页全量混排依旧存在 | `BUG-545/562/642` 根因未除 | **否决** |
| **B. 照搬 `company-pack` 做单选白名单选择器** | 禁用 `ui-agent-preset`，自建下拉组件但白名单只放 `['lead']` | ⚠️ 名义可点但只有 1 项 | Hero 仍占一个不能换的「假下拉芯片」 | 为 1 个选项维护 ~250 行 `seat-store` 竞态逻辑，违背单入口 UX 直觉 | **否决** |
| **C. 禁用 `ui-agent-preset` + 同时禁用 4 个出厂 `preset-*` 行** | 在 `cordis.patch.yml` 关掉 `ui-agent-preset` 及 `preset-standard/ptc/minimal/cordis` | ✅ 零选择器 | 首页无芯片、Settings 无「Agent 预设」且 `plugin-inventory` 也不再列编码模式 | **破坏老用户历史 `standard` 非空白会话恢复**（`agent-preset/not-found`），且 `bundle-composition.vendor.spec.mjs` 未加载 `web-app/presets/*.patch.yml` 会触发校验调整；省 4 棵 preset 树但兼容性代价偏高 | **备选（不作默认首选）** |
| **D. 零选择器架构（禁用 `ui-agent-preset` + 三处极小收口）** | Host 11 个 preset 全量原生注册不动；`cordis.patch.yml` 禁用 `ui-agent-preset`；客户端补 3 处极小边界收口（见 §4） | ✅ **彻底零选择器** | **Hero 仅剩工作区 + 偏好；Settings 移除「Agent 预设」；顶栏正常会话零冗余标签** | **零改 `vendor/dsh/`**、零新 RPC、零新持久化、零红区接缝；总代码仅 ~60–80 行；兼容全部历史会话与内部子代理 | **推荐（当下最优）** |
| **E. 上游 DSH 原生演进（长期终态）** | 上游给 `agent-preset` 加 `visibility: 'user' \| 'internal'`，且 `ui-agent-preset` 在可见用户入口 `<= 1` 时自动隐藏 Hero 芯片与默认切换 | ✅ 原生零选择器 | 原生达成路线 D 全部效果 | 需上游改版升级 pin | **长期退役条件** |

**为什么路线 D 与本仓既定架构完全同构**：
本仓 [cordis.patch.yml](../../../../packages/deep-research-pack/cordis.patch.yml)（L11–L36） 已经通过 `disabled: true` 精确关掉了 6 个非研究出厂 UI 插件（`ui-trajectory`、`ui-sidebar-terminal`、`ui-schedule`、`entry-customization`、`ui-plugin-manager`、`ui-sidebar`），并由 [bundle-composition.vendor.spec.mjs](../../../../tests/vendor/bundle-composition.vendor.spec.mjs)（L39–L52） 的 `SURFACE_HIDDEN` 守住 Loader 第一类语义。禁用 `ui-agent-preset` 是同一套原生机制的自然延续，而且因为本仓**只有 `lead` 一个用户入口**，连替代芯片都不需要挂载。

---

## 4. 路线 D（零选择器架构）详细设计蓝图

### 4.1 原生保留 vs 本包极小增量

| 层面 | 归属 | 动作与细节 |
|---|---|---|
| Host `AgentPresetRegistry` + 7 个包内 preset + 4 个出厂 preset | **DSH 原生（零改动）** | 保持全部注册不动，`default: lead` 不动，`subagent` 与历史会话恢复 100% 原生工作 |
| Hero 芯片 / Settings「Agent 预设」页 / 顶栏默认标签 / `reconcileCodingTools` | **DSH 配置裁剪** | `packages/deep-research-pack/cordis.patch.yml` 增加 `- id: ui-agent-preset` + `disabled: true` |
| **收口 1：字典防漏**（~15 行） | **本包 `src/client/`** | 在 `research-client` 的 `scoped.effect` 注册 `'settings.agentPreset'` 的 8 条 zh/en 兜底词条（`preset{Standard,Ptc,Minimal,Cordis}{Name,Description}`），保证 `ui-settings-plugin-inventory` 永不出现裸 key |
| **收口 2：脏 `selectedDefault` 自愈**（~25 行） | **本包 `src/client/`** | 订阅 `configForms.get('agent-preset-registry')`：仅当 `status === 'ready' && writable && value?.selectedDefault !== undefined && value.selectedDefault !== 'lead'` 时，调 `remote.settings.update('agent-preset-registry', { selectedDefault: 'lead' }, revision)` 校正；**全新安装用户（`selectedDefault === undefined`）零写入** |
| **收口 3：异常态只读顶栏提示**（~30 行，可选） | **本包 `src/client/`** | 在 `conversation.session.header.actions`（`order: -10`）注册极薄组件：当当前会话的 `agentPreset === undefined \|\| agentPreset === 'lead'` 时返回 `null`（把顶栏完全留给 `ResearchHeaderPill`）；**仅当历史遗留或异常会话运行在非 `lead`（如 `standard`/`scout`）时显示只读角色标** |

### 4.2 为什么「收口 2（脏 `selectedDefault` 自愈）」不可省略

检查 `vendor/dsh/packages/client/ui-conversation/src/client/apply.ts:364` 与 `ConversationContent.tsx:126`：
- 当用户在空白会话 Hero 点击左侧 `WorkspaceChip` 切换工作区时，调用的是 `ui-conversation` 注入的 `selectWorkspace(workspaceId)` → `workspaceNavigation.openWorkspace(workspaceId, beforeOpen)`（**未传 `{ agentPreset: 'lead' }`**）。
- 此时 `ui-workspace` 向 Host 请求 `session/create`，Host 按 `AgentPresetRegistry.defaultId`（即 `selectedDefault ?? config.default`）分配预设。
- 如果用户机器的 `$DSH_HOME` 里残存着升级前写入的 `selectedDefault: 'standard'`（或之前关闭 Coding Tools 时被 `reconcileCodingTools()` 偷偷写成的 `'standard'`），仅靠禁用 `ui-agent-preset` 会让用户**静默切进 `standard` 编码助手而界面上没有任何提示**。
- 加上收口 2 的幂等自愈后，`selectedDefault` 只要曾偏离 `'lead'` 就会在客户端挂载/连接重置时自动回到 `'lead'`，彻底闭环。

### 4.3 明确不做的事（边界清晰）

- **不重造 `AgentPresetSeat` / `AgentPresetSection`**：不新增任何下拉菜单、不维护预设分组配置表、不新增 Host RPC。
- **不以 CSS `display: none` 隐藏芯片或设置页**：严守 [client-ui.md §2.0](../../../../docs/contracts/client-ui.md) 白名单铁律，走 Loader 第一类语义 `disabled: true`。
- **不篡改 `HeroResearchOptions` 职责**：右侧「自动托管 · 偏好」仍只管研究方法库 / 研究透镜 / 研究工作台，不塞入无意义的「角色切换」。

---

## 5. 全入口与消费者影响矩阵（Decision Table）

| 入口 / 消费者 | 当前行为（存在问题） | 路线 D 落地后行为 | 是否需要改动代码 |
|---|---|---|---|
| **空白首屏 Hero 行** | `WorkspaceChip` + `AgentPresetSeat`（11 项混排）+ `HeroResearchOptions`，390px 窄屏挤压换行 | 仅 `WorkspaceChip`（左）+ `HeroResearchOptions`（右），空槽静默退场，零认知负担 | 禁用 `ui-agent-preset` 自动生效 |
| **点击 `WorkspaceChip` 切工作区** | 依赖 Host `defaultId`，若 `selectedDefault` 脏则落入非 `lead` | 收口 2 保证 `selectedDefault` 为空或 `'lead'`，100% 创建/复用 `lead` 会话 | 收口 2（~25 行） |
| **左侧栏「新研究」/ 快捷键 `session.new`** | `buildStartResearchOptions` 显式传 `agentPreset: 'lead'` | 保持显式传 `agentPreset: 'lead'`，行为不变 | 无需改动 |
| **启动工作区恢复（Host & Client）** | `src/startup/index.ts:94` 与 `workspace-boot.ts:84,104` 显式传 `'lead'` | 保持不变 | 无需改动 |
| **方法库「方法编辑」Portal** | `coach-sessions.ts:143` 显式 `create({ agentPreset: 'method-editor' })` | Host 注册仍在，portal 照常运行；且不会再泄漏进下拉菜单 | 无需改动 |
| **Lead 派发 `subagent` / Team** | `subagent(agent_preset=scout\|analyst\|critic\|research-worker\|research-wave)` | Host 注册仍在，`tool-subagent` 校验通过，全链路不变 | 无需改动 |
| **历史非 Lead 会话打开 / 转为研究** | 顶栏显示原 preset；「转为研究」由 `BUG-562` 防御另起 Lead 会话 | Host 仍可挂载历史会话；收口 3 在顶栏仅对非 `lead` 会话给只读提示 | 收口 3（~30 行，可选） |
| **Settings 页** | 展示「Agent 预设」整页（含 `cordis` 创造模式后门与「设为默认」） | 「Agent 预设」页消失；`plugin-inventory` 页顶部预设列表经收口 1 正常显示双语名 | 收口 1（~15 行） |
| **冒烟与回归套件** | `preset.e2e` / `l4-lite` / `snapshot-replay` / `client-load.entry` 均通过 Host RPC `session/create` 指定角色；`bundle-composition.vendor.spec.mjs` 断言 `SURFACE_HIDDEN` | Host RPC 与 `agentPresets/list` 零变化，上述测试全数兼容；`SURFACE_HIDDEN` 新增 `'ui-agent-preset'`，并可在 `client-load.entry` 补断言 Hero 无预设芯片 | 更新 `SURFACE_HIDDEN` + 增补浏览器断言 |

---

## 6. 落地计划、先红后绿验证与待拍板项

> **本轮调研未修改任何代码、配置或合同文档**；若用户拍板确认，建议按以下最小闭环立卡/实施：

### 6.1 拟改动文件面与先红后绿验证设计

1. **配置与组合守卫**：
   - `packages/deep-research-pack/cordis.patch.yml`：新增 `- id: ui-agent-preset` + `disabled: true`。
   - `tests/vendor/bundle-composition.vendor.spec.mjs`：`SURFACE_HIDDEN` 新增 `'ui-agent-preset'`（先红后绿：未加 patch 行前该测试必红，加上即绿）。
   - `docs/contracts/client-ui.md` §2.0 出厂面契约表登记 `ui-agent-preset | 关` 与理由。
2. **三处极小客户端收口**（`packages/deep-research-pack/src/client/`）：
   - 在 `index.ts`（或拆薄 helper）注册 `'settings.agentPreset'` 8 条双语字典兜底、挂接 `selectedDefault` 自愈 effect、按用户口径决定是否注册异常态只读顶栏徽标；全部严格遵守 `scoped.effect` 与 `keys.ts` 单源约束。
   - 新增 keyless 单测（覆盖：脏 `selectedDefault === 'standard'` 自动写回 `'lead'`、未设置 `undefined` 不写入、异常态徽标在 `lead` 时返回 `null` 而 `standard`/`scout` 时显示可读标签）。
3. **真浏览器 E2E 验证（`checks/smoke/client-load.entry.mjs`）**：
   - 断言空白会话 Hero 行内**不存在** `AgentPresetSeat` 下拉按钮（`[data-slot="conversation.hero.agentPreset"]` 为空）；
   - 断言 `390px` 窄视口下 `.heroWorkspaceRow` 内 `WorkspaceChip` 与 `HeroResearchOptions` 均可见且不互相裁切；
   - 断言 Settings 侧栏**不存在**「Agent 预设」页签，且「内置插件 → 全部」无未翻译的 `preset*Name` 裸 key。

### 6.2 需用户拍板的 3 项产品口径

1. **首页是否采用彻底「零选择器」（不保留 `standard` 通用助手退路）？**
   - **推荐**：彻底「零选择器」。本仓定位于垂直深研工作台，保留 `standard` 入口既容易让用户误入通用编码对话，又会让 `BUG-545/642` 的交互复杂度继续存在；若用户确实需要通用编码助手，应使用标准 DSH profile。
2. **历史非 Lead 会话顶栏是否保留「仅异常态可见」的只读提示徽标？**
   - **推荐**：保留（正常 `lead` 会话不渲染，仅对 `standard` / `scout` / `analyst` / `critic` 等历史遗留会话在顶栏显示轻提示，方便用户理解为何该会话行为不同并配合左侧栏「转为研究」引导）。
3. **4 个出厂编码 preset（`standard/ptc/minimal/cordis`）是留在 Host 注册表（路线 D），还是在 `cordis.patch.yml` 同步 `disabled: true`（路线 C）？**
   - **推荐**：留在 Host 注册表（路线 D）。保留零成本兼容性（老用户的历史 `standard` 会话打开不会报 `agent-preset/not-found`），只需 8 条极薄兜底字典即可保证 `plugin-inventory` 显示正常。

> **相邻观察（本轮只记录、不混入本次决策）**：Settings → General 里的「Coding Tools / 开发者工具」开关（`ui-settings-general`）与「内置插件 → 全部」列表页（`ui-settings-plugin-inventory`）是否也应纳入深研产品面减法，属独立议题，可在后续按需另开讨论。

---

## 7. 什么会改变本结论

1. **业务出现第二个需要独立工具面的入口角色**：如果未来深研产品新增了一个与 `lead` 工具面/交互契约不同的用户入口角色（而不仅是 `research-defaults` 的深度/篇幅/来源参数差异），应从本方案平滑演进为 `company-pack` 同款的白名单下拉选择器（此时禁用 `ui-agent-preset` 的投资可直接复用）。
2. **上游 `vendor/dsh` 原生支持单入口静默折叠与内部预设可见性**：若未来新 tag 为 `agent-preset` 增加 `visibility: 'internal'`，且 `ui-agent-preset` 在可见用户入口 `<= 1` 时自动隐藏 Hero 芯片、Settings 默认切换与普通会话顶栏标签，则升级 pin 后可完整退役本方案的 `disabled: true` 与三处边界收口。
