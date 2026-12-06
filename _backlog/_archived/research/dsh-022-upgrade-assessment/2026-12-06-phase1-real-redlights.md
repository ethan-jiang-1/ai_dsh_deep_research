---
topic: 阶段 1 底座升 pin（0.2.2-rc.5）实跑红灯账本与下一步评估
intent: 记录 feat/upgrade-dsh-0.2.2 分支在不改业务代码前提下的真实构建、typecheck、test 与 verify 全量结果，为阶段 2 改造提供零猜测清单。
---

# 阶段 1 实跑红灯账本与二轮精准评估（2026-12-06）

> **分支现场**：`feat/upgrade-dsh-0.2.2`（`master` 保持 `0.2.1-rc.5` / `0.3.10` 零污染）；`vendor/dsh` 已干净切至官方 tag `0.2.2-rc.5`（short SHA `9c2670d3bc`，`git -C vendor/dsh status --porcelain` 为 0 行）。
> **本阶段仅动了 4 处底座配置**：`pnpm-workspace.yaml`（`pi-ai@1.3.0` 与 6 条匹配补丁）、[tools/build/vendor-build.sh](../../../../tools/build/vendor-build.sh)（对齐 `0.2.2` `generate-typert.ts` + `compile-referenced-projects.ts`）、根 [package.json](../../../../package.json) 与包 [package.json](../../../../packages/deep-research-pack/package.json) 的 4 条 `workspace:*` 改名依赖。**未改动任何一行业务代码或预设。**

---

## 一、总盘实测结果（比静态预期更乐观！）

| 检验套 | 总量 | 实测通过 | 实测失败 | 结论 |
|---|---:|---:|---:|---|
| **`pnpm install`（vendor + 根仓）** | 396 workspace 包 | 全过 | **0** | 全部 6 个 patch 精准命中，零解析错误 |
| **`bash tools/build/vendor-build.sh --clean`** | 396 包 + `apps/web/dist` + `system.node` | **全过** | **0** | **最大未知数已消除！** 改用 `0.2.2` 官方 `generate-typert.ts` + `compile-referenced-projects.ts` 后 2m55s 全通，连历史 TS2883 绕行都不再需要 |
| **`pnpm test:checks`** | 356 | **356** | **0** | 全部 356 条门禁单测直接全绿 |
| **`pnpm test:spec`** | 2192 | **2173** | **19** | **99.1% 直接绿**，19 条红全归入 5 个明确小根因（其中 10 条仅缺测试底座 `ToolExecutorNative`） |
| **`pnpm test:vendor`** | 9 | **8** | **1** | 22 条 UI 收窄、异源 `pi-ai@1.3.0`、5 项上游补偿契约全绿；仅 `loader-composition ③` 1 条红（投影异步释放） |
| **`pnpm typecheck`** | Host + Client + Scripts | — | **29 条 TS 错误** | 全集中在 **8 个文件、5 类明确根因**（实跑额外抓出 3 个静态审计未见的小惊喜） |
| **`pnpm verify`** | 64 门禁 | **58 PASS** | **6 FAIL（75 处）** | 全是预期钉身份/台账/Node版本/tarball 同步项；`vendor-clean` PASS |

---

## 二、真实红灯逐项清点（零猜测清单）

### A. `pnpm typecheck` 29 条错误（按 5 类根因合并）

