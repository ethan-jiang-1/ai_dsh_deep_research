---
topic: DSH 0.2.1-rc.5 到 0.2.2-rc.5 证据级深度风险评估（v2 深挖版）
intent: 通过全量 101 篇指南分诊、32 组依赖符号审计、5 组 DOM 锚点核对及构建链/运行态源码 diff，穷举升级真障碍与隐蔽坑，支撑拍板。
---

# DSH `0.2.1` → `0.2.2` 证据级深度风险评估（v2 深挖版 · 2026-12-06）

> **本版与初版差异**：二轮以**对抗式审视（「主动尝试推翻乐观假设」）**重新做了一遍底层源码级深挖——跑完了全部 **101 篇新增 `upgrade-guide`** 的全量枚举分诊、对 `packages/deep-research-pack/src/` 全部 **32 组 `@deepseek-ai/*` 导入**做了符号级存在性核验、对 `styles.ts` 全部 **5 组 DOM 覆盖选择器**做了 `0.2.2` TSX 源码逐行比对、对 `vendor-build.sh` / `pnpm-workspace.yaml` / `tsdown.config.ts` / `workflow-ptc` / `tool-goal` / `tool-ask-user` / `tool-present` / `session-controller` / `agent-team` 做了真实 `diff`。**二轮新揪出 5 类初版漏掉的高危隐蔽坑**（见第三节 #1、#2、#4、#5、#6），同时把真正安全的区域从「猜测安全」变成「源码实证安全」。**全程未修改 `vendor/dsh/`。**

---

## 一、三个已定核心判断（给拍板者的底线结论）

1. **是否需要立刻升级全局 DSH 到 `0.2.2` 以提高本仓判断精度？→ 不需要。**
   - 本仓通过 [AGENTS.md](../../../../AGENTS.md) 与 [tools/env.sh](../../../../tools/env.sh) 做了代码面 + 数据面双隔离：机制只认 `vendor/dsh/`（评估当时钉在 `0.2.1-rc.5`），运行态只认 `runtime/harness-home/`，不读也不用全局 `which dsh`（`/Users/bowhead/.nvm/versions/node/v24.23.0/bin/dsh`）与 `~/.dsh`。
   - 本机 `/Users/bowhead/deepseek-harness` 的 `packages/` 与 `apps/` 经 `git diff` 实测与 `0.2.2-rc.5` tag 零差异，所有源码级核验已直接对齐真 `0.2.2-rc.5`。
   - 实查 `~/.dsh/profiles/`：内含 `web`（6 个第三方插件）、`deckline`（`dsh-plugin-deck-studio`）、`headless`、`sdk`，**未装 `dsh-deep-research-pack`**（且此刻 PID 15216 的全局 `dsh web --no-open` 在跑）。全局何时升级完全按你日用环境和 `./dsh-upgrade-0.2.2.sh --dry-run` 结果独立决定；本仓只有在完成改造、打出新版 `.tgz` 要做「全局用户态终验安装」时才需要全局 `0.2.2`。

2. **升级后能否兼顾 `0.2.1`？→ 不能，是严格单向切线。**
   - 包名（`experimental-` 删除与 `agent-team-profile` 退役）、YAML 组合（`agent-team` 覆写与 `tool-subagent-control` 装配）、工具/Prompt 协议（`spawn_teammate` → `subagent`、`target` → `agent`、`owner: "unowned"` → `unowned: true`、`wait_agent` 语义反转）、Host/Client API（`DeepSeekFetchApiOptions`、`sessionProjections` 句柄、`rootOf`、`subagentCatalog`）与 Node `>= 24.9.0` 全部互斥。
   - **三道硬闸门保证「低于 `0.2.2-rc.5` 不允许装」**：① DSH `plugin-manager` 安装时按 `engines.dsh`（`semver.satisfies(..., { includePrerelease: true })`）以 `incompatible-version` 硬拒；② `app-boot` 启动时自动禁用不兼容插件；③ 本仓 [checks/verify/gates/b-pack.mjs](../../../../checks/verify/gates/b-pack.mjs) `pack-bundle-compat` 强制 `package.json` 的双端点 `engines.dsh` 与 5 份人类文档及 `tools/release/product-manual.md` 的 `{{dshEngine}}` 逐字一致。建议新包切 **`0.4.0`**，旧版 **`0.3.x`** 冻结留给 `0.2.1` 用户。

