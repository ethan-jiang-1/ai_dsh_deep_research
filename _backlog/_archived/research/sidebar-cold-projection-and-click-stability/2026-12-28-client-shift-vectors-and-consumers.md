---
topic: 客户端左栏 8 条跳动向量、9 处 researchRun 消费面断链与真实 ~/.dsh 跨 profile 工作区泄漏审计
intent: 盘点点击与 F5 刷新下左栏所有布局/排序/抽屉跳动机制、全客户端消费面故障，以及单/多工作区未过滤带来的跨 profile 误归档风险
---

# 客户端左栏 8 条跳动向量、9 处 `researchRun` 消费面断链与真实 `~/.dsh` 跨 profile 工作区泄漏审计

## 1. 左栏点击与 F5 刷新 8 条布局跳动向量全景（V1–V8）

| 向量 | 触发机制与源码定位 | 点击 / F5 体感现象 |
|---|---|---|
| **V1 · `classifySidebarSession` 跨桶传送 + 吞报告 + 图标跳位** | `packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts:98-124,155`、`SidebarBrowserSections.tsx:136-141` | ① `pending` (`agentPreset==='lead' && proj===null`) 在投影到达后跳入 `active` / `delivered` / `other`，区块标题与 hint 整块增删；② `isInternalMethodCoach`（`lines 98-102`）在 `proj===null` 时豁免失效，**直接隐藏**已迁入正式研究的 `method-coach-*` 报告（盘上实证 `method-coach-97f74bfd-8957-4272-9b35-659ea07d0016` / `drt_industrial-automation-landscape` 被吞）；③ `blank` 从旧缓存 `true` 变 `false` 时行凭空冒出；④ 单工作区 `singleWsTools`（新增工作区+搜索图标）动态挂在首个非空分组 header 上，`active.length` `0↔1` 时图标跨区跳移。 |
| **V2 · `setOtherExpanded(true)` 炸开折叠抽屉** | `packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx:141-142,290-305` | 点选的 `pending` 会话一旦现算成 `idle` / `isSeeded` / `finalAvailability==='missing'` / 去重落败而跌入 `other`，因 `currentSessionId` 已是它，触发 `sessionNewlyEnteredOther` → **瞬间展开整块「其他对话（16 条）」**；且永不自动收起。F5 后纯内存 `useState(false)` 重置，先收起再异步弹开。 |
| **V3 · `finalAvailability` 异步分波降级** | `packages/deep-research-pack/src/client/contract/final-availability-store.ts:43,116-239`、`ResearchSidebarBrowser.tsx:262-270` | 已核实它只走 `workspaceFiles`（**绝不**触发 `resolveAgent`）。但状态纯内存持有，F5 后清空并按并发上限 3 分波重探：终稿缺失行先出现在「研究报告」，几百毫秒后分波掉进「其他对话」（并可二次触发 V2）。点冷 `pending` 报告时甚至会**双跳**：`识别中 → 研究报告 → 其他对话`。 |
| **V4 · `BUG-852` slug 去重驱逐与反跳** | `packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts:186-222` | 冷会话 B 补齐投影后若与已在「研究报告」里的会话 A 共享 `(cwd, slug)` 且优先级更高（非 `rewind` / 置顶 / 更新更晚），**B 会把原本稳定可见的 A 踢进「其他对话」**；反之若 B 之后被 `finalAvailability==='missing'` 降级，A 又会从「其他对话」反向弹回「研究报告」。 |
| **V5 · `updatedAt` 跳升重排** | `vendor/dsh/packages/api/session-controller/src/list.ts:145-158,338-340`、`manager.ts:765-770`、`ResearchSidebarBrowser.tsx:248` | 冷列表 `updatedAt = max(createdAt, lastPromptAt)`；若缓存缺 `sessionListMetadata`（或低格式仅读 `['title']`），冷值退回 `createdAt`。点击后 `installWindow` 灌入真实 `lastPromptAt`，导致行**向上重排**、相对时间突变、并可能反转 V4 去重赢家。（注：追加 `session/end-seed` 本身不推进 `lastPromptAt`。）另 `60s` 定时器可让 `清理旧对话` 按钮凭空出现。 |
| **V6 · `title` 闪烁** | `ResearchSidebarBrowser.tsx:239-242`、`vendor/dsh/packages/api/session-controller/src/client/sessions/service.ts:122-129` | 缺 `title` 缓存时 `displayTitle` 回落为工作区目录名（如 `"research-workspace"`，且会遮蔽 `drt_<slug>`），点击或后台冷对账补齐后突变为真实标题。 |
| **V7 · F5 刷新双引导竞态与多工作区劫持** | `packages/deep-research-pack/src/client/contract/workspace-boot.ts:99-121`、`startup.ts:51-70`、`vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts:499-559` | DSH Web 不从 URL 读会话，只靠 `localStorage`。F5 时 `ensureProductWorkspace` 与 `restoreSelection` 竞态：① **多工作区劫持**：若用户在工作区 B 选了会话并按 F5，`PRODUCT_WORKSPACE_KEY` 仍指向产品工作区 A，`needsProductSwitch`（`row.cwd !== workspaceA.path`）判 `true` → 直接调 `uiWorkspace.startSession(workspaceA, { agentPreset: 'lead' })`，**强行踢回工作区 A 开空白会话并覆写 `dsh.sessions.current`**；② `beginNavigation()` 中止 `restoreSelection`；③ `selectedWorkspacePath`/`otherExpanded`/`archivedExpanded`/`searchOpen`/`finalAvailability` 全部重置。 |
| **V8 · 点 `pending` 真报告不直接开终稿** | `SidebarBrowserSections.tsx:269 vs 303`、`delivery-watch.ts:59-64` | 「研究报告」行点击调 `openReport`（右栏并排直开 `ResearchFinalTab`）；「识别中」行即使本质是已交付报告，也只调 `onOpenChat`——`delivery-watch` 忽略初始 snapshot 不自动开终稿，导致用户需要再点一次，同时左栏该行已在鼠标下跳走。 |

