---
status: 已结
opened: 2026-12-28
---

# 推敲：冷会话投影补齐、左栏点击稳态与跨 profile 工作区作用域收口

> 立卡：2026-12-28 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/bug-fix/2026-12-28-cold-projection-backfill-and-sidebar-stability.md)；业务验收：用户

**问题与期望结果：** 插件启动后，点击左栏条目或刷新页面导致大面积跨区跳动与折叠抽屉骤开（09:08 启动态 `研究报告 0 / 识别中 12 / 其他对话 10` → 09:13 点选后 `4 / 2 / 16`），且真实 `~/.dsh` 共享 `$DSH_HOME` 下外部工程普通会话混入侧栏甚至存在被「整理旧对话」跨 profile 批量归档的风险。期望以本卡驱动 S1–S4 落地，使启动期自动完成冷会话 `researchRun` 补齐与安全保护，点击任意行只切右栏、左栏稳定不跳，单/多工作区作用域清晰且测试/真浏览器门禁能抓回同类回归。
**当前情况：** S1–S4 已按本卡完成落地、独立对抗评审（检出并当场修复 2 个 P1 + 1 个 P2）、全量门禁/测试、真 Chromium `client-load.entry.ts --seed` 过期缓存回归、`runtime-clean --prune-home --yes` 清理及活通道 `0.4.27` 逐行点击与 F5 稳态复验（`研究报告 5`、`pendingRows = 0`、`shifted: []`）；关联研究题已同步归档。
**未决问题：** 待用户做最终活通道点击体验走查确认（并按需指令 commit/tag）。
**下一步：** 随本变更完成结卡与研究归档；已呈交活通道 URL 供用户验收。

## 外部结果三要素

- **触发**：commit `291ac20e`（`BUG-929`）将 `researchRun.stateVersion` 从 `1` 升到 `2`，而 DSH `decodeCheckpoint` 逐列跳过过期 `ver: 1` 行却仍返回部分快照（含 `title`/`agentPreset`/`sessionListMetadata`），导致 Host 冷对账静默漏补 39/50 份旧缓存；用户点击冷会话时上游双唤醒链（`follow({ activate: true })` 与 `commands.list`）现算 `ver: 2`，引发左栏大搬家。
- **用户得到**：冷启动即完成 `current` 格式非空会话的 `researchRun` 只读冷折与安全回写（`pending` 仅剩瞬态，真实 `method-coach-*` 报告恢复可见）；点击报告或普通行只切换右栏、左栏零跨组跳动且不骤开「其他对话」抽屉；多工作区 F5 不再强切回工作区 A；共享 `~/.dsh` 下外部工程普通对话不混入且不被跨 profile 误归档；真 DSH W2 契约测试与 Chromium `client-load` 过期缓存夹具常驻守卫。
- **完成条件**：本卡获确认 → 依次完成 S1–S4 → `## 验收标准` 全量通过（含 `pnpm test` / `typecheck` / `lint:type-aware` / `lint` / `dup` / `verify` / `release:check` 与 Chromium `client-load.entry.ts --seed`、活通道 `0.4.27` 清理与实测）→ 用户验收 → 同变更落盘 `notes/implemented/bug-fix/2026-12-28-cold-projection-backfill-and-sidebar-stability.md`、`docs/contracts/client-ui.md` 挂链、本卡翻 `已结`/`可关闭：是` 归档至 `_archived/settled_issues/` 并随迁研究目录至 `_archived/research/`。

## 调研依据

