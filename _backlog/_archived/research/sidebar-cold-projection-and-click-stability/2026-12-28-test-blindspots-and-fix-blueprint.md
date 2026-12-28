---
topic: 3000+ 测试与真浏览器门禁 7 处盲区分析、四切片修复蓝图与待拍板决策
intent: 说明为何既有测试与 client-load 全绿却漏过本次缺陷，给出零惊喜的四切片（S1–S4）实施蓝图、防复发守卫与需用户拍板的 4 项边界决策
---

# 3,000+ 测试与真浏览器门禁 7 处盲区分析、四切片修复蓝图与待拍板决策

## 1. 为什么 3,000+ 测试 + `client-load.entry.ts` 全绿却完全漏过（7 处盲区）

| # | 文件与位置 | 精确盲区 |
|---|---|---|
| **1** | `tests/pack/contract/host-session-titles.spec.ts:163,321,391,580,646,710,784,829,908,965` · `tests/pack/dsh-host-bench-helpers.ts:147-156` | **100% 手工桩缓存**：所有 `reconcileColdSessions` 单测把 `getProjectionsFromCache` 桩成 `() => undefined` 或全有全无 `Map.get`，无人模拟 DSH 真实的逐列部分快照。更糟的是 `BUG-813`（lines 710–738）反而把“缺 `researchRun` 的低格式部分缓存命中 + 0 次 `open`”编成了绿灯断言！`createDshHostBench` 只挂 `MemorySessionDataService`。 |
| **2** | `tests/pack/contract/host-projection-plugin.spec.ts:96-97,175-176` | **绕过 `decodeRows`**：line 97 只验 `def.stateVersion === 2`；lines 175–176 直接调用 `def.stateSchema.parse(legacyState)`，完全绕过了真正丢弃 `ver: 1` 行的 `SessionStateRegistry.decodeRows`（`state.ts:357`）。`researchRun` 与 `method-library-operation` 均无过期 `ver` 测试。 |
| **3** | `tests/cockpit/lib/workspace/sidebar-partition.spec.ts:88-94` | **零 `pending` 覆盖**：只测了无 `agentPreset` 的 `projection: null` → `'other'`，`result.pending` 与单工作区外部 `cwd` 泄漏从未断言。 |
| **4** | `tests/cockpit/client/research-sidebar.spec.ts:225-265,1958-1991` | **静态 props 快照**：`BUG-743` 用例只验单条 `pending` 静态渲染；没有任何测试模拟“点击 `pending` → `projectionsBySession` 回填”后的跨桶传送、`otherExpanded` 突然展开、或单工作区混入外部 `cwd`。 |
| **5** | `tests/fixtures/client-load-home/` · `checks/smoke/client-load-seed.support.ts:173-233` | **零 `session_projcache` fixture**：全 `tests/fixtures/` 无一份缓存文件！`materializeSeedHome` 每次清空 `homeDir` 只写 `.jsonl.zstd`，所以 seeded `client-load.entry.ts` 100% 走 `snapshot === undefined` 分支，完美绕开部分命中 bug。 |
| **6** | `checks/smoke/client-load.entry.ts:518-536,646` · `checks/lib/shared/web-ui-nav.ts:436-475` | **先点后验把缺陷点没了（C7 假绿）**：从不断言启动时 `[data-sidebar-section="pending"]` 数量 === 0，也不检查目标报告在点击前是否在「研究报告」；line 521 调 `selectSession` 直接点击并等待 2s，点完把 `researchRun` 现算出来了，再验 `[data-research-row-phase]` 自然永远通过；也从不比对点击前后 `(rowKey → section, otherExpanded)` 是否漂移。 |
| **7** | `tests/vendor/bundle-composition.vendor.spec.ts:267-272` · 全仓 `tests/` + `checks/` | **零真 `SessionProjectionCache` 实例**：`bundle-composition` 只用正则匹配 `\bgetProjectionsFromCache\s*\(`；全仓没有任何测试真正实例化 `SessionProjectionCache` 并调用 `getStatesFromCache` / `decodeCheckpoint`。无任何 `stateVersion` 升级防线。 |