---

## 2. 全客户端 9 处 `researchRun` 消费面冷启动断链矩阵

| 消费面 | 源码定位 | 读 `useSessions` `researchRun`? | 冷 `researchRun` 缺失时的具体故障 |
|---|---|---|---|
| **1. `ResearchInboxCard` + `inbox-model.ts`** | `src/client/start-and-chrome/inbox-model.ts:82-83`、`ResearchInboxCard.tsx:81-83,135` | 是 | **完全黑屏**：`inboxItemOf` 见 `projection === null` 直接返回 `null`。所有冷 HITL 待确认、冷未读报告、冷进行中/重跑全部消失；全冷时整张「你不在的这几天」卡片直接不渲染。 |
| **2. `StartCard` + `start-card.ts`** | `src/client/start-and-chrome/StartCard.tsx:132-133,469-518`、`src/lib/workspace/start-card.ts:36-37` | 是 | **续接条丢失**：`selectRecentRuns` 跳过全部 `proj === null` 会话，一键续接最近研究条退化为泛化计数文案（`"当前工作区有 N 个研究档案"`）。 |
| **3. `ResearchHubPanel` + `RunsView` (`resolveRunSessionMatch`)** | `src/client/research-hub/ResearchHubPanel.tsx:249-262,369-385`、`RunsView.tsx:169-256`、`src/lib/events/research-projection.ts:648-649` | 是 | **5 连环严重故障**：① 活研究被误标 **`只读孤儿档案`**；② `isHitlPending`/`isReopened` 强制 `false` 隐藏告警标；③ `进入会话`/`打开会话` 按钮消失；④ 点 `继续研究` **新建重复 Lead 会话**而非打开原会话；⑤ 点 `打开终稿` 时 `ownerSessionId = null` 落回 `activeSessionId`，**在错误会话里打开报告**！ |
| **4. `ResearchHeaderPill`** | `src/client/research-status/ResearchHeaderPill.tsx:78-178,184` | 否（直读 `follow` + `delivered.json`） | 不直接受缺失影响。*附带隐患*：`rawFollow`（`apply.ts:127-129`）未传 `maxMessages`，长会话超过 `DEFAULT_MAX_MESSAGES = 50`（`session-controller/src/history.ts:26`）时末尾窗口可能丢掉 `drt_<slug>` 写入帧导致胶囊消失。 |
| **5. `ResearchSessionRow`** | `src/client/sidebar/ResearchSessionRow.tsx:67-69,95,124,168` | 是 | `Leading` 状态点、`Hover` 阶段卡、`OpenFinalMenuItem` 全部返回 `null`（当前由 `ResearchSidebarBrowser` 接管 `sidebar.workspaces` 时休眠，回退原生 `ui-workspace` 时复发）。 |
| **6. `ResearchStatusTab` / `useStatusFeed` / `ResearchGraphTab`** | `useStatusFeed.ts:147-153,169-243`、`ResearchGraphTab.tsx:73-75,138,199-201` | 否（`agentTeam`/`subagentCatalog` 仍依赖 `projectionsBySession`） | `researchRun` 走 `follow` 不受影响；但同受 50 条窗口截断隐患影响，且 `installWindow` 前 `agentTeam`/`subagentCatalog` 为 `undefined`，图谱所有节点短暂显示「同步任务状态中…」。 |
| **7. `DefaultsButton` & `/research-defaults`** | `src/client/defaults/DefaultsButton.tsx:105`、`src/lib/workspace/research-defaults.ts:411-419`、`client/apply.ts:599-602` | 是 | `isDefaultsEditableBeforeCommit(null)` 返回 **`true`**：打开冷的已交付/已立项会话时，错误亮出开题前默认胶囊，且 `/research-defaults` 打开的是单会话弹窗而非 Hub 默认页。 |
| **8. `@` 补全（`research-triggers.tsx`）** | `src/client/start-and-chrome/research-triggers.tsx:163-165` | 是 | `proj === null \|\| proj.slug === null` 时静默返回 `[]`，输入 `@` 无任何证据卡或计划节点候选。 |
| **9. `coach-sessions.ts` (`migrateCoachTitles`)** | `src/client/contract/coach-sessions.ts:70-77,94-114`、`apply.ts:164-167` | 是（读 `projectionValues.researchRun.slug`） | **切语言触发误改名+唤醒冷会话**：切换界面语言时，若已迁入研究的 `method-coach-*` 会话缺 `researchRun` 且 `agentPreset !== 'lead'`，`isMigratedToResearchSession` 误判 `false`，调用 `remote.session.rename` 唤醒冷会话并覆写其标题为「方法编辑」。 |