3. **总体难度定性：无无解死胡同，但绝非轻改——属「中等偏高复杂度、10 项显性+隐蔽坑、预计 4 阶段受控推进」的中型迁移。**
   - 初版只看到最显眼的 4 块（Agent Teams 合流、`fetch-fallback`、`sessionProjections`、台账/快照）；**二轮深挖又额外揪出 5 类如果没提前看到就会在第一天直接卡死或上线后静默变坏的深层坑**（构建链 `vendor-build.sh`、`pnpm-workspace.yaml` 硬钉 `pi-ai@1.1.0`、`defaultEnabled` 污染 `method-editor`、`tool-agent-team` 全树透传 vs `tool-subagent-control` 逐 preset 装配、4 个纯事件折叠/兜底模块的静默 UX 退化）。
   - 同时，**最大的担心点（V5.5 UI 收窄面与前端大重构）经源码实测全数排除**：22 条 `cordis.patch.yml` 干跑 0 跳过、31/32 组 `@deepseek-ai/*` 导入符号完整、5 组 CSS/DOM 覆盖锚点 100% 未变、`goal`/`ask-user`/`present`/`workflow-ptc` 核心研究基建 100% 兼容。

---

## 二、全量量化摸底（用数字而非感觉说话）

### 1. 全部 101 篇新增 `upgrade-guide` 穷尽分诊（`0.2.1-rc.5` 44 篇 → `0.2.2-rc.5` 145 篇）

| 分类 | 篇数 | 精确覆盖项与对本仓影响 |
|---|---|---|
| **直接命中本仓（必改 / 必核设计）** | **21 篇** | `node-24`、`agent-team-subagents`、`session-team-mode`、`team-mode-menu`、`team-projection`、`inbox-only-agent-wait`、`subagent-names`、`subagent-interrupt-default`、`subagent-control-tools`、`subagent-activation-options`、`subagent-service-methods`、`subagent-runtime-ownership`、`subagent-explicit-reasoning`、`independent-session-forks`、`session-projection-handles`、`projection-snapshot-scope`、`web-search-credential-modes`、`web-search-billing`、`web-search-default-provider`、`web-search-deepseek-model-default`、`web-fetch-private-destinations`、`fs-observation-policy-default-off`、`deepseek-refusal-code`、`runtime-context-reminders`、`pi-ai-model-catalog`（注：合并相关篇共 21–25 篇核心必审） |
| **边缘观察 / 门禁与测试夹具面** | **8 篇** | `dsh-doc-skill`（触发 `align-ledger` 10 条旧路径改名）、`session-follow-activation`（核验 `watchCoach` / `session-follow`）、`session-append-overloads`（核验单测 mock）、`context-menu-services` & `context-menu-target`（上游保留旧 Slot 桥，列后续技术债）、`css-anchored-menus`（实证本仓 4 处 `<Menu>` 全用 `anchor`+`portal` 安全）、`agent-instructions-chain-budgets`（`maxBytes` 变双链分别计数）、`office-kit-package`（仅 `docs/guides/dsh-showcase.md` 示例命令） |
| **明确 N/A（本仓零消费）** | **72 篇** | CUA（10 篇）、Forge & Worktree（7 篇）、Schedule（2 篇）、Account（2 篇）、Office 操作/资产（2 篇）、Terminal（2 篇）、Sandbox 错误类（1 篇）、Auto Review（2 篇）、SDK / Headless / Desktop 渠道（6 篇）、`conditional-tools` / `tool-executor-plugins` / `ptc-*` / `llm-error-builtin-codes` / `llm-request-purpose-declarations` / `attachment-*` / `approval-*` / `cordis-loader-entry-trees` / `cordis-timer-wrappers` / `official-bundle-lists` / `plugin-update-method` / `plugin-manager-view-fields` / `built-in-japanese` / `model-badge-package-removal` / `chat-process-activity-context` / `file-drag-callbacks` / `web-file-downloads` / `session-header-menu` / `window-drag-regions` / `webserver-index-peer` / `session-store-writes` / `session-model-selection` / `model-switch-compaction` / `model-listing-refresh` / `projection-event-frames` / `projection-released-checkpoint` / `pi-ai-default-capacities` / `pi-ai-protocol-replay` / `pi-ai-request-image-count` / `subagent-user-controls` / `web-search-defaults` 等 |

### 2. 四项自动化底层审计实测结果

