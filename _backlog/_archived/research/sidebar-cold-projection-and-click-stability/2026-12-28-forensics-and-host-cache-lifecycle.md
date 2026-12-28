---
topic: 现场取证、DSH 0.3.0-rc.4 冷缓存机制与 Host 对账 8 处深坑实证
intent: 用 09:08–09:13 磁盘取证与 vendor/dsh 源码证明点击即跳动的完整因果链，并逐条暴露 Host 冷对账的 8 个隐藏工程陷阱与上游点击唤醒机制
---

# 现场取证、DSH 0.3.0-rc.4 冷缓存机制与 Host 对账 8 处深坑实证

## 1. 现场取证（09:08 启动瞬间 vs 09:13 截图）

对照 `runtime/smoke-workspace/run-driver-status.png` / `runtime/smoke-workspace/run-driver-status.html`（`09:08:18` 通道启动自检抓拍）、用户 `09:13:00` 截图，以及 `runtime/harness-home/storages/session_projcache/sessions/*.json` 和各会话 `.v4.jsonl.zstd` 落盘时间戳，左栏条目数量与变动 **100% 精确闭合**：

| 左栏分区 | 09:08 启动瞬间 | 09:12 点选期间变动 | 09:13 用户截图 |
|---|---:|---:|---:|
| **研究报告** (`delivered`) | **0**（4 份真报告全丢失投影） | +4 条重算为 `delivered` 跳至顶部 | **4** |
| **研究档案识别中** (`pending`) | **12**（全部为旧 `researchRun.ver === 1`） | -10 条被点开现算升级到 `ver === 2` | **2**（最后两条未点） |
| **其他对话** (`other`) | **10**（折叠） | +6 条重算为 `idle` 掉入并自动展开 | **16** |

`09:12:17`–`09:12:43`（共 26 秒）里被依次点开、导致 `session_projcache` 中 `researchRun` 从 `1@seq` 改写为 `2@seq` 的 10 条记录完整时间线：

| 缓存写入时间 (UTC+8) | 会话 ID | 标题 | 最新事件与时间 | 现算结果 | 左栏结构突变 |
|---|---|---|---|---|---|
| `09:12:17.809` | `session-49d2b0af-e3ea-4052-af94-040fe7c5c31c` | DSH 0.3.0 冷会话投影替代 API 调研 | `session/end-seed` @ `09:12:17.784` | `delivered` | 从「识别中」**跳至顶部「研究报告」**（0→1） |
| `09:12:21.903` | `session-13b78dc7-a107-4040-8ff8-fd20c0929f82` | 调研方法界面位置 | `session/end-seed` @ `09:12:21.805` | `idle` | 从「识别中」蒸发→掉入「其他对话」并**自动展开折叠抽屉** |
| `09:12:26.884` | `session-db07d70f-0772-496c-b93f-50b44ac9df26` | 连通性冒烟测试回复就绪 | `session/end-seed` @ `09:12:26.865` | `idle` | 消失→掉入「其他对话」（`runtime-smoke-workspace` 残留） |
| `09:12:31.476` | `session-d90f2826-036a-4efd-bf8c-e511159b1b43` | 赛默飞公司详细调研 | `session/end-seed` @ `2026-12-11T16:48:13Z`（此前已恢复过） | `delivered` | 从「识别中」跳至顶部「研究报告」（1→2） |
| `09:12:33.086` | `session-dd777509-b125-440b-8643-369c0ceacdf8` | 偏好库与领域地图立项核查 | `session/end-seed` @ `09:12:33.078` | `idle` | 消失→掉入「其他对话」（`method-library-probe-ws` 残留） |
| `09:12:34.141` | `session-f378e6cb-9b63-477a-be7f-05a95b4d523e` | 按研究偏好「领域地图」立项处理 | `session/end-seed` @ `09:12:34.129` | `idle` | 消失→掉入「其他对话」（连点 1 秒 1 条补位） |
| `09:12:35.210` | `session-460604d2-2489-4fda-b95d-a2457560a9ce` | 主编立项、派工与定稿职责说明 | `session/end-seed` @ `09:12:35.199` | `idle` | 消失→掉入「其他对话」（`record-role-fixture/lead` 残留） |
| `09:12:36.018` | `session-b8290dc5-36d8-4b53-aba6-595c75a75a7a` | cdp-ask.entry 临时会话 1797394064400 | `session/end-seed` @ `09:12:36.008` | `idle` | 消失→掉入「其他对话」（`cdp-ask-*` 残留） |
| `09:12:37.076` | `session-4579bfd9-f5f0-479f-b920-71354fa5a26e` | 上海生物制药AI Agent领域全景研究 | `session/end-seed` @ `09:12:37.033` | `delivered` | 跳至顶部「研究报告」（2→3） |
| `09:12:43.962` | `session-8bef2da8-23b4-40fe-bfae-f6f0c9ddbc70` | 中美乒乓球的差异 | `session/end-seed` @ `2026-12-18T08:36:30Z`（此前已恢复过） | `delivered` | 跳至顶部「研究报告」（3→4） |