| 类别 | 错误数 | 命中文件 | 实测根因与精确修法 |
|---|---:|---|---|
| **1. `fetch-fallback` 签名** | 2 | [src/fetch-fallback/index.ts](../../../../packages/deep-research-pack/src/fetch-fallback/index.ts)（L60） | `DeepSeekFetchApiOptions` 从 `{ apiKeyEnv, baseURL, resolveApiKey }` 变为 `{ auth: DeepSeekWebAuth, guidance: DeepSeekWebGuidance }`；按新签名重写 ~40 行 |
| **2. `SessionController.inspect` 移除 + 投影异步句柄（★ 实跑新抓）** | 7 | [src/index.ts](../../../../packages/deep-research-pack/src/index.ts)（L151, L168–180, L206, L372） | ① `0.2.2` 移除了 `SessionController.inspect`，其内部已统一改用 `ctx.sessionQuery.observeSession(id, { signal, projectionMode: 'none' })`；② `scoped.sessionProjections.register(...)` 返回 `Promise<ProjectionHandle>`，不能直接当 sync effect 返回，改为异步获取句柄 + dispose 调 `handle.dispose()` |
| **3. `zod` 版本差（4.4.3 vs 4.6.6）+ `stateOf`（★ 实跑新抓）** | 5 | [src/lib/method-library/method-library-commands.ts](../../../../packages/deep-research-pack/src/lib/method-library/method-library-commands.ts)（L109）、[src/method-library-tool.ts](../../../../packages/deep-research-pack/src/method-library-tool.ts)（L97, L176, L240） | ① `pack` 装了 `zod@4.4.3` 而 `vendor` 升至 `4.6.6`（`ZodType` 新增 `validate`/`validateAsync`），升级 pack `zod` 至 `^4.6.6`；② `method-library-tool` 改为 `async apply` + `const handle = await ctx.sessionProjections.register(...)` + `handle.stateOf(session)` |
| **4. `sidebar.workspaces` 新增必填 `inject`（★ 实跑新抓）** | 2 | [src/client/research-sidebar-wiring.ts](../../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts)（L272）、[src/client/ResearchSidebarShell.tsx](../../../../packages/deep-research-pack/src/client/ResearchSidebarShell.tsx)（L367） | `0.2.2` `ui-sidebar` 要求声明 `sidebar.workspaces` 子槽时必须带 `inject: SidebarSectionInjected`（`hooks: { sectionScroller }`），同步补齐即可 |
| **5. `agent-team` 改名与 `TeamProjection.members` 删除** | 13 | [ResearchGraphTab.tsx](../../../../packages/deep-research-pack/src/client/ResearchGraphTab.tsx)、[useStatusFeed.ts](../../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts)、[StatusActivitySection.tsx](../../../../packages/deep-research-pack/src/client/research-status/StatusActivitySection.tsx)、[ResearchToolCard.tsx](../../../../packages/deep-research-pack/src/client/ResearchToolCard.tsx)、[ResearchStatusTab.tsx](../../../../packages/deep-research-pack/src/client/ResearchStatusTab.tsx)、[research-graph/types.ts](../../../../packages/deep-research-pack/src/client/research-graph/types.ts) | 改导入 `@deepseek-ai/dsh-agent-team/client`，成员发现从 `team.members` 迁至 `subagentCatalog` + `useSessionStatus` |

### B. `pnpm test:spec`（19 红）+ `pnpm test:vendor`（1 红）全解构

| 根因 | 失败数 | 命中文件 | 性质与修法 |
|---|---:|---|---|
| **测试底座缺 `ToolExecutorNative`** | 10 | `tests/pack/guards/guards-effect.spec.mjs`（9）、`tests/run/probes/agent-eval.spec.mjs`（1） | `0.2.2` 将执行器从 `dsh-tools` 拆出；测试组合补挂 `@deepseek-ai/dsh-tool-executor-native` 即绿 |
| **投影注册异步句柄未在 dispose 撤回** | 3 | `tests/vendor/loader-composition.vendor.spec.mjs`（1）、`tests/pack/contract/host-projection-plugin.spec.mjs`（1）、`tests/pack/contract/method-library-tool-hmr.spec.mjs`（1） | 随 A2/A3 修复 `src/index.ts` 与 `src/method-library-tool.ts` 自动全绿 |
| **`Menu` 新钩子 `useMenuSubmenu` 访问 `document`（★ 实跑新抓）** | 2 | `tests/cockpit/shared/defaults-ui.spec.mjs`（2） | `0.2.2` `Menu` 在 `renderToStaticMarkup` 无 DOM 环境抛 `document is not defined`；单测补 `jsdom` 或轻量适配 |
| **`SessionTitleService` 测试底座变化（★ 实跑新抓）** | 2 | `tests/pack/contract/host-session-titles.spec.mjs`（2） | `tests/pack/dsh-host-bench-helpers.ts:285` 注册受控 LLM 标题提供方 API 小变，对照 `0.2.2` `session-title` 源码微调 |
| **预期未同步合同项** | 3 | `T0 源码依赖`、`bundle patch`、`engines.dsh` 匹配 | 随阶段 2/3 更新 import、patch 与 `engines.dsh` 自动全绿 |

### C. `pnpm verify` 6 条 FAIL（75 处，全为机械同步项）