---

## 3. 工作区作用域泄漏、真实 `~/.dsh` 跨 profile 破坏面与开发态冒烟残留

### 3.1 DSH `--profile` 不隔离会话与工作区（已核实）
- `vendor/dsh/packages/util/home-paths/src/index.ts:144-174`、`vendor/dsh/apps/cli/src/profile-boot.ts:289-336`、`vendor/dsh/packages/bundle/base/cordis.patch.yml:142-203`：
  - `--profile deep-research` 只隔离 `$DSH_HOME/profiles/deep-research/`；
  - `sessions/`、`storages/workspace.json`、`storages/session_projcache/` **在同一个 `$DSH_HOME`（真实用户为 `~/.dsh`）的所有 profile 间完全共享**（见 `docs/contracts/run-forms.md:83-85,169`）。

### 3.2 `resolveEffectiveWorkspacePath` 混淆了“下拉未筛选”与“无作用域”
- `packages/deep-research-pack/src/client/contract/cross-panel-state.ts:53-65` 为修复 `BUG-531`（多工作区删已选目录卡死）与 `BUG-614`（缩成 1 个工作区后下拉隐藏导致 Hub 锁死），在 `items.length <= 1` 时强制返回 `null`。
- 多工作区下 `selectedWorkspacePath` 初始化也为 `null`（`全部空间`，`research-sidebar-wiring.ts:163`）。
- 结果 `partitionSidebarSessions`（`sidebar-partition.ts:150-158`）在 `targetCwd === null` 时**不做任何 `cwd` 或 `workspace.sessionIds` 过滤**（即便 `targetCwd !== null`，`cwd === undefined` 也直接放行，且未排除 `origin === 'side'`）；`ResearchInboxCard`（`inbox-model.ts:115-133`）同样零工作区过滤。
- **对比 DSH 原生 `ui-workspace`**（`vendor/dsh/packages/client/ui-workspace/src/client/tree.ts:29-34,267-285,346-390`）：原生按 `workspace.sessionIds` 分折叠目录，排除 `subagent` 与 `side`，未归组会话隔离进底部默认折叠的 `未分组`（`UNGROUPED_KEY = ''`）。本包拍平分组后，直接把所有非研究目录的会话混进同一套列表。

