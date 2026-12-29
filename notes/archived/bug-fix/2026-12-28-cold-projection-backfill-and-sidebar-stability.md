# Agent Note: 冷会话投影补齐、左栏点击稳态与跨 profile 工作区作用域收口

Status: implemented
Archived: 2026-12-30

## Problem

插件启动后点击左栏「研究档案识别中」条目，左栏出现跨区大搬家与抽屉骤开（09:08 启动态 `研究报告 0 / 识别中 12 / 其他对话 10` → 09:13 点选后 `4 / 2 / 16`）。现场取证与四路源码核查确认了叠加根因与工程隐患：

1. **主缺陷（`researchRun` `stateVersion: 1 → 2` 部分缓存命中漏补）**：commit `291ac20e`（`BUG-929`）将 `researchRunProjectionDefinition.stateVersion` 升至 `2` 后，DSH `decodeCheckpoint` / `decodeRows`（`vendor/dsh/packages/core/session-data/src/state.ts`）按 key 逐列跳过过期 `ver: 1` 行，但只要 `title` / `agentPreset` / `sessionListMetadata` 有效仍返回非 `undefined` 的部分快照。旧 `reconcileColdSessions` 仅判断 `snapshot === undefined`，静默漏补盘上 39/50 份旧缓存，导致 4 份真实报告与 1 份被 `isInternalMethodCoach` 吞掉的 `method-coach-97f74bfd` 报告在冷启动时丢失 `researchRun`。用户点击冷会话时，上游双唤醒链（`SessionEventStream.follow({ activate: true })` 与 `ui-commands` `remote.commands.list(agent)`）触发 `agents.resume()` 现算 `ver: 2`，引发“点一下左边大搬家一次”。
2. **Host 冷对账 8 处深坑**：未等 `researchRun` 注册与 `appReady` / `sessionProjectionCache` 就绪；`sessionProjectionCache.write()` 为整文件原子替换而非 merge（早写或写外部 profile 会话会永久擦除他列）；`openRead` 在内存补入非持久 `interruptedTurnClosers`（`seq > persistedEventCount`）时写盘破坏单调性；`formatStatus === 'migration-required'` 未禁 `open('read')`（JSONL 会写假 v4 缓存，SQLite 会触发静默写盘迁移）；冻结 `header.agentPreset` 早退漏掉 preset 切换；`header.parentSession !== undefined` 误杀 `origin: 'rewind'` 顶层会话；全量 `keys = undefined` 零 yield 阻塞事件循环且未透传 `AbortSignal`；未检同记录内 `meta.researchRun.seq` 滞后；另经交付前独立评审检出 `readColdProjection` 成功后缺中止校验与 `cache.write` 前缺 `liveSessions` / `!aborted()` 竞态护栏。
3. **客户端稳态与跨 profile 风险**：已选中的 `pending` 会话因重分类跌入 `other` 时 `setOtherExpanded(true)` 突然炸开折叠抽屉；`migration-required` 会话卡在 `pending`；多工作区下 F5 刷新 `ensureProductWorkspace` 把工作区 B 会话强踢回产品工作区 A 开空白会话；单工作区下 `resolveEffectiveWorkspacePath` 按 `BUG-614` 返回 `null` 导致外部/冒烟会话全倾倒进侧栏，`sidebarSweepOld`（「整理旧对话」）在共享 `$DSH_HOME` 下存在跨 profile 批量归档风险。
4. **测试与真浏览器门禁盲区**：既有单测全部手工桩 `getProjectionsFromCache`（且旧 `BUG-813` 把缺 `researchRun` 的 `current` 缓存编成 0 open），`host-projection-plugin.spec.ts` 绕过 `decodeRows`，`tests/fixtures/client-load-home/` 零 `session_projcache` 文件，`client-load.entry.ts` 先点后验且旧 `shiftedRows` 过滤掉了跌入折叠 `other` 的行。

## Decision

1. **S1 · Host 冷对账根治（`packages/deep-research-pack/src/index.ts`、`src/session-title-fallback.ts`）**：
   - 在 `apply(ctx)` 建立 `projectionReady` 与可选 `appReady` 显式启动栅栏（竞速 `AbortSignal`，动态读取 `appReady` 避免向 `lib/types/index.d.ts` 引入未声明 peer）；
   - 使用窄键 `['researchRun', 'title', 'agentPreset', 'sessionListMetadata']` 与 16 ms `setImmediate` 协作让出；
   - 严格分流 `formatStatus === 'migration-required'`（零 `open`、零 `cache.write`，仅低格式读 `['title']`）与 `current`（非 `blank` 且缺 `researchRun`、缺 `sessionListMetadata` 或同记录内 `meta.researchRun.seq < maxSiblingSeq` 时只读冷折）；
   - 先读缓存 `agentPreset` 再判 `isForeignPreset`，外部预设会话零 `open`、零 `cache.write`；
   - 提取 `isNonTopLevelHeader`（排除 `!cwd`、`subagent`、`side` 及无 `origin: 'rewind'`/`isSeeded: true` 标记的历史子代理）；
   - `hasSnapshotError` 同时检测 `'error' in snapshot`（覆盖抛出 `undefined`）与 `meta[key].error === true`（覆盖 Host-only 停转单元）；
   - `readColdProjection` 返回后立即校验 `if (aborted()) return`；`cache.write` 前四重门控（`!foldHasError && !hasNonDurableClosers(coldData) && !aborted() && liveSessions?.get(header.id) === undefined`），杜绝中止后写盘与旧冷快照回滚并发激活的活会话；透传 `AbortSignal`，重命名复用已在内存的 `coldData.readEvents()`。
