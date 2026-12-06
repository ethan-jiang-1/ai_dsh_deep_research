# Agent Note: 方法库、默认指令、终稿雷达、图谱配置与 Host 守卫跨面缺陷收口（BUG-557..594）

Status: implemented
Archived: 2026-12-07

## Problem

在上一批（`BUG-532..556`）完成侧栏薄壳与终稿/简报基础上，系统排查找出横跨七组机制共 38 处真实缺陷（逐卡见 [总结项卡](../../../_backlog/_archived/settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)）：

1. **方法库确认门控与教练/工具卡状态耦合（`BUG-557 / 558 / 576`）**：`LibraryRow.onSelect` 先调 `selectMine` 后无条件提交 `setSelectedKey`，取消确认导致焦点与编辑草稿分裂；`MethodCoachPanel` 切换 `draftKey` 不清理旧态且出错仍亮「就绪」；`MethodLibraryToolCard` 自写全角括号正则漏剥半角 `(date)` provenance；
2. **斜杠指令、默认配置死锁与标题兜底遗漏（`BUG-559 / 560 / 561 / 568 / 583 / 588 / 592`）**：`/research-defaults` 缺 `source:auto`、14 项 `detail` 硬编码英文；`/method` 英文插入本地化显示名；`parseDefaults` 把可选 `schema` 缺席和空 `updatedAt` 记成警告且 `DefaultsPanel` 对未知键形成整页写入死锁并回传硬编码中文 error；`session-title-fallback` 未迭代剥离 `/lens` 与 `/method` 样板前缀；
3. **终稿监听、部分损坏复审与简报安全边界（`BUG-563 / 564 / 578 / 579 / 580 / 586 / 587`）**：初次挂载无 `brief-vN.json` 时后置轮询永远忽略新建简报；`FinalToolbar` 在简报视图压制产物错误提示；`mergeVerdictsDocuments` 在后轮损坏时清零前轮已核查结果且 `ClaimsAuditView` 误报缺席并缺重试按钮；`BriefView` 把非法 `evidenceRef` 渲染成可点击按钮；`renderDeckHtml` 未转义内联 JSON `</script>` 与未钳制 `barPct`；`linkifyEvidenceCitations` 拒认 `.MD`；
4. **目录/雷达/健康态/状态页/顶栏单真源失效（`BUG-565 / 566 / 573 / 574 / 581 / 582 / 590 / 591`）**：`evidence-matrix` 未归一 `lens` 大小写且漏解 YAML 多行 `supports`；`QualityRadar` 在 `evidence/` 不可读且无 `topics.md` 时隐藏故障原因；`scanRunsCatalog` 与 `ResearchHeaderPill` 仅凭文件名信任损坏或 `FAIL` 回执；`runHealthOf` 漏检无 `Error:` 前缀的 `isError` 工具失败；`reduceStatusFeed` `unsettled-trust` 保留旧审核脏态；`ResearchStatusTab` 对 `invalid` `plan.md` 零告警；
5. **Plan 索引、版本对比、`@` 引用与配置切方法可达性（`BUG-570 / 571 / 572 / 577 / 584`）**：`planIndex` 因附录 `id` 表或 `\|` 判整表无效；`planVersionsOf` 漏认英文 `plan_version`；图谱版本轨在 `plan/vN.md` 同号时对比自己；`research-references` 与 trigger 拒绝 `N#` 节点；`ResearchConfigTab` 在缺 `question.md`/方法节时隐藏「切方法」；
6. **侧栏冷促进、Hub 工作区路由、结构化错误与 zstd 多帧恢复（`BUG-562 / 567 / 575 / 585 / 589 / 594`）**：`promoteSession` 未二次核对冷会话 `agentPreset` 直接发 Lead 提示；`StartCard` 对空串标题不回退；`ResearchHubPanel` 未优先按侧栏选中工作区筛选会话且 `.tabsControl` `min-width: 360px` 在窄屏溢出；`workspace-files` 对对象错误调用 `String()`；`session-log-fallback` 过滤 `tool/call`/`tool/result` 并被 zstd skippable frame 截断；
7. **Critic 同步写保护放行面过宽与抓取回退吞错（`BUG-569 / 593`）**：`isCriticRestrictedTarget` 使用黑名单放行 `question.md`/`protocol.json`/`delivered.json`/`findings.md` 及 bare 相对路径；`fetchWithFallback` 在状态码回退腿 API 失败时吞错返回本地错误页，且抛错带 `statusCode` 时未接入回退。