1. `vendor-pin`（1 处）& `pin-agreement`（48 处）：四处钉身份 + 文档/生成物旧 tag 同步到 `0.2.2-rc.5`（`9c2670d3bc`）。
2. `align-ledger`（23 处）：10 条 `.agents/skills/dsh-doc/*` 改名 + 13 条新增源登记（4 个新 skill：`dsh-cua-macos-signing` / `dsh-doc-writing` / `dsh-pr-description` / `dsh-session-projection`；2 篇新 UI 审查文档：`docs/ui-design-review-cases.md` / `docs/cookbook/reviewing-ui-design.md`；7 个新 `upgrade-guide` 版本目录）。
3. `repo-conventions`（1 处）：根 `package.json` `engines.node` 升为 `>=24.9.0`。
4. `doc-paths`（1 处）：[docs/architecture.md](../../../../docs/architecture.md) L71 旧反引号路径 `packages/experimental/tool-agent-team/src/index.ts` → `packages/team/tool-agent-team/src/index.ts`。
5. `dist-tarball`（1 处）：收尾重打 `_dist/` tarball。

---

## 三、实测后的重新评估与下一步建议

**结论修正：实际难度比静态评估还要更可控、更清晰。**
- 原本最担心的「`vendor-build.sh` 双层安装爆雷」已经 **100% 解决**（甚至比 `0.2.1` 更干净，彻底摆脱了 TS2883 绕行）。
- 全仓 2557 条测试（`2192 + 356 + 9`）在**没动一行业务代码**的情况下已经过了 **2537 条（99.2%）**，剩下的 20 条失败 + 29 条 TS 错误全都定位到精确行号。
- **提醒：除了编译/单测报出来的红灯，静态审计抓到的「编译零报错的静默语义坑」在阶段 2 绝不能漏改**：
  1. `lead.patch.yml` / `scout` / `analyst` / `critic` 补挂 `tool-subagent-control` + `wait_agent`/`send_message`/`team_task_list` 语义与 skills 重写；
  2. 仅对 `agentPreset === 'lead'` 自动启用 Team 模式（避免污染 `method-editor`）；
  3. 4 个纯事件/兜底模块（`session-title-fallback`、`activity-fold`、`tool-card`、`stream-failure`）适配 `0.2.2` 新文案与 `CONTENT_REFUSED`；
  4. `guards/index.ts` + `guards/policy.ts` 按新权限矩阵重写；
  5. `doctor.mjs` / `boot-run-body.sh` / 8 个 `checks/smoke/*.mjs` 去 `agent-team-profile` 化。

### 补充源码实证（阶段 2 零未知数收口）

在显性化为 issue 前，对阶段 1 红灯里剩余的 3 处实现细节与历史 ADR 边界补做了一次 `vendor/dsh`（`0.2.2-rc.5`）一手源码核对：
1. **`ui-agent-team` 精准收口（不必整行禁用）**：`vendor/dsh/packages/client/ui-agent-team/src/client/mount.ts`（L57–70）把模型菜单开关挂在 `conversation.input.model.options`（`id: 'agent-team'`），把任务板挂在 `conversation.session.header.actions.subagent.footer`（`id: 'agent-team'`）。因此**保留 `ui-agent-team` 即可保住 Subagents 面板任务板**，如需防止非专业用户误关 Team 模式，沿用 [preset-surface.ts](../../../../packages/deep-research-pack/src/client/preset-surface.ts) 既有范式，仅以 SlotCore `priority: -1` 遮蔽 `conversation.input.model.options` / `agent-team` 即可，零 CSS hack。
2. **`SessionTitleService` 测试底座红因（`BUG-631` / `M3 ④`）**：`vendor/dsh/packages/session/session-title/src/index.ts`（L302）在 `0.2.2` 把 `static inject` 从 `['sessions', 'sessionProjections']` 扩为 `['sessions', 'sessionProjections', 'agents']`；[tests/pack/dsh-host-bench-helpers.ts](../../../../tests/pack/dsh-host-bench-helpers.ts) 补挂一行 `AgentRegistry` 即同时修绿两例。
3. **`SessionController.inspect` 替代模式**：`0.2.2` `session-controller` 内部统一调用 `ctx.sessionQuery.observeSession(sessionId, { signal, projectionMode: 'none' })` 并在使用后释放 `observation[Symbol.dispose]()`（`using`）。
4. **历史 ADR / `notes/rejected/` 对账**：全量核对 10 篇活跃 `notes/rejected/`（含 `2026-09-24-synthesizer-role`、`2026-09-30-workflow-adoption`、`2026-09-24-ui-skin`、`2026-10-13-network-vanilla-restore` 等），本轮迁移完全不触犯任何已否决边界（保留四研究角色、workflow 仍属可选、零 UI 换肤、保留 D31 `fetch-fallback`）。