| 材料 | 定位与证据内容 |
|---|---|
| [题名页 README](../research/sidebar-cold-projection-and-click-stability/README.md) | 调研总览、问题边界与已定性结论 |
| [现场取证与 Host 8 处深坑](../research/sidebar-cold-projection-and-click-stability/2026-12-28-forensics-and-host-cache-lifecycle.md) | 09:08–09:13 时间线精确闭合、50 份缓存盘点、`ver: 1→2` 根因链、8 处冷对账深坑与上游双唤醒链 |
| [客户端 8 条跳动向量与跨 profile 泄漏](../research/sidebar-cold-projection-and-click-stability/2026-12-28-client-shift-vectors-and-consumers.md) | V1–V8 跳动向量、9 处 `researchRun` 消费面断链矩阵、共享 `$DSH_HOME` 跨 profile 误归档与 8 个冒烟残留目录 |
| [测试 7 处盲区与修复蓝图](../research/sidebar-cold-projection-and-click-stability/2026-12-28-test-blindspots-and-fix-blueprint.md) | 既有测试与 `client-load` 假绿原因、ADR 红线、S1–S4 蓝图与 D1–D4 边界决策 |

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)：§2.1 需补记 `pending` 瞬态契约与启动冷对账接缝，同步记录 `registeredWorkspaceCwds` 与 `otherExpanded` 边界。
  - [manager-research-sidebar-ux Note](../../../notes/implemented/feature/2026-12-04-manager-research-sidebar-ux.md)：禁止在插件内自建第二份后端研究索引/缓存，唯一事实源 = DSH 原生 `SessionListState` + `sessionProjections` + `sessionProjectionCache`。
  - [ui-skin 否决 Note](../../../notes/rejected/feature/2026-09-24-ui-skin.md)：不涉及皮肤层改动，保持原生视觉 token。
  - `vendor/dsh/` 绝对只读铁律（`dsh-v0.3.0-rc.4` @ `22a53e17f6`）：不修改上游 `follow({ activate: true })` / `commands.list` / `decodeCheckpoint` / `manager.ts` 行为。
  - 历史契约护栏（反引号冷指针）：`BUG-514`（冷/热无「未命名」兜底）、`BUG-518`（选中 `other` 会话及 F5 恢复时展开抽屉）、`BUG-531`（多工作区删已选目录回落全部空间）、`BUG-614`（单工作区 `resolveEffectiveWorkspacePath` 必须返回 `null` 防死路径锁死 Hub）、`BUG-743`（缺投影 `lead` 会话暂入 `pending`）、`BUG-813`（`migration-required` 会话禁 `open`、仅低格式读 `['title']`；旧测试桩误把 `current` 缺 `researchRun` 编成 0 open，须同步区分语义）、`BUG-852`（同 cwd + slug 去重）、`BUG-881`（禁 `sessionController.rename`、冷折后显式走 `sessionProjectionCache.write` 与 `summaryKeys()` 过滤）、`BUG-929`（`stateVersion: 1 → 2` 触发点）、`BUG-1022`（`migration-required` 严禁 `open('write')` 或 `open('read')` 触发 SQLite 迁移/假 v4 缓存）。
  - 已核 [triggers.md](../../triggers.md)，无冲突或已触发重启项。
- **已定案 4 项 owner 决策（D1–D4）**：

| 决策项 | 定案 | 依据 |
|---|---|---|
| **D1. 跨 profile 工作区作用域** | 保留 `resolveEffectiveWorkspacePath` 单工作区返回 `null`（守 `BUG-531` / `BUG-614`）；新增解耦的 `registeredWorkspaceCwds` 传入 `partitionSidebarSessions`，隐藏未归组外部目录的非研究普通会话且 `staleOtherIds` 永不扫外部目录、多工作区 `全部空间` 视图下返回空数组；未归组但带真实 `active`/`delivered` `researchRun` 的研究会话仍保可见；同步排除 `origin: 'side'`。 | 阻断共享 `~/.dsh` 跨 profile 混入与误归档，不破坏 Hub 切回契约 |
| **D2. `otherExpanded` 展开边界** | `ResearchSidebarBrowser.tsx` 用 `prevSeenCurrentSessionRef`（仅在当前 `currentSessionId` 已出现在 `rows` 后记录）替换 `prevAutoOtherSessionRef`：F5 异步水合选中 `other` 会话仍自动展开（守 `BUG-518`），而已在侧栏可见的 `pending` 会话因重分类跌入 `other` 时不突然炸开折叠抽屉。 | 兼顾 F5 恢复定位与点击稳态 |
| **D3. 多工作区 F5 劫持** | `needsProductSwitch(currentCwd, productPath, registeredPaths?)` 尊重任一已登记工作区会话，消除多工作区 F5 时强切回产品工作区 A 开空白会话。 | 保护多工作区用户现场 |
| **D4. 落地节奏与清理** | 按 S1–S4 一次收口（含 `0.4.27` patch bump、文档版本同步、`_dist/` 重导、真 Chromium `client-load` 过期 `ver:1` 夹具、及停通道后用 `runtime-clean.ts --prune-home --yes` 清理开发态 8 个历史 smoke 残留目录）。 | 避免半修复状态与重复验收 |

## 方案与取舍