---

## 2. 必须严守的既有 ADR / 否决 Note / 合同红线

- **来自 `notes/rejected/`**：
  - `2026-10-23-gate-registry`：不把 L0 门禁改写成单一大表 registry；新守卫落 `tests/` 或既有域门禁文件。
  - `2026-12-09-guard-ledger-mechanism-key`：不往 `guard-ledger` 加手写“absorbs BUG-xxx”覆盖字段。
  - `2026-10-12-channel-restart-selfheal`：不做外部守护/重启自愈。
- **来自活跃 `notes/implemented/` 与历史修复约束**：
  - `2026-12-04-manager-research-sidebar-ux` & `2026-12-15-vendor-pin-bump-030rc2`：禁止在插件里自造第二份后端研究索引/快照缓存；唯一事实源 = DSH 原生 `SessionListState` + `sessionProjections` + `sessionProjectionCache`。
  - `BUG-881`：冷对账**严禁**调用 `sessionController.rename`（永久泄漏活 Agent 与写锁）；只读折算后须显式走官方 `sessionProjectionCache.write(projectionCacheSubject(...))`；广播 `api-session/added` 须过 `summarySnapshotOf`（`summaryKeys()`）。
  - `BUG-1022`：`formatStatus === 'migration-required'` **严禁** `open('write')`（也不得 `open('read')` 伪写 v4 缓存或触发 SQLite 静默迁移）。
  - `BUG-614`：`resolveEffectiveWorkspacePath` 在 `items.length <= 1` 时**必须**返回 `null` 并复位共享 `selectedWorkspacePath`（保护 `ResearchHubPanel` 不被死路径锁死）。
- **文档合同缺口（`docs/contracts/client-ui.md`）**：
  - §2.1 仍只写 3 段（「进行中 / 研究报告 / 折叠其他对话」），漏记 `pending`（「研究档案识别中」）及其“仅瞬态”不变量；
  - §5.2 Seam Hazard Register 漏记 Host 冷对账依赖 `getProjectionsFromCache` 逐列解码与 `cache.write` 整文件替换接缝。

---

## 3. 四切片可落地修复蓝图（S1–S4）

### S1 — Host 启动冷对账根治
- **触及文件**：`packages/deep-research-pack/src/index.ts`、`packages/deep-research-pack/src/session-title-fallback.ts`
- **核心改动**：
  1. 在 `researchRun` 注册完成（显式 `await` 栅栏）且 `sessionProjectionCache` 与 `appReady`（若宿主提供）就绪后再启动 `reconcileColdSessions`；
  2. 改用窄键 `getProjectionsFromCache(header, ['researchRun', 'title', 'agentPreset', 'sessionListMetadata'], {})`，循环内按时间片 `scheduler.yield()`，消除启动期事件循环阻塞；
  3. 严格区分 `record.formatStatus === 'migration-required'`（0 `open`、0 `cache.write`，低格式回落只读 `['title']`）与 `formatStatus === 'current'`（只要 `blank !== true` 且 `researchRun` 缺席、或 `meta.researchRun.seq < maxSiblingSeq`，即进入只读冷折）；
  4. 先读缓存 `agentPreset` 再判 `isForeignPreset`，跳过外部预设/profile 会话（绝不调用 `cache.write` 擦除其他 profile 的投影列）；
  5. 顶层会话过滤由 `header.parentSession !== undefined` 改为 `header.origin === 'subagent' || header.origin === 'side'`（放行 `rewind` 与历史普通 fork）；
  6. `cache.write` 前双门控：`!'error' in snapshot` 且 `(coldData.persistedEventCount === undefined || coldData.seq <= coldData.persistedEventCount)`（杜绝把内存 synthetic closers 写超磁盘日志）；
  7. `sessionData.open` 透传 `signal`；`catch` 分支先判 `aborted()`；`shouldRenameColdUntitled` 复用已在内存的 `coldData`，消除二次打开；
  8. 评估 `api-session/added`（`kind: 'cached'`）与在飞 `refreshList()` 的 clobber：至少确认缺失 `researchRun` 键本身不被旧 `session.list` 覆写，且避免在有更新结果时被陈旧元数据覆盖（必要时记录上游 feedback 或对关键字段做防护）。