1. **全仓 `packages/deep-research-pack/src/` 32 组 `@deepseek-ai/*` 导入符号审计**：
   - **31 / 32 组**：包名、子路径 `exports` 与导入的每一个符号名在 `0.2.2-rc.5` 源码中 **100% 存在**。
   - **1 / 32 组缺失**：`@deepseek-ai/dsh-experimental-agent-team/client`（改名为 `@deepseek-ai/dsh-agent-team/client`，且删除 `TeamMemberProjection`）。
   - **1 / 32 组同名但类型字段破坏**：`@deepseek-ai/dsh-web-deepseek-api` 的 `DeepSeekFetchApiOptions`（符号仍在，但内部字段从 `{ apiKeyEnv, baseURL, resolveApiKey }` 变为 `{ auth, guidance }`）。
2. **`cordis.patch.yml` 干跑组合实测（用真实 `0.2.2-rc.5` `applyEntryPatches` 叠加 `base → web-app → pack`）**：
   - 全部 22 条 `- id:` 收窄/覆写行：**`Skipped patches: 0 []`**。
   - `package-contract.spec.mjs` T8「replace 行不得丢键」对照 7 个被 replace 的行（`ui-chat`、`locale`、`agent-preset-registry`、`session-query-sqlite`、`llm-deepseek`、`web`、`permission`）：`0.2.2` 未向其中任何一行新增必重述 config 键（`web` 反而从 2 键缩为 1 键 `fetchProvider: http`，被我们 2 键完整覆盖）。
3. **5 组 CSS/DOM 宿主覆盖锚点（[src/client/styles.ts](../../../../packages/deep-research-pack/src/client/styles.ts)）源码逐行比对**：
   - `EmptyHero.tsx`（`blank-hero`）：仅改鼠标/指针事件，DOM 结构 `span.fishHitbox > [data-slot="conversation.hero.brand.mark"] + span` **未变**。
   - `ContextMeter.tsx`（`context-meter`）：`Tooltip > button[aria-haspopup="dialog"][aria-label={t('context.aria')}]` 与中英 `context.used` 词条 **未变**。
   - `QuestionComposer.tsx`（`question-card`）：`data-question-key={pending.key}` **未变**。
   - `ReasoningRow.tsx` / `ToolRow.tsx`（`method-coach`）：`data-preview` 与 `data-tool={toolName}` **未变**。
4. **上游补偿退出契约（[bundle-composition.vendor.spec.mjs](../../../../tests/vendor/bundle-composition.vendor.spec.mjs) ④）5 项前提源码比对**：
   - `shortcuts.register`、`ui-conversation` Hero 槽、`session-projection-cache`（`cachedSnapshot`/`coldSnapshot`）、`ui-settings-general`（`open-document`/`developer-tools`）、`context.used` 双语词条：**全部 5 项仍在位**。
5. **核心研究基建源码 diff（`0.2.1` vs `0.2.2`）**：
   - `tool-goal` / `goal-round-driver`：兼容且**正向改进**（`waitForTreeWork(agent)` 替代 `waitForChildren`，`disposed` 中止只 disarm 不破坏 active phase）。
   - `tool-ask-user`：`mode: timed`、`timeout: -1`、`answer_to_pending_question` **100% 兼容**。
   - `tool-present`：`deliverables/presented` 事件载荷 **100% 兼容**。
   - `workflow-ptc/src/host.ts`：仅内部适配 `startActivation` 参数铺平 + 新增 `script` 格式，本包 `research-wave` 与 `content/waves/lens-fanout.js` **零破坏**。

---

## 三、十大真障碍与隐蔽深坑（按爆发时机与破坏力排序）

> **标注说明**：带 **★ 二轮新挖出** 的 5 项，是初版仅看迁移摘要时**看不到**、但在真实升级第一天就会炸构建或上线后静默失效的深坑。

### 障碍 1（★ 二轮新挖出 · Day 1 构建必炸 P0）：`tools/build/vendor-build.sh` 与 `0.2.2` 新 Host 构建链错位

- **实证锚点**：
  - `0.2.2` `vendor/dsh/package.json:27` 把 `build:lib:host` 从 `tsc -b tsconfig.host.json && tsdown --env.DSH_BUILD_FACE host` 改写为：`tsx scripts/compile-referenced-projects.ts host-libraries && node --max-old-space-size=8192 ./node_modules/typescript/bin/tsc -p tsconfig.host.json && ...`。
  - `0.2.2` `vendor/dsh/tsdown.config.ts:3,34` 删除了 `typertPlugin`，替换为 **`decoratorPlugin()`**，并注明「先 source-only Typert 生成，再编译 Host 项目」。
  - 本仓 [tools/build/vendor-build.sh](../../../../tools/build/vendor-build.sh)（L43–68）与 [tools/build/vendor-typert-emit.mjs](../../../../tools/build/vendor-typert-emit.mjs) 仍按 `0.2.1` 顺序运行 `tsc -b tsconfig.host.json` → `vendor-typert-emit.mjs host` → `npx tsdown --env.DSH_BUILD_FACE host`。