2. **S2 · 客户端侧栏稳态与 F5 多工作区保护（`ResearchSidebarBrowser.tsx`、`sidebar-partition.ts`、`startup.ts`、`workspace-boot.ts`）**：
   - `migration-required` 且无投影的 Lead 会话落 `other`（退出 `pending`）；
   - 以 `prevSeenCurrentSessionRef`（仅在 `currentSessionId === undefined` 或已出现在 `rows` 后记录）替换 `prevAutoOtherSessionRef`：F5 异步加载恢复选中 `other` 会话仍自动展开（守 `BUG-518`），而已在侧栏可见的 `pending` 会话因重分类跌入 `other` 时不炸开抽屉；
   - `needsProductSwitch(currentCwd, productPath, registeredPaths?)` 尊重任一已登记工作区会话，消除多工作区 F5 强切回产品工作区 A。
3. **S3 · 工作区作用域隔离与跨 profile 止血（`sidebar-partition.ts`、`ResearchSidebarBrowser.tsx`、`inbox-model.ts`）**：
   - 保持 `resolveEffectiveWorkspacePath` 单工作区返回 `null`（守 `BUG-531` / `BUG-614`），新增独立的 `registeredWorkspaceCwds` 传入 `partitionSidebarSessions`（`workspacesPhase !== 'pending' && items.length > 0` 时传入）；
   - 未归组外部目录的非研究普通会话不混入侧栏；保留未归组但携带真实 `active`/`delivered` `researchRun` 的研究会话可见；排除 `origin: 'side'`（含 `inbox-model.ts`）；
   - `staleOtherIds`（「整理旧对话」）在多工作区 `全部空间` 视图下为空，且永不扫未登记外部目录。
4. **S4 · 真实 DSH W2 守卫、`client-load` 过期缓存夹具、合同与 `0.4.27` 发版面同步**：
   - 新增 `tests/vendor/cold-projection-cache.vendor.spec.ts` 装配真实 `Storage` / `JsonlPersistence` / `PersistedSessionDataService` / `SessionProjectionCache` / `SessionProjectionRegistry`，覆盖 8 类场景（`ver: 1` 过期升级与 `summaryKeys()` 广播、满血 `ver: 2` 负控 0 open/write、`seq` 滞后、preset 切换、外部预设零碰触保他列、中断回合禁写盘、`appReady` 栅栏、`rewind`/`subagent`/`side` 分流），以完成日志 Promise 替代固定 sleep；
   - `host-projection-plugin.spec.ts` 新增动态 `stateVersion` 升级守卫，覆盖本包全部 `ProjectionDefinition`（`researchRun`、`method-library-operation`）经真实 `SessionStateRegistry.decodeCheckpoint`；
   - 更新 `BUG-813` 单测区分 `migration-required`（仅读 `['title']`、0 open）与 `current`（缺 `researchRun` 补折），并将 `tests/pack/contract/host-session-titles.spec.ts` 1 条 stale 逃逸豁免从 `checks/type-escape-baseline.json` 销账（`packages/deep-research-pack/src` 与新测试零新增逃逸）；
   - `client-load-seed.support.ts` 为 Lead 种子会话同步生成真实 `ver: 1` 过期 v7 `session_projcache`；`client-load.entry.ts` 点击前断言 `pending === 0` 且目标报告已在「研究报告」，点击后将 `afterClick.sections[key] !== sec`（含跌入折叠 `other` 变 `unmounted/collapsed`）一律判红；
   - 升版 `0.4.27`（同步根/包/mcp `package.json`、README、活文档、`docs:gen`、重导 `_dist/`），同步 `docs/contracts/client-ui.md` §2.1 与 §7，清理 `runtime/harness-home/` 8 个历史 smoke 目录并重起活通道。

## Alternatives considered

- **插件内自建第二份研究索引或拦截 DSH `follow({ activate: true })`**：违背 `2026-12-04-manager-research-sidebar-ux` 与 `vendor/dsh` 只读铁律，且 `ui-commands` `commands.list` 同样唤醒冷会话；拒绝。
- **仅在 `reconcileColdSessions` 补 `|| snapshot.values.researchRun === undefined`**：会撞上 `appReady` 未就绪、整文件覆写擦除他列、中断回合写超日志水位、`migration-required` 假 v4 缓存投毒与 SQLite 静默迁移等 8 处深坑；拒绝。
- **直接修改 `resolveEffectiveWorkspacePath` 单工作区返回具体路径**：会破坏 `BUG-531` / `BUG-614` 防死路径锁死 `ResearchHubPanel` 的契约；改以解耦 `registeredWorkspaceCwds` 实现隔离。