### 3.3 真实 `~/.dsh` 用户的高危跨 profile 破坏面
1. **单工作区用户（`~/my-research`）**：隐藏工作区下拉条后零 UI 过滤出口，`~/repo-a`、`~/repo-b` 的全部普通 coding 会话直接倾倒进「其他对话」（若 `agentPreset === 'lead'` 且缺 `researchRun` 则倒进常开「研究档案识别中」）。
2. **多工作区用户**：每次刷新默认回到 `全部空间`，全部非研究工程会话同样涌入「其他对话」。
3. **「整理旧对话」(`sidebarSweepOld`) 跨 profile 误归档**：当 `targetCwd === null` 时，`staleOtherIds`（`sidebar-partition.ts:242-254`）收拢**全部** >7 天未置顶会话。用户一键确认会调 `archiveSession`，把 `~/repo-a`、`~/repo-b` 的代码会话 ID 写入共享 `~/.dsh/storages/workspace.json` 的 `archivedSessionIds`，**顺带把用户在普通 `web` / `desktop` profile 里的代码会话全部归档**！

### 3.4 开发态 `runtime/harness-home/sessions/` 8 个冒烟残留目录
- 盘上 `runtime/harness-home/storages/workspace.json` 只登记了 1 个工作区（`research-workspace`，8 条 `sessionIds`），但 `sessions/` 里留存 **8** 个 2026-12-15 至 12-16 的冒烟目录（共 **25** 个会话，占 09:08「识别中」12 条里的 **7** 条与 09:13 剩余全部 **2** 条）：
  - `runtime-smoke-workspace`（10 会话，来自 `checks/smoke/l4-lite.e2e.ts`）
  - `runtime-smoke-workspace-cdp-ask-1797394064400`（3 会话，来自 `checks/smoke/cdp-ask.entry.ts`）
  - `runtime-smoke-workspace-method-library-probe-ws`（2 会话，来自 `probes/behavior/method-library-probe.ts`）
  - `runtime-smoke-workspace-record-role-fixture-{analyst,critic,lead,method-editor,scout}`（5 目录 10 会话，来自 `tools/record/record-role-fixture.ts`）
- **无活漏**：上述 4 个入口均已在 commit `5cf2aeb6`（2026-12-17）迁入 `checks/lib/harness/e2e-sandbox.ts` 并由 `tests/checks/test-infra/e2e-sandbox-isolation.test.ts` 静态把守。09:12 的 mtime 是用户在 GUI 点击这些旧会话引发的唤醒写回，不是新泄漏。（附记：`probes/analyze/session-replay.ts:137-160` 在省略 `--url` 时会直连 `DSH_HOME` 并对 `meta.cwd` 调 `workspace/create`，回放 smoke 会话时须带 `--url` 或沙箱。）
- **一键清理路径**：`node tools/clean/runtime-clean.ts --prune-home`（实测 `--audit` 已全部命中为 `smoke-session-group`，并自动连带清理孤儿 `session_projcache`；通道在飞期间受 `LIVE_CHANNEL_HOME_REASONS` 保护标 `KEEP`，需先停通道再 `--prune-home --yes`）。