- **风险与解药**：`WorkspaceTypertGenerator` 类本身在 `0.2.2` 仍在（仅补了 `typert.remote-client.d.ts.map` 校验），但 `vendor-build.sh` 必须在升 pin 第一步即按 `0.2.2` `compile-referenced-projects.ts` 实测并重写构建顺序（**甚至有可能直接复用上游 `tsx scripts/compile-referenced-projects.ts host-libraries`**，顺手消除历史自建补丁）。**这是升级 Day 1 的第一道拦路虎。**

### 障碍 2（★ 二轮新挖出 · Day 1 安装必炸 P0）：根 `pnpm-workspace.yaml` 硬钉 `pi-ai@1.1.0` 与补丁清单冲突

- **实证锚点**：
  - 本仓根 [pnpm-workspace.yaml](../../../../pnpm-workspace.yaml)（L35）硬钉了 `'@earendil-works/pi-ai': '1.1.0'`，而 `0.2.2` 已升至 **`1.3.0`** 并依赖 `patches/@earendil-works__pi-ai@1.3.0.patch`。
  - `0.2.2` `vendor/dsh/pnpm-workspace.yaml` 还新增 4 个 `patchedDependencies`（`@botiverse/oar@0.67.0`、`lexical@0.49.0`、`mdast-util-gfm-autolink-literal@2.0.1`、`micromark-extension-gfm-autolink-literal@2.1.0`）并升级 `libreoffice-kit` `0.1.5 → 0.2.3`（`vitest` 保持 `4.1.11` 不变）。
- **风险与解药**：不先同步根 `pnpm-workspace.yaml`，`pnpm install` 会把 `pi-ai` 强行降回 `1.1.0` 直接炸掉 `llm-pi-ai` 和 `bundle-composition.vendor.spec.mjs` ③！同时须按本仓惯例只镜像闭包实际命中的补丁，防止 `ERR_PNPM_UNUSED_PATCH`。

### 障碍 3（最大架构改造 · 贯穿 53+ 文件 P0）：Agent Teams 毕业转正并合流具名 `subagent` 树

- **实证锚点（Client 驾驶舱成员发现断层）**：
  - `TeamProjection.members` 与 `TeamMemberProjection` 已彻底删除（`TeamProjection` 仅剩 `{ enabled, tasks, failure? }`）。
  - 命中 5 处核心文件：[ResearchGraphTab.tsx](../../../../packages/deep-research-pack/src/client/ResearchGraphTab.tsx)（L12, L123）、[useStatusFeed.ts](../../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts)（L27, L106）、[StatusActivitySection.tsx](../../../../packages/deep-research-pack/src/client/research-status/StatusActivitySection.tsx)（L18, L37, L81）、[ResearchToolCard.tsx](../../../../packages/deep-research-pack/src/client/ResearchToolCard.tsx)（L20, L92）、[research-graph/types.ts](../../../../packages/deep-research-pack/src/client/research-graph/types.ts)（L11, L54）。
  - **改法**：改从 Lead 会话的 `subagentCatalog` 投影（`0.2.2` v3 条目携带 `name?: string` 与 `mode: 'continuable' | 'one-shot' | ...`）+ `useSessionStatus` 派生（参考本仓 [WorkerChips.tsx](../../../../packages/deep-research-pack/src/client/research-graph/WorkerChips.tsx) L23 现有实现），重新设计队员 vs 一次性 worker 的识别与状态点（不再有旧 `m.phase`）。
- **实证锚点（`wait_agent` 语义反转 + 工具参数改名，极高危静默死等坑）**：
  - `spawn_teammate` 删除，统一用 `subagent({ name?, description, prompt, agent_preset? })`。
  - `wait_agent` 不再被任务板变更唤醒、不再返回 `noProgress`，只等调用者自己的下一条 inbox 消息；指派/交接任务后必须显式 `send_message({ agent, message })`。
  - `send_message`/`interrupt_agent` 参数 `target`/`agent_id` → `agent`；`list_agents()` 无参数；`team_task_list` 过滤无主任务 `owner: "unowned"` → `unowned: true`；返回 `ownerId` → `owner`。
  - 须逐句重写 [lead.patch.yml](../../../../packages/deep-research-pack/presets/lead.patch.yml)、[team-assembly/SKILL.md](../../../../packages/deep-research-pack/presets/lead/skills/team-assembly/SKILL.md)、[research-planning/SKILL.md](../../../../packages/deep-research-pack/presets/lead/skills/research-planning/SKILL.md) 及 4 个角色预设 persona。

