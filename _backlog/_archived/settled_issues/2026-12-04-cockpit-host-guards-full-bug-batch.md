---
status: 已结
opened: 2026-12-04
closed: 2026-12-04
---

# 推敲：方法库、默认指令、终稿简报、状态雷达、图谱配置、侧栏 Hub 与 Host 守卫全量批修复（BUG-557…594）

> 立卡：2026-12-04 ｜ 结项：2026-12-04 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md`（用户 2026-12-04 授权 owner 自主全量闭环）
> 对象：`_backlog/bugs/` 中 `BUG-557`–`BUG-594` 全部 38 张活跃缺陷卡。

**问题与期望结果：** 按根因聚类系统收口 7 组跨面缺陷：方法库确认护栏与教练/工具卡渲染、`/research-defaults` 与 `/method` 命令解析与未知键/可选字段死锁、终稿与简报联合版本/失败告警/转义安全、运行目录/雷达/健康态/交付回执单真源校验、Plan DAG/版本轨/`@` 引用节点与配置切换、侧栏 Hub 工作区过滤与分叉保护、以及 Critic 写保护白名单/zstd 多帧/抓取回退双腿报错。全量以红→绿回归与 L0 全门禁校验闭环归档。

## 聚类总表（按机制归簇）

| 卡 | 症状摘要 | 表面 / 边界 | 共有根因簇 | 严重级 | 处置 |
|---|---|---|---|---|---|
| [BUG-557](../fixed_bugs/BUG-557-method-library-selectmine-cancel-desyncs-selectedkey.md) | 取消切换确认后左栏 `selectedKey` 仍切向目标项 | `useDraftState.ts` / `MethodLibraryView.tsx` | 簇 1：方法库状态护栏 | P1 | 已修 |
| [BUG-558](../fixed_bugs/BUG-558-method-coach-panel-ready-and-stale-state-on-draft-switch.md) | 教练面板无条件亮「就绪」且换草稿残留旧状态 | `method-library/coach.tsx` | 簇 1：方法库状态护栏 | P1 | 已修 |
| [BUG-576](../fixed_bugs/BUG-576-method-library-tool-card-leaks-ascii-paren-provenance.md) | 工具卡未剥离半角括号出处后缀 | `MethodLibraryToolCard.tsx` | 簇 1：共享折叠解析复用 | P2 | 已修 |
| [BUG-559](../fixed_bugs/BUG-559-research-defaults-slash-missing-source-auto-option.md) | `/research-defaults` 缺失 `source:auto` 复位项 | `research-references.ts` / `research-commands.ts` | 簇 2：命令、默认与标题解析 | P2 | 已修 |
| [BUG-560](../fixed_bugs/BUG-560-research-defaults-popup-hardcoded-english-details.md) | `/research-defaults` 候选项 `detail` 硬编码英文 | `research-commands.ts` / `locales/*-cockpit.ts` | 簇 2：命令、默认与标题解析 | P2 | 已修 |
| [BUG-561](../fixed_bugs/BUG-561-method-slash-command-inserts-localized-display-name.md) | `/method` 英文界面插入本地化显示名而非 canonical | `research-commands.ts` | 簇 2：命令、默认与标题解析 | P2 | 已修 |
| [BUG-568](../fixed_bugs/BUG-568-defaults-unknown-keys-ui-deadlock-and-raw-chinese-error.md) | 未知键导致 `DefaultsPanel` 写入死锁与中文报错 | `defaults/command.ts` / `DefaultsPanel.tsx` / locales | 簇 2：命令、默认与标题解析 | P1 | 已修 |
| [BUG-583](../fixed_bugs/BUG-583-defaults-missing-schema-triggers-write-deadlock.md) | 缺失可选 `schema` 被判警告引发整页死锁 | `research-defaults.ts` / `defaults/command.ts` | 簇 2：命令、默认与标题解析 | P1 | 已修 |
| [BUG-588](../fixed_bugs/BUG-588-defaults-invalid-updated-at-misreported-as-unknown-keys-deadlock.md) | 空 `updatedAt` 误报 `unknown-keys` 阻断保存 | `research-defaults.ts` / `defaults/command.ts` | 簇 2：命令、默认与标题解析 | P2 | 已修 |
| [BUG-592](../fixed_bugs/BUG-592-session-title-fallback-truncates-lens-and-method-boilerplate.md) | 冷会话标题兜底未剥离 `/lens` 与 `/method` 样板 | `session-title-fallback.ts` | 簇 2：命令、默认与标题解析 | P2 | 已修 |
| [BUG-563](../fixed_bugs/BUG-563-final-watch-misses-brief-json-created-after-mount.md) | 初次无简报时后台轮询永不检出新建 `brief-vN.json` | `brief-status.ts` / `ResearchFinalTab.tsx` | 簇 3：终稿/简报/审计联合真源 | P2 | 已修 |
| [BUG-564](../fixed_bugs/BUG-564-final-toolbar-suppresses-artifact-error-notice-in-brief-view.md) | `FinalToolbar` 在简报态压制产物故障告警 | `FinalToolbar.tsx` | 簇 3：终稿/简报/审计联合真源 | P2 | 已修 |
| [BUG-578](../fixed_bugs/BUG-578-claims-verdicts-corrupt-latest-wipes-prior-and-audit-hides-error.md) | 后轮损坏清零前轮裁决且 `ClaimsAuditView` 误报缺席无重试 | `claims-verdicts.ts` / `ClaimsAuditView.tsx` | 簇 3：终稿/简报/审计联合真源 | P1 | 已修 |
| [BUG-579](../fixed_bugs/BUG-579-brief-view-clickable-button-for-invalid-evidence-ref.md) | 非法/越界 `evidenceRef` 仍渲染为可点跳转按钮 | `BriefView.tsx` | 簇 3：终稿/简报/审计联合真源 | P2 | 已修 |
| [BUG-580](../fixed_bugs/BUG-580-deck-html-raw-json-stringify-allows-script-breakout.md) | 内联 `<script>` 未转义 `labels.slideOf` 中 `</` 序列 | `deck-html.ts` | 簇 3：终稿/简报/审计联合真源 | P2 | 已修 |
| [BUG-586](../fixed_bugs/BUG-586-citation-linkify-misses-uppercase-md-extension.md) | 引用链化正表漏认大写 `.MD` 扩展名 | `citation-linkify.ts` | 簇 3：终稿/简报/审计联合真源 | P2 | 已修 |
| [BUG-587](../fixed_bugs/BUG-587-deck-html-renders-unclamped-bar-width.md) | `BriefView`/`deck-html` 未钳制条形图宽度至 `0..100%` | `deck-html.ts` / `BriefView.tsx` | 簇 3：终稿/简报/审计联合真源 | P2 | 已修 |
| [BUG-565](../fixed_bugs/BUG-565-evidence-matrix-case-sensitive-lens-splits-radar-columns.md) | `lens` 大小写未归一分裂雷达列 | `evidence-matrix.ts` | 簇 4：状态/雷达/目录/健康/交付契约 | P2 | 已修 |
| [BUG-566](../fixed_bugs/BUG-566-quality-radar-hides-error-reason-when-evidence-dir-unreadable.md) | `evidence/` 不可读时雷达隐藏错误说明 | `QualityRadar.tsx` / `locales/*-cockpit.ts` | 簇 4：状态/雷达/目录/健康/交付契约 | P2 | 已修 |
| [BUG-573](../fixed_bugs/BUG-573-runs-catalog-trusts-corrupt-or-failed-gate-delivered-json.md) | `scanRunsCatalog` 轻信损坏或 `FAIL` 的 `delivered.json` | `runs-catalog.ts` | 簇 4：状态/雷达/目录/健康/交付契约 | P1 | 已修 |
| [BUG-574](../fixed_bugs/BUG-574-run-health-ignores-tool-result-iserror-without-prefix.md) | `runHealthOf` 漏检无 `Error:` 前缀的 `isError: true` | `health.ts` | 簇 4：状态/雷达/目录/健康/交付契约 | P2 | 已修 |
| [BUG-581](../fixed_bugs/BUG-581-status-state-unsettled-trust-leaks-stale-review-verdict.md) | `unsettled-trust` 迁移残留旧审查判决 | `status-state.ts` | 簇 4：状态/雷达/目录/健康/交付契约 | P2 | 已修 |
| [BUG-582](../fixed_bugs/BUG-582-research-header-pill-green-delivered-on-corrupt-or-failed-receipt.md) | 顶栏胶囊对损坏或未通过回执误亮「报告已就绪」 | `ResearchHeaderPill.tsx` | 簇 4：状态/雷达/目录/健康/交付契约 | P1 | 已修 |
| [BUG-590](../fixed_bugs/BUG-590-research-status-tab-silent-on-invalid-plan-table.md) | `plan.md` 表格 `invalid` 时状态页零告警 | `ResearchStatusTab.tsx` / `locales/*-cockpit.ts` | 簇 4：状态/雷达/目录/健康/交付契约 | P2 | 已修 |
| [BUG-591](../fixed_bugs/BUG-591-evidence-matrix-misses-yaml-multiline-supports-list.md) | `parseEvidenceMeta` 漏解 YAML 多行缩进 `supports` 列表 | `evidence-matrix.ts` | 簇 4：状态/雷达/目录/健康/交付契约 | P2 | 已修 |
| [BUG-570](../fixed_bugs/BUG-570-research-config-hides-method-picker-when-question-missing-or-unrecorded.md) | 缺 `question.md` 或方法节时配置页隐藏「切方法」按钮 | `ResearchConfigTab.tsx` | 簇 5：Plan/图谱/引用/配置链路 | P2 | 已修 |
| [BUG-571](../fixed_bugs/BUG-571-plan-index-over-rejects-appendix-table-and-escaped-pipe.md) | `planIndex` 因附录单 `id` 表或 `\|` 转义竖线整表判 `invalid` | `plan-index.ts` | 簇 5：Plan/图谱/引用/配置链路 | P2 | 已修 |
| [BUG-572](../fixed_bugs/BUG-572-run-version-misses-english-plan-version.md) | `planVersionsOf` 漏认英文 `plan_version: vN` | `run-version.ts` | 簇 5：Plan/图谱/引用/配置链路 | P2 | 已修 |
| [BUG-577](../fixed_bugs/BUG-577-research-references-and-triggers-reject-n-series-plan-nodes.md) | `@` 引用触发器与解析器拒绝 `N#` 计划节点 | `research-references.ts` / `research-commands.ts` | 簇 5：Plan/图谱/引用/配置链路 | P2 | 已修 |
| [BUG-584](../fixed_bugs/BUG-584-graph-version-rail-diffs-against-same-version-snapshot.md) | 图谱版本轨在 `plan/vN.md` 同号时错与自己做 diff | `useGraphFeed.ts` | 簇 5：Plan/图谱/引用/配置链路 | P2 | 已修 |
| [BUG-562](../fixed_bugs/BUG-562-promote-cold-non-lead-session-bypasses-fork-guard.md) | 冷态非 Lead 会话缺失 `agentPreset` 时绕过分叉保护 | `research-sidebar-wiring.ts` | 簇 6：侧栏/Hub/标题与样式边界 | P1 | 已修 |
| [BUG-567](../fixed_bugs/BUG-567-startcard-recent-runs-empty-title-not-falling-back.md) | `StartCard` 空标题未 trim 回退 `displayTitle`/`drt_<slug>` | `StartCard.tsx` | 簇 6：侧栏/Hub/标题与样式边界 | P2 | 已修 |
| [BUG-575](../fixed_bugs/BUG-575-research-hub-ignores-sidebar-selected-workspace.md) | `ResearchHubPanel` 忽略侧栏选中的工作区过滤会话 | `ResearchHubPanel.tsx` / `client/index.ts` | 簇 6：侧栏/Hub/标题与样式边界 | P1 | 已修 |
| [BUG-585](../fixed_bugs/BUG-585-workspace-files-renders-object-object-on-structured-error.md) | `createWorkspaceFiles` 对对象错误调用 `String(...)` 露 `[object Object]` | `workspace-files.ts` | 簇 6：侧栏/Hub/标题与样式边界 | P2 | 已修 |
| [BUG-589](../fixed_bugs/BUG-589-session-log-fallback-strips-research-binding-and-skips-zstd-frames.md) | `session-log-fallback` 过滤研究绑定事件并在 zstd 跳帧处截断 | `session-log-fallback.ts` | 簇 6：侧栏/Hub/标题与样式边界 | P1 | 已修 |
| [BUG-594](../fixed_bugs/BUG-594-research-hub-tabsbar-min-width-overflows-narrow-viewport.md) | `.tabsControl` `min-width: 360px` 在 375px 窄屏裁断第 3 页签 | `research-hub/hub.module.css` | 簇 6：侧栏/Hub/标题与样式边界 | P2 | 已修 |
| [BUG-569](../fixed_bugs/BUG-569-critic-write-guard-allows-question-protocol-delivered-findings.md) | Critic 写保护允许写 `question.md`、`protocol.json`、`delivered.json` 与 `findings.md` | `guards/policy.ts` / `guards/index.ts` | 簇 7：Critic 白名单与抓取回退 | P1 | 已修 |
| [BUG-593](../fixed_bugs/BUG-593-fetch-fallback-swallows-api-error-on-dual-failure.md) | 状态码回退腿 API 失败时吞错返回本地页，或抛错带状态码跳过回退 | `fetch-fallback/orchestrate.ts` | 簇 7：Critic 白名单与抓取回退 | P2 | 已修 |

## 方案与取舍

见批 Note [2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)。

## 判据形状（引入/修改判据时必填；否则写「不适用」）

不适用 — 仅修正既有客户端交互/折叠纯函数/Host 守卫白名单与抓取回退双腿错误处理，未改阶段拓扑与盘上运行件结构契约。

## 验收标准

1. 38 张卡全部经真实红→绿用例落地，并在 `tests/fixtures/guard-ledger/ledger.json` 完成双向对账登记；
2. `pnpm --filter dsh-deep-research-pack build`、`pnpm typecheck`、`pnpm lint`、`pnpm verify`、`pnpm test:checks`、`pnpm test:silent`、`pnpm docs:check` 全绿；
3. 全卡补齐 `json fix-evidence` 并同变更迁移归档至 `_backlog/_archived/fixed_bugs/`。

## 关闭条件

全部 38 张卡完成红→绿修复、门禁校验、台账同步、交付自审与归档迁移。