说明：
- `09:12:33`–`09:12:37` 连续 5 次恰好约 1 秒 1 次、按原列表倒序从第 8 项一路顶上光标位置，说明“每点掉一条原地蒸发，下一条马上补位”放大了体感点击次数。
- 8 条此前从未在 v4 下恢复过的会话，在 `09:12` 点击瞬间日志末尾被追加了 `session/end-seed` 并落盘 `session.lock`；另 2 条（赛默飞、中美乒乓球）此前已有 `session/end-seed`。
- `runtime/smoke-workspace/dev-blackbox.jsonl` 同期 `09:12:17`–`09:12:44` 的 `GET api/changes.summary?sessionId=... -> 404` 时间戳与上述点击完全吻合。
- 截图剩余最后 2 条「识别中」是 `session-1b8757b6-3c22-4eda-887c-6aa791e96549`（`连通性冒烟测试`）与 `session-70732f71-74e7-472c-b92c-cba2cf29c9d0`（`主编立项派工与定稿职责`），截至调研时盘上仍是 `2026-12-15` 的 `researchRun: "1@22"`。

**磁盘全量盘点（`runtime/harness-home/`）**：
- `storages/session_projcache/sessions/`：共 **50** 份记录（全部 `version: 7`、`formatVersion: 4`，50/50 均含 `title` 与 `agentPreset`），其中 **39/50（78%）仍为 `researchRun.ver === 1`**，仅 **11/50** 为 `ver === 2`。
- `sessions/`：共 **47** 个盘上会话目录（3 个仅存于 cache 的孤儿记录）；47 个会话中 **41** 个为顶层非空会话（`research-workspace` **19** 个、`smoke-workspace` **22** 个），另有 **6** 个 `blank: true` 空壳；无 `subagent` 盘上目录。09:08 分区账面：`delivered=0, pending=12, other=24, hiddenCoach=5, blank=6`；09:13 分区账面：`delivered=4, pending=2, other=30, hiddenCoach=5, blank=6`。

---

## 2. 主根因链（为什么启动时全部旧会话丢了 `researchRun`）

1. **触发点**：commit `291ac20e`（2026-12-21，`BUG-929`）给 `ResearchRunProjectionState` 增加 `inheritedEventCount`，将 `researchRunProjectionDefinition.stateVersion` 从 `1` 升到 `2`（`packages/deep-research-pack/src/index.ts:587`）。
2. **上游逐列校验（Partial Decode）**：`vendor/dsh/packages/session/session-data-persisted/src/index.ts:135-141` 调用 `this.states.decodeCheckpoint(rows, keys)`；`vendor/dsh/packages/core/session-data/src/state.ts:303-365`（`decodeCheckpoint` / `decodeRows`）逐 key 检查 `row.ver !== entry.def.stateVersion`（line 357）。
   - 盘上 `ver: 1` 的 `researchRun` 行被**单独跳过**；
   - 同文件里版本未变的 `title`、`agentPreset`、`sessionListMetadata` 仍正常解码；
   - 只要至少 1 列解码成功，`getProjectionsFromCache()`（`vendor/dsh/packages/session/session-projection/src/index.ts:649-667`）就返回**非 `undefined` 的部分快照**（其中 `values.researchRun` 为 `undefined`）。