### 障碍 4（★ 二轮新挖出 · 架构污染 P0）：`agent-team.defaultEnabled: true` 会静默污染 `method-editor` 根会话

- **实证锚点**：直接读 `0.2.2` `packages/team/agent-team/src/index.ts:79-86`：
  - `defaultEnabled: true` 监听 `agent/created`，只要 `source === 'startup' && origin !== 'subagent'` 就自动持久化 `team/mode: { enabled: true }`——**完全不区分 `agentPreset`**！
  - 而本包的 `method-editor`（方法库编辑教练，由 `coach-sessions.ts` 创建）同样是普通根会话，打开 `defaultEnabled: true` 会把 `team_task_*` 工具与 `TEAM_POLICY` 强行注入方法编辑对话！
- **解药（非常干净）**：**不要**在 `cordis.patch.yml` 全局设 `agent-team.defaultEnabled: true`；改为由本包 Host 插件（如 `src/index.ts` 或 `src/startup/index.ts`）监听 `agent/created`，**仅当 `agentPreset === 'lead'` 且未保存过 `team/mode` 时调用公开 API `ctx.agentTeams.setEnabled(agent, true, signal)`**，精准隔离 `method-editor`。

### 障碍 5（★ 二轮新挖出 · 权限与装配重设计 P0）：`tool-agent-team` 透传全树 vs `tool-subagent-control` 逐 preset 装配

- **实证锚点**：
  - `tool-agent-team` 挂在 `dsh-base` Host 根，靠 `ctx.agentTeams.isEnabled(agent)` → `ctx.subagents.rootOf(agent)` 决定可见性 → 只要 Lead 开了 Team 模式，**Lead 下方所有后代（`scout`、`analyst`、`critic`、乃至一次性 `research-worker`、`research-wave`、`claim-verdict`）全部自动可见 `team_task_*` 与 `TEAM_POLICY`**！
  - 与此相反，`dsh-web-app` 把顶层 `tool-subagent-control` 设为 **`disabled: true`**（`web-app/cordis.patch.yml:589`），强制每个需要 `send_message` / `list_agents` / `wait_agent` / `interrupt_agent` 的 preset 在自己 `config.plugins` 里显式挂载。
  - 同时 [src/guards/index.ts](../../../../packages/deep-research-pack/src/guards/index.ts)（L106–116）依赖已删除的 `ctx.agentTeams.tryMembership()`，[src/guards/policy.ts](../../../../packages/deep-research-pack/src/guards/policy.ts)（L155–181）对非 Lead preset 一刀切禁 `team_task_*`——如果切换到 `subagent(agent_preset=scout|analyst|critic)` 派队友，旧守卫会直接拦死自己的队友！
- **解药（明确 6 角色权限矩阵）**：
  - `lead.patch.yml`：显式挂载 `tool-subagent-control`（`interrupt: true`）+ `tool-subagent`（`allowedAgentPresets` 含 `scout/analyst/critic/research-worker/research-wave`）。
  - `scout.patch.yml` / `analyst.patch.yml` / `critic.patch.yml`：若走「原生带 preset 派队友」路线，三者显式挂载 `tool-subagent-control`（`interrupt: false`）以支持 `send_message`/`list_agents`/`wait_agent`；同时 `guards/index.ts` 改用 `ctx.subagents.rootOf(agent)` 识别子代理身份，`guards/policy.ts` 放行 Lead 树内 `scout`/`analyst`/`critic`（或按任务板角色区分）使用 `team_task_*`，继续对 `research-worker` / `research-wave` / `method-editor` 禁止 `team_task_*` 与组队通道。

### 障碍 6（★ 二轮新挖出 · 静默 UX 退化 P1，编译零报错！）：4 个纯事件折叠与兜底模块硬编码了 `0.2.1` 协议

如果不改，**`tsc` 全绿、`pnpm verify` 全绿，但产品运行时四处悄悄变坏**：
1. [src/session-title-fallback.ts](../../../../packages/deep-research-pack/src/session-title-fallback.ts)（L67 & L133）：
   - `SYSTEM_TEXT_PREFIX_RE` 只过滤 `Team message from `，不认识 `0.2.2` 新消息署名 **`Agent <name> sent a message:`** → 会把队友回信当成会话标题！
   - `isResearchRunActiveInEvents` 只认 `spawn_teammate` / `present`，不认 `subagent`。