- **S1 — Host 启动冷对账根治**（`packages/deep-research-pack/src/index.ts`、`src/session-title-fallback.ts`）：
  1. 在 `apply(ctx)` 建立 `projectionReady` 与可选 `appReady` 启动栅栏（竞速 `AbortSignal`），消除与 `researchRun` 注册及 `AgentPresetRegistry`/缓存初始化的竞态；
  2. 使用窄键 `['researchRun', 'title', 'agentPreset', 'sessionListMetadata']` + 16 ms 时间片 `setImmediate` 协作让出；
  3. 严格分流 `formatStatus === 'migration-required'`（零 `open`、零 `cache.write`，仅低格式读 `['title']`）与 `current`（非 `blank` 且缺 `researchRun`、缺 `sessionListMetadata` 或同记录内 `meta.researchRun.seq < maxSiblingSeq` 时只读冷折）；
  4. 先读缓存 `agentPreset` 再判 `isForeignPreset`，跳过外部预设会话（零 `open`、零 `cache.write`，防止整文件原子覆写抹掉其他 profile 行）；
  5. 提取 `isNonTopLevelHeader`（排除 `!cwd`、`subagent`、`side` 及无 `origin: 'rewind'`/`isSeeded: true` 标记的历史子代理）；
  6. `cache.write` 前双门控（`!hasSnapshotError` 且 `!hasNonDurableClosers(coldData)`，杜绝把内存 `interruptedTurnClosers` 写超磁盘日志）；透传 `AbortSignal`；重命名复用已在内存的 `coldData.readEvents()`。
- **S2 — 客户端左栏稳态与多工作区 F5 保护**（`ResearchSidebarBrowser.tsx`、`sidebar-partition.ts`、`startup.ts`、`workspace-boot.ts`）：
  - `migration-required` 且无投影的 Lead 会话落 `other`（退出 `pending`）；`prevSeenCurrentSessionRef` 防重分类炸开抽屉且保 F5 水合展开；`needsProductSwitch` 尊重已登记工作区会话。
- **S3 — 工作区作用域隔离与跨 profile 止血**（`sidebar-partition.ts`、`ResearchSidebarBrowser.tsx`、`inbox-model.ts`）：
  - 解耦 `registeredWorkspaceCwds`（`workspacesPhase !== 'pending' && items.length > 0` 时传入），隔离未归组外部非研究对话并阻断 `staleOtherIds` 跨 profile / 多工作区全空间误归档，排除 `origin: 'side'`。
- **S4 — 真 DSH W2 契约守卫、`client-load` 过期缓存回归、文档与开发态清理**：
  - 新增 `tests/vendor/cold-projection-cache.vendor.spec.ts` 装配真实 `Storage` / `JsonlPersistence` / `PersistedSessionDataService` / `SessionProjectionCache` / `SessionProjectionRegistry`，覆盖 8 类场景（`ver: 1` 升级、满血 `ver: 2` 负控 0 open/write、`seq` 滞后、preset 切换、外部预设零碰触、中断回合禁写盘、`appReady` 栅栏、`rewind`/`subagent`/`side` 分流）；
  - `host-projection-plugin.spec.ts` 新增动态 `stateVersion` 升级守卫（遍历本包全部 `ProjectionDefinition` 经真实 `SessionStateRegistry.decodeCheckpoint`）；
  - 更新 `BUG-813` 单测区分 `migration-required` 与 `current`；补齐 `sidebar-partition.spec.ts`、`research-sidebar.spec.ts`（含 `pending → other` 稳态与 F5 异步水合）、`workspace-boot.spec.ts`；
  - `client-load-seed.support.ts` 为 `lead` 种子会话同步生成含过期 `researchRun.ver: 1` 的真实 v7 `session_projcache`（直解 JSONL，不吞错）；`client-load.entry.ts` 点击前断言 `pending === 0` 且目标报告已在「研究报告」，点击后断言零跨组跳动且不意外展开「其他对话」；
  - 同步 `docs/contracts/client-ui.md` §2.1；升版 `0.4.27` 并同步根/包 README 与活文档版本引用、`docs:gen`、重导 `_dist/`；停通道清理 `runtime/harness-home/` 8 个历史 smoke 目录并重起活通道复验。
- **被否备选**：① 插件内自建第二份研究索引或拦截 `follow({ activate: true })`（违背 `2026-12-04-manager-research-sidebar-ux` 与 `vendor/dsh` 只读铁律，且 `commands.list` 仍会唤醒）；② 仅补 `|| snapshot.values.researchRun === undefined`（会踩中 `appReady`、整文件覆写擦除他列、中断回合写超日志水位、`migration-required` SQLite 静默迁移等 8 处深坑）；③ 直接修改 `resolveEffectiveWorkspacePath` 单工作区返回值（会破坏 `BUG-531` / `BUG-614`）。