3. **列表 RPC 严格零 I/O**：`vendor/dsh/packages/api/session-controller/src/list.ts:293-319`（`projectionsFor` / `hintsOf`）明确不重折冷会话，直接把缺了 `researchRun` 但带 `agentPreset: 'lead'` 的部分 `cached` hints 下发给浏览器。
4. **插件启动冷对账漏判**：`packages/deep-research-pack/src/index.ts:216-248`（`reconcileColdSessions`）只判断 `if (snapshot === undefined)`：
   - 因为 `title` / `agentPreset` / `sessionListMetadata` 命中，`snapshot !== undefined`；
   - 冷对账误判为“缓存完整”，静默跳过全部 39 条旧缓存，既未冷读重折 `researchRun`，也未写回 `ver: 2` 缓存，更未推送 `api-session/added`。
5. **上游设计确认**：`vendor/dsh/packages/session/session-projection-cache/README.md:67-70,127` 与 `vendor/dsh/.agents/notes/archived/architecture/2026-09-02-projcache-cross-version-read-compat.md:54` 明确声明 DSH 不做启动期 eager value migration——`ver` 不匹配直接丢弃，需要冷值保证的消费方自行重折。

---

## 3. Host 冷对账 8 处隐藏深坑（为什么不能只补 `|| snapshot.values.researchRun === undefined`）

如果只把 `if (snapshot === undefined)` 改为 `if (snapshot === undefined || snapshot.values.researchRun === undefined)`，会直接踩中以下 **8** 个工程陷阱：

### 深坑 1：启动竞态 A — `sessionProjectionCache` 未注入 / `LOADING` 态
- `packages/deep-research-pack/src/index.ts:772` 只注入 `['sessionQuery', 'sessionProjections', 'sessionData', 'sessionController']`；全 `vendor/dsh/packages/` 无任何服务声明注入 `sessionProjectionCache`（`PersistedSessionDataService` 经 `this.ctx.get('sessionProjectionCache')` 惰性读取，`session-data-persisted/src/index.ts:123,140`）。
- `SessionProjectionCache[Service.init]()`（`vendor/dsh/packages/session/session-projection-cache/src/index.ts:135-140`）是异步的：它 `await storageDomain.open(...)` 全盘读取并解析 `session_projcache/sessions/*.json`（上游实测 5,355 条耗时 914–1,350 ms，`vendor/dsh/.agents/notes/archived/testing/2026-12-01-projection-cache-startup-gate.md:36-47`）。
- Cordis 中 `ctx.get(name, true)` 在服务 `LOADING` 态（`state !== 2`）返回 `undefined`。因此冷启动时 `reconcileColdSessions` 可能抢在缓存就绪前开跑：**100% 假 cache miss**，且 `projectionCacheOf(host)`（`index.ts:147-150`）返回 `undefined` 导致折完**根本写不回去**。

### 深坑 2：启动竞态 B — 未等 `appReady` / preset 挂载 + `cache.write` 整文件原子覆写
- `sessionProjectionCache.write()`（`vendor/dsh/packages/session/session-projection-cache/src/index.ts:207-231`）调 `table.put(id, { identity, rows })`（`index.ts:305-311`），这是**整份 JSON 文档原子替换，不是 per-key merge**！
- `restoreFromCheckpoint`（`vendor/dsh/packages/core/session-data/src/state.ts:319-352`）只解码当前活跃注册的 key。因此：
  1. **早于 `appReady`（`vendor/dsh/packages/boot/cmdline/src/index.ts:41-50`、`vendor/dsh/apps/cli/src/profile-boot.ts:352-357`）运行**：`AgentPresetRegistry` 异步挂载 preset 尚未完成，调用 `cache.write` 会把 `todos`、`plan`、`goalToolTurn`、`answeredRoute`、`timeContext` 等 preset 级投影行**彻底擦除**。
  2. **跨 profile 覆写**：若对用户在 `web` / `forge` / `worktree` / `sidechat` / `timeline` 等其他 profile 使用过的会话调用 `cache.write`，会**永久抹掉**那些未在本 profile 挂载的插件投影行及更高 `ver` 的行。
  3. **两个 `ctx.inject` fiber 间缺显式栅栏**：`index.ts:633-661`（注册 `researchRun`，且用 `void register().then(...)` 未 `await`）与 `index.ts:772-781`（冷对账）靠微任务注册序隐式先后来排，独立 unload/失败时冷对账仍会在 `researchRun` 缺席时盲跑。