2. [src/lib/events/activity-fold.ts](../../../../packages/deep-research-pack/src/lib/events/activity-fold.ts)（L72）：只对 `spawn_teammate` 折叠 `👥 派出 …`；切到 `subagent` 后，状态页动态流丢失全部队员派发行。
3. [src/lib/events/tool-card.ts](../../../../packages/deep-research-pack/src/lib/events/tool-card.ts)（L96, L277–279）与 [keys.ts](../../../../packages/deep-research-pack/src/client/keys.ts)（L70）：靠 `toolName === 'spawn_teammate' ? 'teammate' : 'worker'` 区分卡片徽章；切到 `subagent` 后全部队友卡降级为「Worker」且跳转按钮失效。
4. [src/lib/events/stream-failure.ts](../../../../packages/deep-research-pack/src/lib/events/stream-failure.ts)（L9）：`STREAM_FAILURE_CODES` 仅含 `['MALFORMED_RESPONSE']`；`0.2.2-rc.3` 将 DeepSeek 内容拒答拆出为 **`CONTENT_REFUSED`**（不该在 `llm-deepseek` 中无脑重试 5 次，但应在状态页作为显性流失败展示）。

### 障碍 7（Host 编译必断 P0）：`fetch-fallback`（D31）对接 `DeepSeekFetchApiProvider` 签名重构

- **实证锚点**：[src/fetch-fallback/index.ts](../../../../packages/deep-research-pack/src/fetch-fallback/index.ts)（L59–63）传 `{ apiKeyEnv, baseURL, resolveApiKey }`，而 `0.2.2` `packages/web/web-deepseek-api/src/fetch.ts:15-21` 改为 `{ auth: DeepSeekWebAuth; guidance: DeepSeekWebGuidance }`。
- **补充实证**：已核对 `0.2.2` `packages/web/web-fetch-http/src/`，`WEB_BLOCKED_URL` 与 `WEB_REDIRECT_BLOCKED` 两个错误码仍然保留（仅不再拦截私网/内网 IP），故 `src/fetch-fallback/policy.ts` 安全码集合依然有效，仅需核对是否有机测假设本地腿拦截 `127.0.0.1`/私网 IP。

### 障碍 8（Host 必改 P1）：`SessionProjectionRegistry.register()` 异步句柄化与 `stateOf()` 废弃

- **实证锚点**：
  - [src/method-library-tool.ts](../../../../packages/deep-research-pack/src/method-library-tool.ts)（L60, L96, L175, L239）：须改为 `async apply(ctx)` + `const handle = await ctx.sessionProjections.register(...)` + `handle.stateOf(session)`。
  - [src/index.ts](../../../../packages/deep-research-pack/src/index.ts)（L370–375）：`scoped.effect(() => scoped.sessionProjections.register(...))` 须适配 `Promise<ProjectionHandle<S>>` 返回类型与显式释放。
  - [src/guards/index.ts](../../../../packages/deep-research-pack/src/guards/index.ts)（L109）与 [src/content/index.ts](../../../../packages/deep-research-pack/src/content/index.ts)（L74）：`proj?.stateOf?.(agent.session, 'agentPreset')` 改用 `ctx.agentPresets.presetForSession(session)`。

### 障碍 9（安装链 / Doctor / 冒烟去 `agent-team-profile` 化 P1，工作量分散但净减负）

- **实证锚点**：
  - [scripts/doctor.mjs](../../../../packages/deep-research-pack/scripts/doctor.mjs)（L111–117）把 `bundles.includes(TEAM_LAYER)` 判为**硬 FAIL（退出码 1）**；不改则 `0.2.2` 上跑 doctor 必挂。
  - [scripts/lib/team-layer.mjs](../../../../packages/deep-research-pack/scripts/lib/team-layer.mjs)、[tools/channel/boot-run-body.sh](../../../../tools/channel/boot-run-body.sh)（L219–239）、[checks/lib/shared/profile-health.mjs](../../../../checks/lib/shared/profile-health.mjs)、[tools/release/product-manual.md](../../../../tools/release/product-manual.md)、`_dist/安装手册.md`、中英 README、`tests/checks/repo/install-copies.test.mjs` 与 8 个 `checks/smoke/*.mjs`（尤其 [client-load.entry.mjs](../../../../checks/smoke/client-load.entry.mjs) L156 硬编码了 `0.2.2` 会直接抛 `TEAM_INVALID_CONFIG` 的 `maxMembers`/`maxMessageBytes`/`disposalTimeoutMs`）。

### 障碍 10（流程门禁与真模型重录时间块 P1 — 不可跳过）