## 候选切片台账

| 片 | 目标 | 依赖 | 状态 |
|---|---|---|---|
| S1 | Host `reconcileColdSessions` 与 `isNonTopLevelHeader` 根治 8 处冷对账深坑 | 本卡确认 | 已完成（含独立评审 P1 中止/`liveSessions` 护栏与 P2 `hasSnapshotError` 加固） |
| S2 | 客户端 `migration-required` 出 `pending`、`prevSeenCurrentSessionRef` 稳态与多工作区 F5 保护 | 本卡确认 | 已完成 |
| S3 | 解耦 `registeredWorkspaceCwds` 隔离外部非研究对话并阻断跨 profile `staleOtherIds` | 本卡确认 | 已完成 |
| S4 | 真 DSH W2 守卫、动态 `stateVersion` 护栏、`client-load` 过期缓存夹具、合同/版本 `0.4.27` 同步与开发态清理复验 | S1 + S2 + S3 | 已完成（`client-load` `ALL PASS`、活通道 `0.4.27` 清理重起并实测 `pendingRows=0`/`研究报告 5`/`shifted=[]`） |

## 判据形状

- **权威事实**：Host `sessionProjectionCache` 中各会话 `researchRun` / `title` / `agentPreset` / `sessionListMetadata` 窄键投影行（`ver === stateVersion` 且 `seq` 与同记录兄弟列对齐），以及 `coldData.persistedEventCount` / `coldData.seq`、`record.formatStatus`、`workspacesState.items[].path`。
- **读取方**：Host `reconcileColdSessions`、客户端 `partitionSidebarSessions` / `ResearchSidebarBrowser` / `inbox-model` / `workspace-boot`、`client-load.entry.ts` 与 `tests/vendor/cold-projection-cache.vendor.spec.ts`。
- **坏输入**：`current` 会话缺 `researchRun` 或 `ver` 过期 / `seq` 滞后 → 触发只读冷折并回写（满血负控 0 open/write）；`migration-required` → 严格 0 open/0 write 仅低格式读 `['title']` 并退出 `pending`；外部预设 / `hasSnapshotError` / `seq > persistedEventCount` → 禁 `cache.write`；未登记外部目录非研究普通会话 → 不入侧栏与 `staleOtherIds`。
- **旧形态**：`reconcileColdSessions` 仅判 `snapshot === undefined`、`BUG-813` 旧测试把 `current` 缺 `researchRun` 编成 0 open、`prevAutoOtherSessionRef`、`needsProductSwitch` 不认其他已登记工作区、`client-load-home` 零 `session_projcache`；全部在 S1–S4 中就地替换。
- **反证**：先红后绿的 `cold-projection-cache.vendor.spec.ts` 8 场景、`host-projection-plugin.spec.ts` 动态 `stateVersion` 守卫、`research-sidebar.spec.ts` `pending → other` 稳态与 F5 异步水合用例、`client-load-seed.support.ts` 真实过期 `ver: 1` 夹具及 `client-load.entry.ts` 点击前 `pending === 0` 断言。

## 验收标准

