# Agent Note: 打包门禁、方法库并发、Host 生命周期、纯折算、驾驶舱与触发器全量批修复（BUG-595..639）

Status: implemented
Archived: 2026-12-07

## Problem

继上一批（[BUG-557..594 Note](2026-12-04-cockpit-host-guards-full-bug-batch.md)）之后，全仓排查出跨越六个机制簇的 45 处真实缺陷（含 1 张 P0 打包注入缺失与 44 张 P1 运行/门禁/状态/交互缺陷，逐卡见 [总结项卡](../../../_backlog/_archived/settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)）：

1. **打包注入、通道夹具与门禁契约（`BUG-608..612, 636..639`）**：`package.json` 遗漏 `@deepseek-ai/dsh-client-ui-slots` 导致 `pack.e2e` 红与发布态缺注入；`channel-start.e2e` 静态拷贝清单漏掉 `rebuild-guard.mjs` 且 `run-driver` 丢弃 `DSH_ALLOW_STALE_PROFILE`；`packDepsIssues` 漏扫 ESM `lib/*.js` 静态 `import`；`schema-scan`/`evidence-audit` 把 `_failed.md` 当证据卡且忽略 `.MD`；`run-accept` 在 `critic=light` 仅查 `claims.json` 存在；`stopWeb(undefined)` 在 `cold-start` 清理崩溃；`doctor --dump-config` 无视显式 `--install-anchor`；`review-contract` 按整行豁免未说明空 lens 格。
2. **方法库并发、教练生命周期与文件锁编解码（`BUG-595..598, 617..619`）**：`turn-end` 二次 `settleOperation` 中止 `tool-result` 回读并锁死 UI；保存失败释放 `coachId` 但未保活或重建教练导致重试 30s 卡死；`watchCoach` 断流未清 queued/inFlight 与 `sending`；`edit` 模式 `mergeCoachDraft` 覆盖只读方法名；`upsertMethodEntry` 用原文子串误判默认段落，`setDefaultText` 跳过非规范旧默认标题写入双默认；`withWorkspaceFileLock` 把 `pid<=0` 当存活且死锁抢占存在 TOCTOU 竞态。
3. **Host 会话标题、冷恢复、守卫与启动规范化（`BUG-631..635`）**：活会话 `turn/end` 同步重入 `sessionTitle.rename` 触发 `Session.publicationEntry` 崩溃并中止在途 LLM 命名；`guards` 后置纠偏注入伪装 `source.kind='user'` 污染标题与 `lastPromptAt`；冷回退 `buildProjectionSafeEvents` 漏补旧 `user/message.source` 且缺单条错误隔离；冷 `rename` 后覆盖广播 `agentAvailable:false`；`runStartup` 未用规范 `workspace.path` 致软链下会话全成 `orphan`。
4. **纯运行件解析与折叠计算（`BUG-599, 602, 605, 606, 620, 624, 625, 627`）**：`health.ts` 漏读规范 DSH `tool/result` 块内 `isError`/文本/错误码；`planIndex` 让退场墓碑节点遮蔽接替活节点；`readArtifact`/`parseBriefDocument` 未剥 UTF-8 BOM；`artifactPolicyOf` 与 `CitationHoverLayer` 对 `.MD` 扩展名大小写敏感；`rerunDeclarationOf` 只读首条 `> rerun:` 且拒 `<`；`finalPathOfWithin` 接受深嵌套子目录；`readLatestVerdicts` 缺 `list` 时停在 `r2`；`deriveBusinessBrief` 在 HITL2 隐藏 `conflict`/`unconfirmed` 告警。
5. **驾驶舱观察流与终稿/图谱/配置（`BUG-600, 601, 603, 604, 607, 621, 622, 623, 626`）**：`ResearchHeaderPill` 在 `suppressed` 与悬空回执下误亮绿标；`useStatusFeed` 跨 run 与 v2 rerun 延续旧交付压制停摆横幅，且将不可读/空 `final.md` 标为 `pending`；`research-turn` 在写失败发假里程碑、误匹配非束路径且先选草稿终稿；`ResearchFinalTab` 在 `brief`/`readable` 有效但正文缺席时错锁页、中止时提前提交 `versionRef`、且刷新重载时不失效 `useEvidencePreview`；`GraphVersionRail` 在 `latestSnapshot=null` 渲染 `vnull`；`useConfigFeed` 把 `unreadable` 目录误报为缺 `question.md`。
6. **侧栏、Hub、首屏起步卡与命令/`@` 引用（`BUG-613..616, 628..630`）**：`isPanelActive` 读取废弃 `layout.activePanelId`；删除选中工作区后 `selectedWorkspacePath` 滞留死路径锁死 Hub；`ResearchHubPanel` 打开跨工作区无主归档终稿跳过 `openSession`；`StartCard` 冻结首 inject 的 `workspacePath:null` 并不拦未知 cwd 跨区泄漏；`/research-defaults` 覆盖同组兄弟字段且在 `ready`/冲突时拒绝刷新；`research-references`/`triggers` 丢弃 `archive/`/`_abandoned/` 前缀且漏匹配含 `.` 证据卡。