### 动工前全灰区二次深挖（10 项实源锁定 · 消除全部“心里没数”项）

在进入 S2 写代码前，基于实态 `vendor/dsh`（`0.2.2-rc.5`）与 `/Users/bowhead/deepseek-harness/_misc/plugin-migration-0.2.1-to-0.2.2/`（含 2026-12-06 20:12 新补 `06-user-experience-ui-and-ux.md` 与 `agent-team/` 四篇）做了一轮针对「所有潜在盲点与短视风险」的逐行源码审计，新揪出并锁死 **10 项关键实源细节**：

1. **`ROOT_AGENT_NAME` 实为 `'lead'`，不是 `'root'`**：源码 `vendor/dsh/packages/subagent/subagent/src/names.ts`（L13）定义 `export const ROOT_AGENT_NAME = 'lead'`；合法子名正则 `/^[a-z][a-z0-9-]{0,31}$/` 且保留字为 `'lead'`；孙代路径格式 `<child>/<grandchild>`（如 `scout-1/worker-1`）。所有队友回报主编必须调 `send_message({ agent: "lead", message: "..." })`，严禁误写 `"root"`。
2. **`scout` / `analyst` / `critic` Persona 旧禁令在 `0.2.2` 下会自锁任务板**：三份 `.patch.yml` 原写有「不要调用 `spawn_teammate / team_task_* / wait_agent`」（`0.2.1` 下它们不作队友本体）。切换原生 `subagent(agent_preset=scout|analyst|critic)` 后它们即队友本体，必须改写为在 Lead 团队树下允许并指导使用 `team_task_*` 与 `send_message({ agent: "lead", ... })`（独立会话才不用任务板）。
3. **`guards/policy.ts` 严禁硬编码角色列表（`role-list-sync` 门禁）**：`checks/verify/gates/b-pack.mjs`（L185）禁止代码内出现 ≥3 个 `presets/` 角色名硬编码数组。正确结构化判权（零硬编码、未来新增研究角色自动继承）：① `isSubagent`（`rootOf(agent) !== agent`）统一禁 `ask_user_question`/`create_goal`/`present`；② `research-worker` / `research-wave`（非角色 worker）与 `method-editor` 统一禁 `team_task_*`/`wait_agent`；③ 非 `lead` 的独立根会话禁 `team_task_*`/`wait_agent`。
4. **`0.2.2` `web-app` 新增全局 `skill-office` 会穿透污染所有角色技能目录**：源码 `vendor/dsh/packages/bundle/web-app/cordis.patch.yml`（L308）与 `packages/skill/skill-office/src/index.ts`（L11, L111）向全局 `ctx.skills` 注入 `office`/`office-docx`/`office-pptx`/`office-xlsx` 4 个 Python 技能，绕过各 preset 的 `includeDefaultRoots: false`。解法：在 `cordis.patch.yml` 显式 `- id: skill-office` 设 `disabled: true`，同时保留 `office-kit` 享受右栏原生 Office 预览。
5. **`agent/created` 时机与历史 `0.2.1` 会话恢复兼容实证**：`session-controller/src/agent.ts`（L231, L447）证明 `header.agentPreset` 在 `agent/created` 前已写入（含默认 `'lead'`）；`agent-team/src/projection.ts`（L152）证明有历史 `team/task` 的旧会话重放自动置 `enabled: true`，但刚过 HITL1 尚未建 task 的旧 Lead 恢复时无 `team/mode`。因此 `src/index.ts` 在 `agent/created` 仅对 `origin !== 'subagent'`、`preset === 'lead'` 且（`source === 'startup'` 或 `source === 'resume'` 但无 `team/mode` 事件）调 `await ctx.agentTeams.setEnabled(agent, true, signal)`——兼顾新会话、旧会话恢复、尊重显式 `enabled: false`、零污染 `method-editor`。
6. **`goal-round-driver` 与 `subagent` 原生协作无冲突实证**：`packages/goal/goal-round-driver/src/index.ts`（L177–181）发自动续轮前已原生 `await subagents.waitForTreeWork(agent)`；`tool-subagent/src/index.ts`（L376）明确指导「无事可做时结束回合、下条结果自动唤醒新轮」。Lead 与队员可彻底告别 `wait_agent` 空转轮询。
7. **Client 成员发现、工具卡与右键菜单边界实证**：
   - `ui-subagent/src/client/SubagentHeaderLineage.tsx`（L519–522）标准忙闲公式：`(statuses.get(entry.id)?.running ?? summaries[entry.id]?.running) === true`；
   - `tool-subagent/src/index.ts`（L261–271）返回 `{ kind: 'activation', name }`、文本 `started subagent <name>`、`presentationMeta: { kind: 'activation', name }`，`ResearchToolCard` 与 `tool-card.ts` 直接按 `name` 匹配 `subagentCatalog` 一键跳转；
   - `useMemberActivity.ts` 已走 `{ kind: 'subagent', parentSessionId, childSessionId, mode: 'unknown' }`，无缝适配 `subagentCatalog`；
   - 全仓 `git grep` 确认零使用 `useAnchoredPosition` / `getAnchorRect` / `ProcessActivity` / `SessionLogDownloadDialogProps` / `dsh-client-ui-deepseek-model-label-1017` / `addLanguage` / `MenuTarget`；
   - `ui-workspace` 与 `ui-sidebar-right` 在 `0.2.2` 正式保留 `sidebar.workspaces.session.menu.item` / `sidebar.right.tab.menu.item` 外部 React 兼容槽（零废弃告警），`sidebar.session.action` 仅是 HOC 装饰槽不能替代 `ResearchSidebarShell` 主钮定制，均保留不扩面。