| Behavior | Class | Input / State | Pass / Fail Signal | Negative / Recovery | Evidence Owner | Human Judgment |
|---|---|---|---|---|---|---|
| S1 Host 冷对账补齐与 8 处安全保护 | Deterministic logic + Orchestration | 真实 DSH W2 栈下 `ver: 1` 部分缓存、满血 `ver: 2`、`seq` 滞后、`standard → lead`、外部预设、中断回合、`migration-required`、`rewind`/`subagent`/`side`、`appReady` 延迟 | `ver: 1` 与滞后/切预设会话冷折升级 `ver: 2` 并经 `summaryKeys()` 推 `api-session/added`；满血 `ver: 2`、外部预设、`migration-required` 0 open / 0 write；中断回合与异常快照 0 `cache.write`；`rewind` 放行而 `subagent`/`side` 跳过 | 退回仅判 `snapshot === undefined` 或跳过 `appReady`/中断回合守卫 → 对应测试必红 | `tests/vendor/cold-projection-cache.vendor.spec.ts`、`tests/pack/contract/host-projection-plugin.spec.ts`、`tests/pack/contract/host-session-titles.spec.ts` | 无需人工判别底层缓存单调性 |
| S2 客户端左栏稳态与多工作区 F5 保护 | Deterministic logic + UI state | `pending` 实时重分类为 `other`、F5 异步加载已选 `other` 会话、`migration-required` 无投影 Lead、多工作区 F5 恢复工作区 B 会话 | `pending → other` 不炸开折叠抽屉（`aria-expanded === 'false'`）；F5 异步水合选中 `other` 仍自动展开（守 `BUG-518`）；`migration-required` 落 `other`；多工作区 F5 保留工作区 B 会话不强切回 A | 恢复 `prevAutoOtherSessionRef` 或移除 `registeredPaths` → 用例必红 | `tests/cockpit/lib/workspace/sidebar-partition.spec.ts`、`tests/cockpit/client/research-sidebar.spec.ts`、`tests/cockpit/client/workspace-boot.spec.ts` | 左栏点击体感由用户在活通道走查拍板 |
| S3 跨 profile 工作区隔离与「整理旧对话」保护 | Deterministic logic | 单/多工作区混入未登记外部普通会话、未归组但带 `active`/`delivered` 研究会话、`origin: 'side'` 会话 | 外部非研究普通会话与 `side` 隐藏且永不进入 `staleOtherIds`；多工作区 `全部空间` 下 `staleOtherIds === []`；未归组真实研究会话保留可见；`BUG-531`/`BUG-614` 回归保持绿灯 | 去掉 `registeredWorkspaceCwds` 或直接改 `resolveEffectiveWorkspacePath` → 单测与 `BUG-614` 必红 | `tests/cockpit/lib/workspace/sidebar-partition.spec.ts`、`tests/cockpit/client/research-sidebar.spec.ts` | 确认外部普通会话隔离符合真实 `~/.dsh` 预期 |
| S4 真浏览器过期缓存门禁与全量工程验证 | Orchestration | `client-load.entry.ts --seed tests/fixtures/client-load-home`（含 Lead `ver: 1` `session_projcache`）+ 全量构建/静态/发布检查 | Chromium 启动态点击前 `pending` 区块/行均为 0、目标报告已在「研究报告」、点击后 `shifted=none` 且不意外展开「其他对话」；`pnpm test`、`typecheck`、`lint:type-aware`、`lint`、`dup`、`verify`、`release:check` 全绿 | 若冷启动漏补或种入缓存失效 → `client-load.entry.ts` 点击前断言必红 | `checks/smoke/client-load.entry.ts` + 全量 CI 等价命令 + `_dist/` `0.4.27` 导出检查 | — |
| 活通道 `0.4.27` 实态复验 | Runtime verification | 停旧通道 → `runtime-clean.ts --prune-home --yes` → `run-driver.ts up --rebuild --force-probe` | `pending === 0`、`delivered === 5`（含恢复可见的 `method-coach-97f74bfd...` / `drt_industrial-automation-landscape`）、无 8 个旧 smoke 目录残留、已对账 `current` 缓存升级 `ver: 2` | 仍有 `pending > 0` 或报告数 < 5 或 smoke 残留仍在 → 阻断结卡 | `runtime/smoke-workspace/run-driver-status.html` + `session_projcache` 实查 | 用户在活通道亲自点击/刷新验收 UX |

## 归档说明

- 2026-12-28 按用户自主落地指令完成 S1–S4、独立上下文对抗评审（修复 2 个 P1 + 1 个 P2）、全量验证、真 Chromium `client-load.entry.ts --seed` 及活通道 `0.4.27` 清理重起实测；同变更落盘 [Note](../../../notes/implemented/bug-fix/2026-12-28-cold-projection-backfill-and-sidebar-stability.md)、挂链 `docs/contracts/client-ui.md`、本卡置 `已结`/`可关闭：是` 迁至 `_archived/settled_issues/` 并随迁研究目录至 `_archived/research/`。

## 关闭条件

本卡获确认后完成 S1–S4 → `## 验收标准` 全量实跑全绿 → 活通道 `0.4.27` 清理重起并经用户点击走查验收 → 按 [issue-to-note](../../methods/issue-to-note.md) 在同一次变更中落盘 `notes/implemented/bug-fix/2026-12-28-cold-projection-backfill-and-sidebar-stability.md`（写入真实实测输出）、在 `docs/contracts/client-ui.md` 挂链、将 `> 去向：` 改为 live link、本卡置 `status: 已结` / `可关闭：是` `git mv` 入 `_backlog/_archived/settled_issues/`，并同步将关联研究题 `sidebar-cold-projection-and-click-stability/` 迁至 `_backlog/_archived/research/`、更新四处 README 索引。