## Decision

按单一事实源、边界 fail-closed 与并发/生命周期隔离原则全量闭环 45 处缺陷：

1. **打包、驱动与门禁闭合**：[package.json](../../../packages/deep-research-pack/package.json) 声明 `@deepseek-ai/dsh-client-ui-slots`；[channel-start.e2e.mjs](../../../checks/smoke/channel-start.e2e.mjs) 用 `collectChannelClosure` 闭环同步夹具；[run-channel.mjs](../../../checks/lib/channel/run-channel.mjs) 与 [run-driver.mjs](../../../tools/channel/run-driver.mjs) 经 `driverSubprocessEnv` 统一透传 `DSH_ALLOW_STALE_PROFILE`/profile/home/state；[pack-deps.mjs](../../../checks/lib/repo/pack-deps.mjs) 校验 ESM `import`；[schema-scan-core.mjs](../../../checks/lib/gates/schema-scan-core.mjs) 与 [evidence-audit-core.mjs](../../../checks/lib/gates/evidence-audit-core.mjs) 复用 `isEvidenceCardName`；[verdict-audit-core.mjs](../../../checks/lib/gates/verdict-audit-core.mjs) 与 [run-accept.mjs](../../../checks/run-gates/run-accept.mjs) 强制 `critic=light` 核验 `claims.json`；[clean-room-policy.mjs](../../../checks/lib/harness/clean-room-policy.mjs) 与 [cold-start.entry.mjs](../../../checks/smoke/cold-start.entry.mjs) 加固 `stopWeb`；[install-anchor.mjs](../../../packages/deep-research-pack/scripts/lib/install-anchor.mjs) 与 [doctor.mjs](../../../packages/deep-research-pack/scripts/doctor.mjs) 按锚点解析 CLI；[review-contract.mjs](../../../checks/lib/gates/review-contract.mjs) 按格校验豁免说明。
2. **方法库队列、教练、锁与编解码**：[useOperationQueue.ts](../../../packages/deep-research-pack/src/client/method-library/useOperationQueue.ts)、[useDraftState.ts](../../../packages/deep-research-pack/src/client/method-library/useDraftState.ts)、[MethodLibraryView.tsx](../../../packages/deep-research-pack/src/client/MethodLibraryView.tsx) 与 [method-draft.ts](../../../packages/deep-research-pack/src/lib/method-library/method-draft.ts) 锁定 `settlingRef` 收口、复用就绪教练、断流即清队列并用 `lockName` 守护只读名；[method-library-write.ts](../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts) 与 [method-library-io.ts](../../../packages/deep-research-pack/src/method-library-io.ts) 使用 `parseMethodHeading` 严判默认节并在锁内完成 `pid>0` 检查与 `.reclaim` 原子抢占。
3. **Host 标题、守卫、冷恢复与启动**：[src/index.ts](../../../packages/deep-research-pack/src/index.ts) 用 `queueMicrotask` 异步落 `{ kind: 'fallback' }` 事件避免同步重入与中止在途 LLM 命名，并在冷 `rename` 后抑制过期 `agentAvailable:false` 摘要；[guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 为纠偏上下文设专属 `{ kind: 'deep-research-guard' }` source；[session-log-fallback.ts](../../../packages/deep-research-pack/src/session-log-fallback.ts) 补齐缺失 `source` 并逐条隔离异常；[startup/index.ts](../../../packages/deep-research-pack/src/startup/index.ts) 统一消费规范 `workspace.path`。
4. **纯运行件解析与折叠**：[health.ts](../../../packages/deep-research-pack/src/lib/run/health.ts)、[plan-index.ts](../../../packages/deep-research-pack/src/lib/plan/plan-index.ts)、[artifact-read.ts](../../../packages/deep-research-pack/src/lib/run/artifact-read.ts)、[brief-schema.ts](../../../packages/deep-research-pack/src/lib/run/brief-schema.ts)、[run-version.ts](../../../packages/deep-research-pack/src/lib/run/run-version.ts)、[final-target.ts](../../../packages/deep-research-pack/src/lib/run/final-target.ts)、[claims-verdicts.ts](../../../packages/deep-research-pack/src/lib/run/claims-verdicts.ts)、[brief-fold.ts](../../../packages/deep-research-pack/src/lib/run/brief-fold.ts) 与 [run-context.ts](../../../packages/deep-research-pack/src/lib/run/run-context.ts) 修齐 BOM、大小写、墓碑覆盖、高轮次 `verdicts` 与严格路径约束。
5. **驾驶舱观察流、面板、命令与 `@` 引用**：[ResearchHeaderPill.tsx](../../../packages/deep-research-pack/src/client/ResearchHeaderPill.tsx)、[useStatusFeed.ts](../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts)、[research-turn.ts](../../../packages/deep-research-pack/src/client/research-turn.ts)、[ResearchFinalTab.tsx](../../../packages/deep-research-pack/src/client/ResearchFinalTab.tsx)、[useEvidencePreview.ts](../../../packages/deep-research-pack/src/client/research-final/useEvidencePreview.ts)、[CitationHoverLayer.tsx](../../../packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx)、[GraphVersionRail.tsx](../../../packages/deep-research-pack/src/client/research-graph/GraphVersionRail.tsx)、`useConfigFeed.ts`（已于 V5.5 随配置页签退役并收归 [ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/ResearchHubPanel.tsx)）、[research-sidebar-wiring.ts](../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts)、[ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)、[StartCard.tsx](../../../packages/deep-research-pack/src/client/StartCard.tsx)、[research-references.ts](../../../packages/deep-research-pack/src/lib/events/research-references.ts)、[research-commands.ts](../../../packages/deep-research-pack/src/client/research-commands.ts) 与 [research-triggers.tsx](../../../packages/deep-research-pack/src/client/research-triggers.tsx) 完成全量对齐（含 `loadEpoch` / `cacheEpoch` 与 `candidates.find` 终稿选择，并对齐 `useStatusFeed` 的 `.MD` 计数与 `StartCard` 跨工作区 `rowCwd` 过滤）。

## Alternatives considered

- 在 `mergeDefaults` 内部把 `output`/`source` 改成深合并：`tests/pack/defaults/research-defaults.spec.mjs` 明确锁定 `mergeDefaults` 的块级替换语义；改为在 `defaultsCommandLineForOption` / `research-commands.ts` 传入当前快照保留兄弟字段，保持与既有 `/research-defaults unset` 和纯函数契约一致。
- 为过限 `.tsx`/`.mjs` 直接向尺寸债务表追加豁免：超出仅 3–23 行，直接通过提取/精简保持零新增文件尺寸债务。

## Verification

- 构建与静态门禁：`pnpm --filter dsh-deep-research-pack build`、`pnpm typecheck`、`pnpm lint`、`node tools/release/export-dist.mjs`、`pnpm docs:check` 全绿。
- 回归与裁决：`pnpm test:checks`、`pnpm test:silent`、`pnpm test:vendor`、`node checks/smoke/pack.e2e.mjs`、`node checks/smoke/doctor.e2e.mjs`、`node checks/smoke/channel-start.e2e.mjs`、`pnpm verify` 与 `pnpm release:check` 均在本轮最终编辑后复跑通过（宿主机负载 `2.83 > 1.5` 导致 `client-load.entry` 返回 exit 2 `NOT-RUN`，不计通过）。

## Related

- 归档总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../_backlog/_archived/settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 现行契约：[client-ui](../../../docs/contracts/client-ui.md)
- 守卫台账：[ledger.json](../../../tests/fixtures/guard-ledger/ledger.json)

## Consequences

- 所有 `@deepseek-ai/*` 外部依赖、`research-turn` 容器路径与 `.MD`/BOM/`_failed.md` 边界收归唯一正本解析；
- 新增的 45 条回归与结构门禁已全部进入 `tests/fixtures/guard-ledger/ledger.json`（其中 `BUG-608`/`BUG-609` 归 `smoke-only`），防止同构缺陷回潮。