### 深坑 3：中断回合 synthetic closers 破坏缓存单调性 + 未判 `snapshot.error`
- `PersistedSessionDataService.openRead`（`vendor/dsh/packages/session/session-data-persisted/src/index.ts:112,121`、`data.ts:25`）在内存中追加非持久的 `interruptedTurnClosers(stored)`，并记录 `persistedEventCount = stored.length`。
- `getProjections` 与 `getStates` 会折过这些合成事件（`coldData.seq > coldData.persistedEventCount`）。若直接调用 `cache.write`，会把**比磁盘日志更超前的 `seq` 和未落盘的 `TOOL_OUTCOME_UNKNOWN`/`turn/end` 状态**写进缓存，直接违反上游硬不变量（`vendor/dsh/packages/session/session-projection-cache/README.md:70`：*"The open writes no checkpoint because the observation may include non-durable repairs"*）。
- 此外，`readColdProjection`（`index.ts:125-133`）未检查 `'error' in snapshot`（对比 `list.ts:302`），会静默接受因异常停转的投影单元。

### 深坑 4：`formatStatus === 'migration-required'` 缓存投毒、SQLite 静默写盘迁移与 `BUG-813` 冲突
- `reconcileColdSessions` 只在 `openWrite` 前检查了 `record.formatStatus === 'current'`（`index.ts:356`），**未守卫 `readColdProjection`（`index.ts:251`）与 `cache.write`（`index.ts:392`）**：
  - **JSONL 后端**：`open('read')` 不会抛错，而是执行全量内存迁移（扫描 subagent 子目录），并把 `coldData.header.version` 转为 `4`；随后的 `cache.write` 会给磁盘上**仍为 v3 的旧会话**写入伪造的 `identity.formatVersion: 4` 缓存记录！
  - **SQLite 后端**：`SqliteSessionPersistence.open(id, 'read')`（`session-persistence-sqlite/src/persistence.ts:199-203`）委托 `LegacySessionMigration` 获取写租约并调用 `this.sqlite.importLegacy(...)`，在一次所谓的 `mode: 'read'` 调用中**直接永久写盘迁移**旧会话！
  - **跨格式读键违规**：`index.ts:222` 对 `{ acceptLowerFormatVersion: true }` 传了 `keys = undefined`，违反上游 `list.ts:294` / `session-projection-cache/README.md:67` 仅允许读取跨格式不变键 `['title']` 的规定。
- **与 `BUG-813` 旧测试桩的直接冲突**（`tests/pack/contract/host-session-titles.spec.ts:710-738`）：该测试给一个 `formatStatus: 'current'` 的 `lead` 会话喂了**不含 `researchRun`** 的低格式缓存并断言 `openCalls` 为 0。修复时必须明确区分：
  - `formatStatus === 'migration-required'`：严格 0 次 `open`、0 次 `cache.write`，只允许低格式读 `['title']`（对齐 `HistoryController.projections`，`session-controller/src/history/controller.ts:86-90`）；
  - `formatStatus === 'current'`：缺 `researchRun`（且非 `blank`、非外部预设）必须只读冷折并升级缓存（并同步更新 `BUG-813` 测试桩语义）。

### 深坑 5：冻结的 `header.agentPreset` 早退漏掉 `agent-preset/selected` 切换
- `packages/deep-research-pack/src/index.ts:210` 在查缓存**之前**就用冻结的 `header.agentPreset` 调用 `isForeignPreset(header.agentPreset, managedPresets)` 跳过。
- 上游 `vendor/dsh/packages/preset/agent-preset-registry/src/session.ts:12` 明确规定：*“Reconstruction reads the `agentPreset` Session projection, never the header alone.”*
- 一个建于 `standard` / `cordis` / `default` 但发首条消息前切到 `lead`（或 `method-editor`）的会话会被第 210 行永久跳过。