8. **`DeepSeekFetchApiOptions`、`SessionObservation` 与异步 `ProjectionHandle` 精确签名锁定**：
   - `fetch-fallback/index.ts` 按 `packages/web/web-deepseek-api/src/fetch.ts` 与 `transport.ts` 构造 `{ auth: { sources: [{ kind: 'api-key', baseURL, key: { ref, configured, resolve } }] }, guidance: { subject: 'Fetch', plugin: 'research-fetch-fallback', custom: true, baseURLField: 'baseURL', apiKeyEnvField: 'apiKeyEnv' } }`（零新增 peerDependency）；
   - `src/index.ts` 用 `ctx.sessionQuery.observeSession(id, { signal, projectionMode: 'none' })` 读取 `{ header, inheritedEventCount, events }` 并释放 `[Symbol.dispose]()`；`researchRun` 异步注册带取消标志防 HMR 竞态泄漏。
9. **`engines.dsh` 长远最优区间锁定 `>=0.2.2-rc.5 <=0.2.2`**：经本仓 `scripts/lib/version-range.mjs` 与 `vendor/dsh` `plugin-manager` `semver.satisfies(..., { includePrerelease: true })` 实测：`0.2.1-rc.5` / `0.2.2-rc.4` → `false`（硬拒）；`0.2.2-rc.5` / `0.2.2-rc.6` / `0.2.2` GA → `true`（平滑承接正式版）；`0.2.3-alpha.1` / `0.2.3` / `0.3.0` → `false`（拦住未验次版本）；双端点满足 `pack-bundle-compat`。
10. **门禁治理与遗漏受影响文件全量补齐**：
    - `checks/verify/gates/d-vendor.mjs`（L77–79 `pin-agreement`）未豁免冻结归档 `_backlog/_archived/` 导致 40 处历史文档假红——严禁篡改归档历史，S4 将 `_backlog/_archived/` 并入历史豁免（配红→绿门禁单测）；
    - 补全此前漏列文件：`checks/lib/repo/pack-deps.mjs`（L93 `HOST_ROW_PEERS` 旧包名）、`tools/channel/demo-showcase.mjs`（L24–36 会抛 `TEAM_INVALID_CONFIG` 的旧 `TEAM_OVERLAY_TAIL`）、`tools/record/research.overlay.yml`（改 pack 后必跑 `node tools/record/render-overlay.mjs`）、`tests/checks/repo/install-copies.test.mjs`（硬编码 `agent-team-profile` 安装序）、`checks/smoke/` 全量 9 个脚本及 `packages/deep-research-pack/package.json` `description` / `peerDependenciesMeta`。

### 下一步：已显性化为落地 issue（Repo Owner 长远定案版）

本轮调研正式定性，后续实施全部收口至落地卡：[2026-12-06-upgrade-dsh-022.md](../../settled_issues/2026-12-06-upgrade-dsh-022.md)。