1. **`align-ledger` 门禁重审**：[alignment-ledger.json](../../../../docs/reference/alignment-ledger.json) 中 10 条 `.agents/skills/dsh-doc/*` 改名为 `dsh-doc-writing`，另须登记 `0.2.2` 新增的 **7 个 `upgrade-guide` 版本目录（101 篇）**及新增 `AGENTS.md`/`SKILL.md`/`docs/*.md`，同步更新 `discipline-matrix.md`。
2. **`snapshots/` 真模型重录**：`exit_plan_mode` 默认隐藏 + `<system-reminder>` 包裹 + `subagent` 文本格式变化必导致 `snapshot-replay` headers 面真红，须用真 `DEEPSEEK_API_KEY` 重录 `research-face`（严禁降档凑绿）。
3. **机械必改收尾**：四处钉身份（`.gitmodules` / `AGENTS.md` / `d-vendor.mjs` / `packages/deep-research-pack/package.json` 的 `engines.node >=24.9.0`、`engines.dsh` 与 30+ `peerDependencies`）+ 根 `package.json:47-49` + `checks/lib/repo/pack-deps.mjs:93` + `docs/guides/dsh-showcase.md:53`（`office-to-pdf` → `office-kit`）。

---

## 四、关键方案取舍与 Decision Table（备选与否决）

| 决策议题 | 推荐方案 | 备选方案 | 为何不选备选（实证理由） |
|---|---|---|---|
| **A. 队友是否改用 `subagent(agent_preset=scout\|analyst\|critic)`** | **直接借 0.2.2 红利切到原生 preset 队友**（`scout`/`analyst`/`critic` 挂载 `tool-subagent-control` 且 `interrupt: false`） | 最小等价迁移：仍让队友继承 Lead preset、继续手动 `read` 角色 skill | `0.2.2` 已把 `spawn_teammate` 彻底删掉，无论如何都要重写 Lead persona、`team-assembly`、`guards` 和工具卡；与其花同样代价保留「队友无角色 skill + 靠守卫堵 Lead 工具」的历史脏补偿，不如一步到位享受原生角色隔离 |
| **B. 如何默认开启 Lead Team 模式** | **包内 Host 插件监听 `agent/created`，仅对 `agentPreset === 'lead'` 调 `ctx.agentTeams.setEnabled(agent, true, signal)`** | 在 `cordis.patch.yml` 全局设 `agent-team.defaultEnabled: true` | 源码实证 `defaultEnabled: true` 不区分 preset，会把 `method-editor` 根会话也强行开 Team 模式并注入 4 个 `team_task_*` 工具 |
| **C. 右键菜单旧 Slot 是否同轮迁至 `ctx.contextMenus`** | **本轮保留旧 Slot 桥接，不扩面**（单独立项后续迁移） | 升级同轮一起重写 `ResearchSessionOpenFinalMenuItem` 与 `ResearchTabMenuItem` | 源码实证 `0.2.2` `ui-workspace` 与 `ui-sidebar-right` 均保留了完整兼容桥；同轮硬加无关 UI 重写只会放大回归面 |
| **D. `engines.dsh` 上界策略** | **按用户风险偏好二选一**：严封 `>=0.2.2-rc.5 <=0.2.2-rc.5`（本仓一贯保守口径）或 `>=0.2.2-rc.5 <0.3.0`（放行未来 `0.2.2` 正式版） | 只写单端点 `>=0.2.2-rc.5` | 违反本仓 `pack-bundle-compat` 双端点门禁（`b-pack.mjs:98`），且无上界无法挡住未来 `0.3.0` 破坏性大版本 |
| **E. `fs-observation-policy`（0.2.2 默认关闭）** | **显式拍板**：建议在 `cordis.patch.yml` 设 `disabled: false` 保留「先读后写」护栏（研究多队员并发写同一 bundle，防盲写覆写 `plan.md`/`findings.md`） | 跟随上游默认关闭 | 多队员并行写入共享研究目录时，关闭观测策略会让过期副本静默覆盖最新写入（若用户更看重减少模型工具报错，也可接受默认关并清相关断言） |
| **F. `ui-agent-team` 模型菜单开关** | **显式拍板**：新 Lead 会话自动开启后，建议隐藏模型菜单 Team 开关或保持只读（避免非专业用户误关导致任务板消失） | 保留上游模型菜单开关可见 | 与本仓 V5.5 禁用 `ui-goal`/`ui-permission` 同理：保护研究引擎状态机不被误操作击穿（需实测确认禁用 `ui-agent-team` 是否同时藏掉 Subagents 面板下方任务板，若会则仅收窄菜单项而非整行禁用） |