## Decision

按同一真源复用、写保护白名单收窄与 fail-loud 原则一次性收口 7 组缺陷：

1. **方法库与教练状态收敛**：[useDraftState.ts](../../../packages/deep-research-pack/src/client/method-library/useDraftState.ts) `selectMine` 回传 `boolean` 供 [MethodLibraryView.tsx](../../../packages/deep-research-pack/src/client/MethodLibraryView.tsx) 仅在确认通过后更新 `selectedKey`；[coach.tsx](../../../packages/deep-research-pack/src/client/method-library/coach.tsx) 按 `sessionId`/`draftKey` 变更重置态并绑定错误态禁用就绪标；[MethodLibraryToolCard.tsx](../../../packages/deep-research-pack/src/client/MethodLibraryToolCard.tsx) 复用 [library-fold.ts](../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts) 的 `parseMethodHeading` 与 [text-fold.ts](../../../packages/deep-research-pack/src/lib/shared/text-fold.ts) 的 `linesOf`。
2. **命令、默认配置解析与标题兜底**：[research-references.ts](../../../packages/deep-research-pack/src/lib/events/research-references.ts) 与 [research-commands.ts](../../../packages/deep-research-pack/src/client/research-commands.ts) 补齐 `source:auto`、全量本地化 `cmdDefaultsDetail*` 及从 `option.id` 还原 canonical 方法名；[research-defaults.ts](../../../packages/deep-research-pack/src/lib/workspace/research-defaults.ts)、[command.ts](../../../packages/deep-research-pack/src/defaults/command.ts) 与 [DefaultsPanel.tsx](../../../packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx) 豁免可选缺失 `schema` 与空 `updatedAt`、以未知键过滤写入守卫并在 UI 上提供本地化错误回执与置灰解锁；[session-title-fallback.ts](../../../packages/deep-research-pack/src/session-title-fallback.ts) 迭代剥除 `/lens` / `/method` 样板。
3. **终稿/简报/审计联合真源与输出安全**：[brief-status.ts](../../../packages/deep-research-pack/src/client/research-final/brief-status.ts) 与 [ResearchFinalTab.tsx](../../../packages/deep-research-pack/src/client/ResearchFinalTab.tsx) 总是传 `expectedBriefNameOf` 参与版本轮询；[FinalToolbar.tsx](../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx) 停止在简报态隐藏产物告警；[claims-verdicts.ts](../../../packages/deep-research-pack/src/lib/run/claims-verdicts.ts) 与 [ClaimsAuditView.tsx](../../../packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx) 合并有效轮次并显式展示故障与重试按钮；[deck-html.ts](../../../packages/deep-research-pack/src/lib/run/deck-html.ts) 导出共享 `clampBarPct` 并安全转义内联 JSON；[BriefView.tsx](../../../packages/deep-research-pack/src/client/research-final/BriefView.tsx) 校验证据相对路径；[citation-linkify.ts](../../../packages/deep-research-pack/src/lib/run/citation-linkify.ts) 大小写无关匹配 `.md`。
4. **交付核验、雷达与运行态收口**：[runs-catalog.ts](../../../packages/deep-research-pack/src/lib/workspace/runs-catalog.ts) 与 [ResearchHeaderPill.tsx](../../../packages/deep-research-pack/src/client/ResearchHeaderPill.tsx) 共用 `decodeDeliveredReceipt` + `deliveryFromReceipt` 真源；[evidence-matrix.ts](../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts) 与 [QualityRadar.tsx](../../../packages/deep-research-pack/src/client/research-status/QualityRadar.tsx) 统一小写 `lens`、解析 YAML 多行列表并在不可读时显式报错；[health.ts](../../../packages/deep-research-pack/src/lib/run/health.ts)、[status-state.ts](../../../packages/deep-research-pack/src/client/research-status/status-state.ts) 与 [ResearchStatusTab.tsx](../../../packages/deep-research-pack/src/client/ResearchStatusTab.tsx) 覆盖无前缀 `isError`、清理过时 `reviewVerdict` 并告警损坏 `plan` 表；[zh-cockpit.ts](../../../packages/deep-research-pack/src/client/locales/zh-cockpit.ts) 与 [en-cockpit.ts](../../../packages/deep-research-pack/src/client/locales/en-cockpit.ts) 同步双语新键且遵守 `zh.ts <= 500` 行约束。
5. **Plan/图谱/引用/配置链路对齐**：[plan-index.ts](../../../packages/deep-research-pack/src/lib/plan/plan-index.ts) 要求候选表含 `id` + 另一列并解析 `\|`；[run-version.ts](../../../packages/deep-research-pack/src/lib/run/run-version.ts) 与 [useGraphFeed.ts](../../../packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts) 支持英文 `plan_version` 并排除同号自比较；[research-references.ts](../../../packages/deep-research-pack/src/lib/events/research-references.ts) 放行 `[WN]#`；`ResearchConfigTab.tsx`（已于 V5.5 收归 [ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/ResearchHubPanel.tsx)）在缺失问题/方法节时保持方法切换可达。
6. **侧栏、Hub 与日志恢复**：[research-sidebar-wiring.ts](../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts)、[StartCard.tsx](../../../packages/deep-research-pack/src/client/StartCard.tsx)、[ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/ResearchHubPanel.tsx)、[client/index.ts](../../../packages/deep-research-pack/src/client/index.ts)、[workspace-files.ts](../../../packages/deep-research-pack/src/client/workspace-files.ts)、[hub.module.css](../../../packages/deep-research-pack/src/client/research-hub/hub.module.css) 与 [session-log-fallback.ts](../../../packages/deep-research-pack/src/session-log-fallback.ts) 补齐冷重检与工作区筛选、去硬编码宽、结构化错误提取及多帧/事件投影保真。
7. **Critic 写保护白名单与抓取回退错误处理**：[guards/policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) 与 [guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 将 Critic 在 `drt_<slug>/` 内可写路径收紧至 `review.md` 与 `review/readiness.json`（阻断 bare 相对路径）；[fetch-fallback/orchestrate.ts](../../../packages/deep-research-pack/src/fetch-fallback/orchestrate.ts) 覆盖异常 `statusCode` 回退与双腿错误透传。

## Alternatives considered

- 在 `zh.ts`/`en.ts` 直接追加新增 cockpit 与 defaults 错误词典：导致 `zh.ts` 超过 `client-file-size` 500 行硬阈值，改由 `zh-cockpit.ts`/`en-cockpit.ts`（同一联合类型）承载以维持零技术债。
- 为 Critic 写保护继续扩展黑名单（逐个补 `question.md`/`protocol.json` 等）：每次新增产物即再度泄漏，改用明确白名单从机制上封闭写面。

## Verification

- 构建、静态与产出：`pnpm --filter dsh-deep-research-pack build`、`pnpm typecheck`、`pnpm lint`、`node tools/release/export-dist.mjs`、`pnpm docs:check` 全绿。
- 回归与门禁：`pnpm test:checks`（346/346 pass）、`pnpm test:silent`（2413 executed, 0 failed, 0 skipped）与 `pnpm verify`（全项 PASS）全绿。

## Related

- 归档总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../_backlog/_archived/settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 现行契约：[client-ui](../../../docs/contracts/client-ui.md)
- 守卫台账：[ledger.json](../../../tests/fixtures/guard-ledger/ledger.json)

## Consequences

- Critic 在包内研究工作区的写面此后仅随 `policy.ts` 白名单演化，新增产物默认只读；
- `DefaultsPanel` 与 `/research-defaults` 命令共用同套可选字段宽松与未知键锁定/清零契约，不会再因缺 `schema` 或空 `updatedAt` 死锁整页配置。