- **先红后绿验证**：先落 S4 中真 `SessionProjectionCache` 过期 `ver: 1` 用例跑红，再合入 S1 转绿；同步修正 `BUG-813` 旧测试桩语义（区分 `migration-required` 0 open 与 `current` 缺 `researchRun` 补折）。

### S2 — 客户端侧栏稳态、F5 恢复与 `pending` 收口
- **触及文件**：`packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx`、`SidebarBrowserSections.tsx`、`packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts`、`packages/deep-research-pack/src/client/contract/workspace-boot.ts`、`startup.ts`
- **核心改动**：
  1. 对 `formatStatus === 'migration-required'` 或已失败的冷会话，`pending` 提示不再承诺「正在等待 Host 的 researchRun 投影」；
  2. 收口 `setOtherExpanded(true)`（仅在用户主动点开/搜索命中，或符合 D2 决策的明确条件时展开；避免点击瞬间从 `pending` 跌入 `other` 时炸开整块折叠抽屉）；
  3. 依据 D3 修复 `ensureProductWorkspace` 在多工作区 F5 刷新时把用户从工作区 B 强踢回工作区 A 空白会话的劫持；
  4. 补充排除 `origin === 'side'`，并确认 `isInternalMethodCoach` 与 S1 对账后 `method-coach-*` 报告恢复可见的协同表现。
- **验证**：`sidebar-partition.spec.ts`、`research-sidebar.spec.ts`（含点击回填状态迁移与 `otherExpanded` 稳态断言）、`workspace-boot.spec.ts`、`product-startup.spec.ts`。

### S3 — 工作区作用域隔离与跨 profile「整理旧对话」止血
- **触及文件**：`packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx`、`packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts`、`packages/deep-research-pack/src/client/start-and-chrome/inbox-model.ts`
- **核心改动**（依据 D1 最终拍板执行）：
  1. 将**用户下拉筛选值 `selectedWorkspacePath`**（保持 `BUG-614` 要求的单工作区返回 `null`）与**侧栏已登记工作区作用域 `registeredWorkspaceCwds` / `sessionIds`** 解耦；
  2. 防止未归组的非研究工程普通对话混入研究侧栏与收件台，**重点阻断 `sidebarSweepOld`（「整理旧对话」）把共享 `~/.dsh` 里其他工程的 7 天旧代码会话批量归档**；
  3. 对虽未归组但确实携带非 `idle` `researchRun` 投影的真实研究会话保留安全可见路径（防止删工作区后研究入口失踪）。
- **验证**：新增单/多工作区混合外部工程会话单测 + `BUG-614` 回归保持绿灯。