### 深坑 6：`header.parentSession !== undefined` 误杀 `rewind` 与历史普通 fork
- `packages/deep-research-pack/src/index.ts:207`（以及 `session-title-fallback.ts:283`、`index.ts:795`）写了 `header.parentSession !== undefined || header.origin === 'subagent'`。
- 上游 `vendor/dsh/packages/core/session/src/types.ts:113-135` 明确说明：`parentSession` 存在性不等于 subagent——`rewind` 子会话和历史普通 fork 都会保留 `parentSession`，但 `rewind` 是普通顶层侧栏会话。过滤条件应为 `header.origin === 'subagent' || header.origin === 'side'`。

### 深坑 7：大工作区事件循环阻塞、重复 I/O、`AbortSignal` 漏洞与同记录 `seq` 滞后
- **事件循环阻塞**：`index.ts:220` 传 `keys = undefined`，同步触发 ~35–43 个投影的 `stateSchema.parse` + `viewSchema.parse(view(state))`，且循环内**零 `scheduler.yield()`**（对比 `list.ts:114-142` 每 16 ms yield 一次）。5,000 会话 ≈ 20 万次同步 Zod parse，直接阻塞 HTTP/WS。传窄键 `['researchRun', 'title', 'agentPreset', 'sessionListMetadata']` + 按时间片 yield 可消除。
- **重复打开**：`readColdProjection` 失败后 `catch` 里调 `observeCold()` 会再开一次同一文件；`shouldRenameColdUntitled` 分支忽略已在内存的 `coldData` 再次调 `observeCold()`。
- **中止漏洞**：`readColdProjection`（`index.ts:129`）和 `openWrite`（`index.ts:357`）调 `sessionData.open` 均未透传 `signal`；`index.ts:256` 的 `catch` 未先检查 `aborted()`；`readRawSessionFallback` 同步读解压最大 64 MB 无中止检查。
- **同记录 `seq` 滞后未检测**：当 `researchRun` 曾被 HMR/卸载导致 cell 冻结或异常停转后，`snapshot.meta.researchRun.seq < maxSiblingSeq` 可以**零 I/O** 直接从 `snapshot.meta` 检出，但当前代码完全未检查。（注：整份记录滞后于磁盘日志末尾在 JSONL `list()` 下不可零 I/O 检出，因 `SessionRecord` 不带 `eventCount`。）
- **已证可安全跳过的会话**：`blank === true`（零回合，不可能有工具/交付，客户面等同 `idle`）与 `header.origin === 'subagent'`（全客户端消费面均过滤 `subagent`，成员态走 `subagentCatalog`）。

### 深坑 8：`api-session/added`（`kind: 'cached'`）与在飞 `refreshList()` 的 clobber 竞态
- 追踪 `host.emit('api-session/added', summary)` 全链路（`vendor/dsh/packages/api/session-controller/src/client/sessions/manager.ts:386-431, 652-682`、`projection-store.ts:171-177`）：
  - **已完成的 `session.list` 之后**：`applyCached` 会覆盖旧 `cached` 值并清空 `valuesCache`，`entryCache` 的 `prev.projectionValues === entry.projectionValues`（`manager.ts:783`）为 `false`，侧栏能正常刷新。
  - **与在飞 `refreshList()` 重叠时（Confirmed Race）**：`manager.ts:404` 重放 `listMutations` 时只调 `applyMutation` 合并元数据，**从不重放 `mutation.summary.projections`**；紧接着 lines 428–430 对旧 `result.value.items` 调 `applyCached`，**无条件覆写**刚收到的 `api-session/added` 里所有同名 `cached` key（因为 `row.kind !== 'sequenced'`）！
  - 只有旧响应中**完全缺席**的 key（如 `ver: 1` 被丢弃的 `researchRun`）能逃过此 clobber；重命名占位标题（`"方法编辑"` → 真实标题）或修复滞后 `seq`（`running` → `delivered`）则会被旧 `session.list` 回滚。这是上游假定（上游只对 live 会话发 `kind: 'sequenced'` 的 `api-session/added`）。

---