## Consequences

- `researchRun` 或 `method-library-operation` 未来再升 `stateVersion` 时，启动冷对账与 `client-load.entry.ts --seed` 过期缓存夹具均能自动补齐或立刻拦红。
- 真实 `~/.dsh` 多项目用户隔离了其他工程非研究普通会话且阻断「整理旧对话」跨 profile 误归档；多工作区 F5 刷新保留已登记工作区会话。
- 开发态版本升至 `0.4.27` 并重导 `_dist/`；本地 `runtime/harness-home/` 的 8 个历史 smoke 残留目录与孤儿缓存经 `runtime-clean.ts --prune-home --yes` 清除（删除 51 项、失败 0 项）。
- `checks/type-escape-baseline.json` 净减 1 条 stale 豁免，零新增抑制。

## Verification

- **先红后绿基线**（未改生产代码前实跑）：`tests/vendor/cold-projection-cache.vendor.spec.ts` 红（`1 !== 2`）、`host-session-titles.spec.ts` `BUG-813` 红（`lowerKeyCalls: [undefined, undefined]`）、`sidebar-partition.spec.ts` pending 矩阵红（`'pending' !== 'other'`）、`workspace-boot.spec.ts` 多工作区 F5 红（`['w-a']` vs `[]`）。
- **构建与导出**：`pnpm build`、`node tools/record/render-overlay.ts`、`pnpm docs:gen`、`node tools/release/export-dist.ts` 全绿（`dsh-deep-research-pack-0.4.27.tgz`、834 files、`安装手册.md` `0.4.27`、`market.json`）。
- **全量验证套**（最终闭环后实跑）：`pnpm verify`（66/66 PASS）、`pnpm test`、`pnpm typecheck`（5 份 tsconfig 0 错误）、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（541 files / 129,995 lines / 0 clones）、`pnpm release:check`（`OK version=0.4.27 tag=0.4.26（annotated）`）。
- **真 Chromium 浏览器神谕（含 P1 修复后加固 `shiftedRows`）**：`node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home` → `ALL PASS`（`点击前启动态无残留「研究档案识别中」 sections=0 rows=0`；`点击前目标报告已凭冷对账位于「研究报告」`；`点击报告后左栏零跨组跳动且不意外展开「其他对话」 shifted=none other=false->false`）。
- **活通道 `0.4.27` 实测（端口 `3083`）**：`run-driver.ts up --rebuild --force-probe` `GREEN`（`http://127.0.0.1:3083/?token=i1-eCEtts94u8fXVlieoFMouFHK8fhTTdWf_-IDBGoE`）；`run-driver-status.png` 目检与 `session_projcache` 实查确认冷启动 `研究报告 5`（含恢复可见的 `method-coach-97f74bfd-8957-4272-9b35-659ea07d0016` / `drt_industrial-automation-landscape`、`ver: 2`、`delivered`）、`pendingRows = 0`、`其他对话 1`（折叠）、7/7 顶层会话 `ver: 2`（剩余 13/13 `ver: 1` 全为 `subagent: true`）；Playwright 逐一点开全部 5 份报告及 F5 刷新实测均 `shifted: []`、`otherExpanded: false->false`、`AFTER F5 pendingRows: 0 shiftedFromBoot: []`。
- **交付前独立上下文对抗评审**：只读子代理 `Delivery Diff Auditor`（隔离上下文）审阅全部 diff 后检出 2 个 P1（`readColdProjection` 后缺中止校验与 `cache.write` 缺 `liveSessions`/中止护栏；`client-load.entry.ts` `shiftedRows` 过滤跌入折叠 `other` 的行）与 1 个 P2（`hasSnapshotError` Host-only/抛 `undefined` 边界），均已当场修复并重构建、重导 `_dist/`、复跑 Chromium 与重启活通道复验；同时确认 `vendor/dsh` 零改动、`type-escape-baseline.json` 净减 8 行、`src/client/` 零未本地化 CJK。
- **显式未覆盖边界**：① 独立评审为同厂商模型隔离上下文子代理（无跨厂商异源复核）；② 客户端 `api-session/added`（`kind: 'cached'`）与在飞 `refreshList()` 重叠时，只读上游 `manager.ts` 仍可能以旧 `session.list` 覆盖同名已存在 key（仅对旧响应完全缺席的过期 `researchRun` 免疫）；③ `parentSession !== undefined && isSeeded === true`（非 `rewind`）与 `migration-required` 未在 W2 真实栈测试中单独造盘复测（前者走 `isNonTopLevelHeader` 单测逻辑，后者在 `host-session-titles.spec.ts` `BUG-813` 覆盖）；④ `normalizeWorkspaceCwd` 重复与 `panelActive` 切换复位 `prevSeenCurrentSessionRef` 属 P2 非阻塞项，留作后续顺手收口。