---

## 五、分期落地与验证计划（Pilot / Execution Plan）

按 [bumping-vendor-pin](../../../../.agents/skills/bumping-vendor-pin/SKILL.md) 拆为 **4 个可检查点阶段**，每一阶段都有明确红→绿验收门，绝不一口气糊成大黑盒：

1. **阶段 1 · 底座升 pin + 依赖/构建链打通（Day 1 最大未知数先排雷）**
   - 同步四处钉身份 + `vendor/dsh` 切官方 `0.2.2-rc.5` + 对齐根 `pnpm-workspace.yaml`（`pi-ai@1.3.0` + 补丁清单）。
   - 适配 `tools/build/vendor-build.sh`（对齐 `0.2.2` `compile-referenced-projects.ts` / `decoratorPlugin`），跑通 `pnpm install && bash tools/build/vendor-build.sh --clean`。
   - **出站判据**：`vendor-build.sh --clean` 退出 0，workspace 全包主入口断言全过。
2. **阶段 2 · Host & Client 编译清零 + Agent Teams 合流改造**
   - 修齐 Host 硬断口：`fetch-fallback`（`DeepSeekFetchApiOptions`）、`method-library-tool`/`src/index.ts`/`content`/`guards`（异步投影句柄 + `presetForSession` + `rootOf` + 仅 Lead 自动开 Team 模式）。
   - 重写 Client 成员发现（`subagentCatalog` + `useSessionStatus` 替代 `team.members`）与 4 个事件/标题兜底模块（`session-title-fallback`、`activity-fold`、`tool-card`、`stream-failure`）。
   - 更新 `cordis.patch.yml`、`lead/scout/analyst/critic` 预设装配（补 `tool-subagent-control`）、`team-assembly` & `research-planning` skills。
   - **出站判据**：`pnpm typecheck && pnpm test && pnpm lint` 全绿，`client-load.entry` 绿（含 `COCKPIT_HOST_OVERRIDE_SELECTORS` 实机 DOM 命中验证）。
3. **阶段 3 · 安装链去 `agent-team-profile` + 门禁与 101 篇台账收齐**
   - 清理 `doctor.mjs` / `team-layer.mjs` / `boot-run-body.sh` / 8 个 `checks/smoke/*.mjs` / 手册与 README。
   - 更新 `alignment-ledger.json`（修复 10 条 `dsh-doc` 改名 + 登记 7 个新 `upgrade-guide` 目录与新增结构源）与 `discipline-matrix.md`。
   - **出站判据**：`pnpm verify && pnpm test && pnpm release:check` 100% 绿。
4. **阶段 4 · 真模型重录、端到端研究验收与毕业**
   - 删旧重建 `runtime/harness-home` `deep-research` profile，跑通 L1 + L2 + `client-load.entry` + L4-lite（重点实测一次 Lead → `subagent` 队友 → `team_task_*` + `send_message` + `wait_agent` 闭环，以及 `method-editor` 零 Team 污染、`watchCoach` 冷启动首帧）。
   - 重录 `snapshots/`（`research-face`）。
   - 打包 `0.4.0` `.tgz`；如需验证真实用户安装体验，此时同步升级全局 DSH 至 `0.2.2-rc.5` 做端到端安装测试。
   - 落毕业 Note 到 `notes/implemented/`（与本调研目录归档同收尾）。

---

## 六、什么会改变本文结论（失效条件）

以下任一事件发生时，须重新复核本评估：
1. **DSH 上游发布正式 `0.2.2`（或 `0.2.2-rc.6+`）**且在 `agent-team`、`subagent` 或 `web-deepseek-api` 上再引入破坏性改动。
2. **阶段 1 实跑 `vendor-build.sh --clean` 时发现 `0.2.2` 的双层安装类型偏差扩大**（例如聚合 `tsconfig.client.json` 或 `compile-referenced-projects.ts` 在本仓双层 `node_modules` 布局下报错无法绕过），则需将「单层安装重构（`_backlog/triggers.md` 登记项）」提前纳入本次范围，工作量会再上一个台阶。
3. **用户需要近期继续向停留在 `0.2.1` 的用户交付新功能**——此时应暂缓升 `vendor/dsh`，先在 `0.3.x` 完成交付后再切 `0.4.0`。
4. **实测确认禁用 `ui-agent-team` 会连带隐藏任务板**——若用户仍希望在 Subagents 面板看到原生任务板，则不能整行禁用 `ui-agent-team`，需调整模型菜单开关的收口方案。