## 4. 为什么点击冷会话会触发 `agents.resume()` 与写入 `session/end-seed`（双上游唤醒链）

点击左栏任意冷会话行，在 `deep-research` profile 下会触发**两条独立、无条件的 Agent 激活 RPC**（均落到 `ApiSessionAgentController.resolveAgent` → `ctx.agents.resume()` → `session.lock` + `session/end-seed` + `sessionProjectionCache` `create` write）：

1. **主唤醒链（即时无条件）：`remote.session.follow({ activate: true })`**
   - `SidebarBrowserSections.tsx` → `openSession(id)` → `uiWorkspace.openSession(target)`（`vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts:302-304,584`）调 `sessions.retain(target, { source: 'mainView', facets: { conversation: true } })`（默认 `connection: true`）。
   - `ClientSessions.retain()`（`service.ts:306-319`）→ `Session.open()` → `SessionEventStream.follow()`（`vendor/dsh/packages/api/session-controller/src/client/transport.ts:206-218`）**硬编码 `activate: true`**（line 215）。
   - `WebController.follow`（`vendor/dsh/packages/api/session-controller/src/web/controller.ts:62-71`）对冷会话（`observation.source === 'prepared'` 且非 `subagent`）调用 `this.promote(promotion)` → `ctx.agents.resume()`（`agent.ts:315`）。
   - `AgentLoop.resumeWith`（`vendor/dsh/packages/core/agent-loop/src/index.ts:568-621`）：`open(id, { mode: 'write' })` 拿 `session.lock` → `sessions.prepare(data, { mode: 'restore' })` 在 `Session` 构造函数（`vendor/dsh/packages/core/session-store/src/index.ts:279-280`）追加 `session/end-seed` 并落盘 `.v4.jsonl.zstd` → `session/created` 触发 `SessionProjectionCache` `flushSoft(session, 'create')`（`session-projection-cache/src/index.ts:271-273`）把新 `ver: 2` 写回磁盘，并经 `api-session/added` 把实时投影推回前端。
   - **附带效应**：Lead 会话还会触发 `packages/deep-research-pack/src/index.ts:719-733` 的 `agent/created`（`source === 'resume'`）自动开启 `agentTeams`。
2. **次唤醒链（同样无条件）：`remote.commands.list(sessionId)`**
   - 打开会话挂载 `InputBar`（`ui-conversation/src/client/apply.ts:506`、`InputBar.tsx:464`）→ `InputTriggerController`（`ui-input-trigger/src/client/controller.ts:107-113`）预热启用的 `ui-commands`（`ui-commands/src/client/service.ts:110,125`）。
   - `CommandRuntime.list(agent: Agent)`（`vendor/dsh/packages/interaction/commands/src/index.ts:313-319`）参数为 `agent: Agent`，Typert `'agent'` lookup（`agent.ts:130-134`）调用 `resolveAgent(sessionId)` → `agents.resume()`（并发时与主链在 `resumes` Map 去重）。
3. **本包及已禁用插件零误唤醒（已逐项核实）**：
   - `rawFollow`（`apply.ts:127-129`, `session-follow.ts:34`）：不传 `activate: true`，**不唤醒**。
   - `remote.workspaceFiles.*`（含 `finalAvailability`、`ResearchHeaderPill`、`DefaultsButton`、`ResearchStatusTab`）：走 `workspaceFileScopeOf`（`vendor/dsh/packages/api/workspace-files/src/index.ts:86-94`），**不唤醒**。
   - `remote.sessionStatus.mark`：只读 `sessions.get`/`stat`，**不唤醒**。
   - `ui-agent-preset`、`ui-goal`、`ui-message-feedback` 均已在 `packages/deep-research-pack/cordis.patch.yml` 禁用；`selectModel` / `fileReferences.list` / `session.rename` 均不在挂载时自动调用。

**架构推论**：点击冷会话会唤醒 Agent 是 DSH 0.3.0-rc.4 上游固有行为（`vendor/dsh/` 只读）。因此让「点击左栏稳如磐石」的唯一正解不是去拦唤醒，而是**确保点击前冷缓存投影与活会话投影严格一致**，使唤醒后不发生任何分类跳变。