### S4 — 真 DSH W2 契约守卫 + `client-load` 过期缓存回归 + 文档同步 + 开发态清理
- **触及文件**：新增或扩写 `tests/vendor/cold-projection-cache.vendor.spec.ts`（或归并至 `tests/pack/contract/host-session-titles.spec.ts`）、`tests/pack/contract/host-projection-plugin.spec.ts`、`tests/cockpit/lib/workspace/sidebar-partition.spec.ts`、`tests/cockpit/client/research-sidebar.spec.ts`、`checks/smoke/client-load-seed.support.ts`、`checks/smoke/client-load.entry.ts`、`docs/contracts/client-ui.md`
- **核心改动**：
  1. 真 `StorageDomain` + `PersistedSessionDataService` + `SessionProjectionCache` + `SessionProjectionRegistry` W2 契约测试：覆盖 `ver: stateVersion - 1`、缺 `researchRun` key、损坏 `val`、`meta.seq` 滞后、`migration-required`（0 open / 0 write）、`interruptedTurnClosers`（0 cache write）、外部 profile 会话（0 cache write 不抹他列）、`rewind` 会话、preset 从 `standard` 切 `lead`、以及负对照（已满血 `ver: current` 触发 0 `open` / 0 `write`）；
  2. 动态 `stateVersion` 升级守卫（自动遍历本包 `researchRun`、`method-library-operation`）；修正 `host-projection-plugin.spec.ts:175` 的误导性注释；
  3. `checks/smoke/client-load-seed.support.ts` 在 `materializeSeedHome` 中种入带真实 `ver: 1` 过期 `researchRun` 的 `storages/session_projcache/sessions/<boundId>.json`；`client-load.entry.ts` 在**点击前**断言 `pending === 0` 且目标报告已在「研究报告」，并抓拍比较点击前后的 `(rowKey → data-sidebar-section, otherExpanded)` 零意外跳变；
  4. 同步 `docs/contracts/client-ui.md` §2.1（记录 `pending` 瞬态契约）与 §5.2（登记冷缓存对账接缝）；
  5. 停止当前运行通道后，执行 `node tools/clean/runtime-clean.ts --prune-home`（先 dry-run 核对再 `--yes`）清掉 `runtime/harness-home/` 里的 8 个历史 smoke 会话目录及孤儿缓存。

---

## 4. 待用户拍板的 4 项边界决策（D1–D4）

| 编号 | 决策问题 | 推荐选项 | 备选与取舍 |
|---|---|---|---|
| **D1** | **共享 `~/.dsh` 下的工作区作用域与未归组会话策略** | **按已登记工作区隔离 + 外部会话单独折叠/隐藏 + `sidebarSweepOld` 永不扫非研究目录**：非 `researchRun` 外部目录会话不混入研究侧栏/收件台，只允许对当前研究工作区归属会话执行「整理旧对话」；携带真实 `researchRun` 的未归组会话仍保留可见。 | A. 严格隐藏所有不在 `workspace.json` 的会话（更干净，但迁移/删工作区后可能暂藏旧普通对话）；B. 仿原生 `ui-workspace` 在底部新增独立折叠「未分组」桶（仍允许看到，但需额外区段且仍要禁扫外部目录）。 |
| **D2** | **`otherExpanded` 自动展开触发边界** | **仅主动切换/搜索命中时展开；重分类瞬变不炸开**：用户从「研究报告/识别中」点选后若会话因状态回填跌入「其他对话」，不自动炸开整个折叠抽屉（顶部高亮或轻提示即可）；仅搜索命中或用户主动点开「其他对话」切换钮、以及已处于稳态 `other` 的历史会话被 F5 恢复时才展开。 | A. 保持现行「只要选中项在 `other` 就展开」（修好 S1 后普通情况不会再跨桶跳，但一旦发生 `finalAvailability: missing` 降级仍会炸开）；B. 永不自动展开（最稳，但搜索命中「其他对话」时体验变差）。 |
| **D3** | **多工作区 F5 刷新 `ensureProductWorkspace` 是否劫持会话** | **尊重当前已登记工作区会话**：F5 恢复的 `dsh.sessions.current` 若属于**任意已登记工作区**（不仅限于记住的产品工作区 A），保持原会话不强切回 A 开空白；仅当无有效会话或会话已删/归档时才回落到产品工作区 A。 | 保持现行「只要不在产品工作区 A 就强踢回 A」（仅适合纯单工作区产品用户，多工作区用户每次 F5 都丢现场）。 |
| **D4** | **落地节奏** | **一次收口全套 S1–S4**（含停通道执行 `--prune-home` 清理开发态 8 个旧冒烟目录，一次提交把主根因、左栏稳态、跨 profile 止血、测试盲区全部补齐）。 | 分两批：先落 S1 + S4 根治 `pending` 与过期缓存守卫，再单开 PR 落 S2 + S3（风险更小，但多一轮验收与发版）。 |
