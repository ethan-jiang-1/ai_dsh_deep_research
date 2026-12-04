---
status: 已结
opened: 2026-12-05
closed: 2026-12-05
---

# 推敲：打包门禁、方法库并发、Host 生命周期、纯折算与驾驶舱跨面批修复（BUG-595…639）

> 立卡：2026-12-05 ｜ 结项：2026-12-05 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md`（用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动）
> 对象：`_backlog/bugs/` 中 `BUG-595`–`BUG-639` 全部 45 张活跃缺陷卡。

**问题与期望结果：** 按六个根因簇系统收口 45 处真实缺陷（含 1 张 P0 打包注入缺失、8 张门禁/冒烟/清理/锚点契约缺陷、7 张方法库并发/教练状态与锁编解码缺陷、5 张 Host 会话生命周期/冷恢复/守卫/路径规范化缺陷、8 张纯运行件解析与折叠计算缺陷、9 张驾驶舱状态/回合/终稿/图谱/配置流缺陷、7 张侧栏/Hub/首屏/命令与 `@` 引用缺陷）。全量以红→绿回归、永久守卫与台账对账、构建/类型/静态检查与全量验证闭环归档。

## 聚类总表（按机制归簇）

| 卡 | 症状摘要 | 表面 / 边界 | 共有根因簇 | 严重级 | 处置 |
|---|---|---|---|---|---|
| [BUG-608](../fixed_bugs/BUG-608-package-json-missing-dsh-client-ui-slots-breaks-pack-e2e.md) | `package.json` 漏列 `@deepseek-ai/dsh-client-ui-slots` 致 `pack.e2e` 红 | `package.json` / `pack.e2e` | 簇 1A：打包依赖闭包与夹具同步 | P0 | 已修 |
| [BUG-609](../fixed_bugs/BUG-609-channel-start-e2e-fixture-missing-rebuild-guard-crashes.md) | `channel-start.e2e` 隔离夹具漏拷 `rebuild-guard.mjs` 崩溃 | `checks/smoke/channel-start.e2e.mjs` / `run-driver.mjs` | 簇 1A：打包依赖闭包与夹具同步 | P1 | 已修 |
| [BUG-610](../fixed_bugs/BUG-610-pack-deps-ignores-static-esm-imports-in-js-bundles.md) | `packDepsIssues` 对 ESM `jsTexts` 漏扫静态 `import` | `checks/lib/repo/pack-deps.mjs` | 簇 1A：打包依赖闭包与夹具同步 | P1 | 已修 |
| [BUG-611](../fixed_bugs/BUG-611-gates-treat-evidence-failed-sentinel-as-evidence-card.md) | `schema-scan`/`evidence-audit` 把 `_failed.md` 当证据卡 | `schema-scan-core.mjs` / `evidence-audit-core.mjs` | 簇 1B：运行门禁契约盲区 | P1 | 已修 |
| [BUG-612](../fixed_bugs/BUG-612-run-accept-only-checks-exists-for-claims-json-under-light-critic.md) | `run-accept` 在 `critic=light` 时仅查 `claims.json` 存在 | `verdict-audit-core.mjs` / `checks/run-gates/run-accept.mjs` | 簇 1B：运行门禁契约盲区 | P1 | 已修 |
| [BUG-636](../fixed_bugs/BUG-636-stop-web-crashes-on-undefined-in-cold-start-finally.md) | `stopWeb(undefined)` 在 `cold-start` 清理抛错泄漏资源 | `clean-room-policy.mjs` / `cold-start.entry.mjs` | 簇 1B：运行门禁契约盲区 | P1 | 已修 |
| [BUG-637](../fixed_bugs/BUG-637-run-driver-drops-dsh-allow-stale-profile-env-on-spawn.md) | `run-driver.mjs` 丢弃 `DSH_ALLOW_STALE_PROFILE` 子进程环境 | `run-channel.mjs` / `run-driver.mjs` | 簇 1A：打包依赖闭包与夹具同步 | P1 | 已修 |
| [BUG-638](../fixed_bugs/BUG-638-doctor-dump-config-ignores-install-anchor-uses-path-only.md) | `doctor --dump-config` 无视显式 `--install-anchor` 仅查 PATH | `install-anchor.mjs` / `doctor.mjs` | 簇 1B：运行门禁契约盲区 | P1 | 已修 |
| [BUG-639](../fixed_bugs/BUG-639-review-contract-coverage-row-join-exempts-unexplained-blank-lens-cells.md) | `review-contract coverageIssues` 整行豁免未说明空 lens 格 | `checks/lib/gates/review-contract.mjs` | 簇 1B：运行门禁契约盲区 | P1 | 已修 |
| [BUG-595](../fixed_bugs/BUG-595-method-library-turn-end-aborts-tool-result-read-locks-ui.md) | `turn-end` 二次 `settleOperation` 中止 `tool-result` 回读锁死 UI | `MethodLibraryView.tsx` / `useOperationQueue.ts` | 簇 2A：方法库操作队列与教练生命周期 | P1 | 已修 |
| [BUG-596](../fixed_bugs/BUG-596-method-library-release-coach-on-failure-bricks-save-retry.md) | 失败释放 `coachId` 但未保活/重挂载教练面板卡死重试 | `useDraftState.ts` / `useOperationQueue.ts` | 簇 2A：方法库操作队列与教练生命周期 | P1 | 已修 |
| [BUG-598](../fixed_bugs/BUG-598-method-library-coach-draft-overwrites-readonly-name-in-edit.md) | `mergeCoachDraft` 在 `edit` 模式覆盖 `readOnly` 方法名 | `method-draft.ts` / `MethodLibraryView.tsx` | 簇 2A：方法库操作队列与教练生命周期 | P1 | 已修 |
| [BUG-618](../fixed_bugs/BUG-618-method-library-watch-coach-drop-leaves-sending-wedged.md) | `watchCoach` 断流报错未复位 queued/`inFlight`/`sending` | `MethodLibraryView.tsx` | 簇 2A：方法库操作队列与教练生命周期 | P1 | 已修 |
| [BUG-597](../fixed_bugs/BUG-597-method-library-upsert-provenance-default-marker-corrupts-disk.md) | `upsertMethodEntry` 用子串判默认致出处含标记时落盘双默认 | `method-library-write.ts` | 簇 2B：方法库编解码与文件锁竞态 | P1 | 已修 |
| [BUG-617](../fixed_bugs/BUG-617-with-workspace-file-lock-stale-takeover-toctou-race.md) | `withWorkspaceFileLock` 死锁抢占 TOCTOU 竞态与 `pid<=0` 假活 | `method-library-io.ts` | 簇 2B：方法库编解码与文件锁竞态 | P1 | 已修 |
| [BUG-619](../fixed_bugs/BUG-619-method-library-set-default-leaves-dual-defaults-on-non-wellformed-heading.md) | `setDefaultText` 跳过非规范旧默认标题先写双默认再报错 | `method-library-write.ts` | 簇 2B：方法库编解码与文件锁竞态 | P1 | 已修 |
| [BUG-631](../fixed_bugs/BUG-631-live-turn-end-title-fallback-crashes-on-session-append-reentrancy.md) | `turn/end` 同步重入 `sessionTitle.rename` 触发 `session.append` 崩溃 | `src/index.ts` | 簇 3：Host 生命周期、冷恢复与守卫 | P1 | 已修 |
| [BUG-632](../fixed_bugs/BUG-632-guards-remediation-impersonates-user-message-source.md) | `guards` 后置纠偏 `UserMessage` 伪装 `kind:'user'` 污染标题与时间 | `src/guards/index.ts` | 簇 3：Host 生命周期、冷恢复与守卫 | P1 | 已修 |
| [BUG-633](../fixed_bugs/BUG-633-cold-fallback-build-safe-events-crashes-on-legacy-user-message.md) | 冷回退 `buildProjectionSafeEvents` 漏规范旧 `user/message` 致崩溃 | `src/session-log-fallback.ts` / `src/index.ts` | 簇 3：Host 生命周期、冷恢复与守卫 | P1 | 已修 |
| [BUG-634](../fixed_bugs/BUG-634-cold-rename-emits-stale-agent-available-false-summary.md) | 冷对账 `rename` 后覆盖广播 `agentAvailable:false` 摘要 | `src/index.ts` | 簇 3：Host 生命周期、冷恢复与守卫 | P1 | 已修 |
| [BUG-635](../fixed_bugs/BUG-635-run-startup-ignores-canonical-workspace-path-breaks-symlink-match.md) | `runStartup` 忽略规范化 `workspace.path` 致软链会话全成 `orphan` | `src/startup/index.ts` | 簇 3：Host 生命周期、冷恢复与守卫 | P1 | 已修 |
| [BUG-599](../fixed_bugs/BUG-599-health-misses-canonical-dsh-tool-result-errors.md) | `health.ts` 漏读规范 DSH `tool/result` 块内 `isError`/正文/错误码 | `src/lib/run/health.ts` | 簇 4：纯运行件解析与折叠计算 | P1 | 已修 |
| [BUG-602](../fixed_bugs/BUG-602-plan-index-tombstone-task-id-shadows-active-node.md) | `planIndex` 将退场墓碑行优先写入 `byTaskId` 遮蔽接替活节点 | `src/lib/plan/plan-index.ts` | 簇 4：纯运行件解析与折叠计算 | P1 | 已修 |
| [BUG-605](../fixed_bugs/BUG-605-read-artifact-bom-before-json-parse-breaks-review-and-brief.md) | `readArtifact`/`parseBriefDocument` 未剥 UTF-8 BOM 即 `JSON.parse` | `src/lib/run/artifact-read.ts` / `brief-schema.ts` | 簇 4：纯运行件解析与折叠计算 | P1 | 已修 |
| [BUG-606](../fixed_bugs/BUG-606-artifact-policy-case-sensitive-md-breaks-uppercase-evidence-cards.md) | `artifactPolicyOf` 与 `CitationHoverLayer` 对 `.MD` 大小写敏感 | `artifact-read.ts` / `CitationHoverLayer.tsx` | 簇 4：纯运行件解析与折叠计算 | P1 | 已修 |
| [BUG-620](../fixed_bugs/BUG-620-rerun-declaration-picks-first-line-and-rejects-angle-bracket.md) | `rerunDeclarationOf` 只取首条 `> rerun:` 且拒 `<` 错判活跃重跑 | `src/lib/run/run-version.ts` | 簇 4：纯运行件解析与折叠计算 | P1 | 已修 |
| [BUG-624](../fixed_bugs/BUG-624-final-path-of-within-aliases-nested-cwd-subdirs-to-root-bundle.md) | `finalPathOfWithin` 把工作区内嵌套子目录别名到根 `drt_x` 终稿 | `src/lib/run/final-target.ts` | 簇 4：纯运行件解析与折叠计算 | P1 | 已修 |
| [BUG-625](../fixed_bugs/BUG-625-read-latest-verdicts-without-list-ignores-round-3-plus.md) | `readLatestVerdicts` 无 `view.list` 时只读 `r1`/`r2` 漏 `r3+` | `src/lib/run/claims-verdicts.ts` | 簇 4：纯运行件解析与折叠计算 | P1 | 已修 |
| [BUG-627](../fixed_bugs/BUG-627-derive-business-brief-hides-conflict-and-unconfirmed-review-in-hitl2.md) | `deriveBusinessBrief` 在 HITL2 隐藏 `conflict`/`unconfirmed` 告警 | `src/lib/run/brief-fold.ts` | 簇 4：纯运行件解析与折叠计算 | P1 | 已修 |
| [BUG-600](../fixed_bugs/BUG-600-header-pill-false-green-on-suppressed-kickoff-and-dangling-receipt.md) | `ResearchHeaderPill` 在 `suppressed` 与悬空回执下误亮绿标 | `ResearchHeaderPill.tsx` | 簇 5：驾驶舱状态/回合/终稿/图谱/配置流 | P1 | 已修 |
| [BUG-601](../fixed_bugs/BUG-601-status-feed-false-delivered-across-runs-and-v2-rerun.md) | `useStatusFeed` 跨 run 与 v2 rerun 延续旧交付假绿并压制停摆横幅 | `useStatusFeed.ts` / `final-target.ts` | 簇 5：驾驶舱状态/回合/终稿/图谱/配置流 | P1 | 已修 |
| [BUG-603](../fixed_bugs/BUG-603-status-feed-unreadable-final-renders-pending-instead-of-unknown.md) | `useStatusFeed` 将不可读或空 `final.md` 误报 `pending` 而非 `unknown` | `useStatusFeed.ts` | 簇 5：驾驶舱状态/回合/终稿/图谱/配置流 | P1 | 已修 |
| [BUG-604](../fixed_bugs/BUG-604-final-tab-bricks-to-final-unread-when-brief-and-reader-valid-but-body-absent.md) | `ResearchFinalTab` 在 `brief`/`readable` 有效但正文缺席时锁死整页 | `ResearchFinalTab.tsx` | 簇 5：驾驶舱状态/回合/终稿/图谱/配置流 | P1 | 已修 |
| [BUG-607](../fixed_bugs/BUG-607-final-tab-eager-version-ref-commit-strands-stale-artifact-on-abort.md) | `ResearchFinalTab` 中止 `load` 前提前提交 `versionRef` 滞留旧稿 | `ResearchFinalTab.tsx` | 簇 5：驾驶舱状态/回合/终稿/图谱/配置流 | P1 | 已修 |
| [BUG-621](../fixed_bugs/BUG-621-research-turn-false-milestones-on-failed-writes-and-draft-final.md) | `research-turn` 在写失败发假里程碑、误匹配非束路径且先选草稿终稿 | `research-turn.ts` / `run-context.ts` | 簇 5：驾驶舱状态/回合/终稿/图谱/配置流 | P1 | 已修 |
| [BUG-622](../fixed_bugs/BUG-622-graph-version-rail-renders-vnull-and-noop-diff-on-same-version.md) | `GraphVersionRail` 在 `latestSnapshot=null` 仍渲染 `vnull` 与空转 diff | `GraphVersionRail.tsx` | 簇 5：驾驶舱状态/回合/终稿/图谱/配置流 | P1 | 已修 |
| [BUG-623](../fixed_bugs/BUG-623-use-config-feed-misreports-unreadable-bundle-as-missing-question.md) | `useConfigFeed` 把目录 `unreadable` 误报为缺 `question.md` 无重试 | `useConfigFeed.ts` | 簇 5：驾驶舱状态/回合/终稿/图谱/配置流 | P1 | 已修 |
| [BUG-626](../fixed_bugs/BUG-626-use-evidence-preview-cache-not-invalidated-on-final-tab-reload.md) | `useEvidencePreview` 在终稿显式刷新重载后不失效证据缓存 | `useEvidencePreview.ts` / `ResearchFinalTab.tsx` | 簇 5：驾驶舱状态/回合/终稿/图谱/配置流 | P1 | 已修 |
| [BUG-613](../fixed_bugs/BUG-613-is-panel-active-reads-nonexistent-layout-active-panel-id.md) | `isPanelActive()` 读取不存在的 `layout.activePanelId` 失效 | `research-sidebar-wiring.ts` | 簇 6：侧栏/Hub/首屏/命令与 `@` 引用 | P1 | 已修 |
| [BUG-614](../fixed_bugs/BUG-614-deleted-workspace-leaves-stale-selected-path-locks-hub.md) | 删除选中工作区后 `selectedWorkspacePath` 滞留死路径锁死 Hub | `ResearchSidebarBrowser.tsx` / `ResearchHubPanel.tsx` | 簇 6：侧栏/Hub/首屏/命令与 `@` 引用 | P1 | 已修 |
| [BUG-615](../fixed_bugs/BUG-615-hub-open-final-for-orphan-archive-skips-open-session.md) | `ResearchHubPanel` 打开无主/归档终稿时跳过 `openSession` 超时 | `ResearchHubPanel.tsx` | 簇 6：侧栏/Hub/首屏/命令与 `@` 引用 | P1 | 已修 |
| [BUG-616](../fixed_bugs/BUG-616-start-card-freezes-null-workspace-on-first-inject-cache-hit.md) | `StartCard` 在首次 `inject` 缓存冻结 `workspacePath:null` 跨区泄漏 | `StartCard.tsx` | 簇 6：侧栏/Hub/首屏/命令与 `@` 引用 | P1 | 已修 |
| [BUG-628](../fixed_bugs/BUG-628-research-defaults-slash-popup-wipes-sibling-output-and-source-fields.md) | `/research-defaults` 弹窗选 `output`/`source` 整块覆盖擦除同族字段 | `research-commands.ts` / `research-references.ts` | 簇 6：侧栏/Hub/首屏/命令与 `@` 引用 | P1 | 已修 |
| [BUG-629](../fixed_bugs/BUG-629-research-defaults-popup-never-refreshes-on-ready-or-stale.md) | `/research-defaults` 弹窗在 `ready` 态或 `stale` 报错不刷新重试 | `research-commands.ts` | 簇 6：侧栏/Hub/首屏/命令与 `@` 引用 | P1 | 已修 |
| [BUG-630](../fixed_bugs/BUG-630-research-triggers-drops-archive-prefix-and-misses-dotted-evidence.md) | `research-triggers`/`references` 丢 `archive/` 前缀且漏匹配含 `.` 证据卡 | `research-references.ts` / `research-triggers.tsx` | 簇 6：侧栏/Hub/首屏/命令与 `@` 引用 | P1 | 已修 |

## 方案与取舍

见批 Note [2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)。

## 判据形状（引入/修改判据时必填；否则写「不适用」）

- 权威事实：打包依赖闭包由 `package.json`（`peerDependencies`/`dsh.client.inject`）与 `lib/*.js` ESM/CJS 导入图共同决定；证据卡文件名以 `isEvidenceCardName`（大小写不敏感 + 排除 `_*` 哨兵）为正本；`run-accept` 在 `claimPolicy === 'claims'` 下以 `claims.json` 结构解码为门禁输入；`review-contract` 按当前格文本判定 `gap|n/a` 豁免。
- 读取方：`pack-deps.mjs`、`schema-scan-core.mjs`、`evidence-audit-core.mjs`、`run-accept.mjs`、`review-contract.mjs`。
- 坏输入：未声明 ESM 外部依赖 → `packDepsIssues` 报错；仅有 `evidence/_failed.md` → `schema-scan` 红且 `evidence-audit` 不误报伪造链接；损坏 `claims.json`（含 `critic: light`）→ `run-accept` exit 1；同行相邻格含 `gap` 但当前 lens 格为空/`—` → `coverageIssues` 报红。
- 旧形态：删除 `pack-deps` 仅查 CJS/DTS、门禁 `.endsWith('.md')` 影子正则、`run-accept` 仅 `existsSync` 旁路与 `row.join(' ')` 行级误豁免。
- 反证：`tests/checks/` 与 `tests/run/gates/`、`checks/smoke/pack.e2e.mjs`、`checks/smoke/channel-start.e2e.mjs`、`checks/smoke/doctor.e2e.mjs` 对应红→绿与负例。

## 验收标准

1. 全部 45 张缺陷卡（`BUG-595`–`BUG-639`）均按红→绿修复落地，写齐 `## 分诊与授权`、`## 修法`、`## 修复判据` 与结构化 `## 修复落地`（`json fix-evidence`）；
2. `tests/fixtures/guard-ledger/ledger.json`（及 `asset-ledger`）完成双向对账登记，全部新增守卫带 `BUG-nnn` 标题与 `// 负例留证` 或 `// 夹具留证`；
3. `pnpm --filter dsh-deep-research-pack build`、`pnpm typecheck`、`pnpm lint`、`pnpm verify`、`pnpm test:checks`、`pnpm test:silent`、`pnpm test:vendor`、`pnpm docs:check`、`node checks/smoke/pack.e2e.mjs`、`node checks/smoke/doctor.e2e.mjs`、`node checks/smoke/channel-start.e2e.mjs` 验证通过（`client-load.entry` 遇宿主机负载 `> 1.5` exit 2 如实单列）；
4. 完成独立上下文对抗语义自审（`reviewing-a-delivery`），写定批 Note 并与全部 45 张修复卡、`2026-12-05` 问题卡同变更归档。

## 关闭条件

全部 45 张卡完成红→绿修复、门禁校验、台账同步、交付自审与归档迁移。
