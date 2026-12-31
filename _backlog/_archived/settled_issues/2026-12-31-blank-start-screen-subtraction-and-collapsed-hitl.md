---
status: 已结
opened: 2026-12-31
---

# 推敲：空白首屏彻底减法（退役收件台与最近研究）及左栏收起态 HITL 全局感知（方案 3A）

> 立卡：2026-12-31 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 去向：implemented ｜ 可关闭：是

**问题与期望结果：** 空白首屏输入框正上方同时堆叠了「你不在的这几天」（`ResearchInboxCard`）与「继续最近研究」（`StartCard.recentStrip`），与常驻左栏的「进行中 / 研究报告 / 研究档案」三倍重复，把主输入框挤到视口底端，且收件台本地已读（`drp.inbox.seen.v1`）与左栏脱节、每次挂载对全量 `fresh` 发冗余 `brief*.json` RPC。期望按红蓝对抗收敛的 **方案 3A**：空白首屏回归纯起题画布（品牌 + 副标题 + 瘦身 4 张起题卡 + 紧贴输入框），并在左栏收起/抽屉态按钮上补一枚克制的全局 HITL 琥珀圆点与悬停提示，消除收起侧栏时的跨会话 `hitl_pending` 致盲。
**当前情况：** 红蓝对抗已完成并获用户批准立即落地。
**未决问题：** 无。
**下一步：** 落地代码、双语文案、合同、单测与真浏览器验证，走双轴隔离审查与归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/contracts/client-ui.md` §2.1 / §2.6 / §2.8：明确 V6.0 S2 首屏收件台与 `StartCard` 最近 Run 续接条均登记于此；本次方案 3A 正式退役 V6.0 S2 首屏收件台与 `recentStrip` / `diskRunCount` 兜底条，并将待确认全局感知下沉至 `ResearchSidebarShell` / `ResearchHeaderLeading` 收起态入口。
  - `notes/implemented/feature/2026-12-09-v60-calm-return-experience.md`：S1（稳态并排阅读 + 专注阅读）、S3（推理脉络一等公民）、S4（不打断阅读）原样保留；S2（首屏收件台）在 2026-12-30 专用研究侧栏成型后已被左栏 100% 吸收，由本次 Note 正式取代。
  - `notes/rejected/`：无冲突否决项；遵守 `vendor/dsh/` 绝对只读与不抢占上游 `sidebar.toggle.badge`（`DesktopUpdateBadge`）红线。

## 方案与取舍

采纳红蓝对抗收敛的 **方案 3A + 起题卡顺手瘦身**：
1. **彻底退役 `ResearchInboxCard`**：删除 `ResearchInboxCard.tsx`、`ResearchInboxCard.module.css`、`inbox-model.ts`，移除 `apply.ts` 的 `deep-research-inbox` 槽位注册与 `start-and-chrome/index.ts` 导出，清除 `drp.inbox.seen.v1` 孤岛已读与 N 倍 `brief*.json` RPC。
2. **彻底瘦身 `StartCard`**：移除 `recentStrip`（`deep-research-start-recent`）与 `diskRunCount` 兜底条（`deep-research-start-workspace-runs`，防三元分支向回访用户意外回吐噪音且省掉 `listDir('.')` RPC），移除 `excludeInboxShown` / `selectRecentRuns` / `finalAvailability` 重复探测；同步去掉 4 张起题卡右上角与标题重复的 `<Tag>`（`startBadge*`）并将 `intentPreview` 压为 1 行省略，保留 `deep-research-start-template-*`、`start-card-outcome-*`、副标题与无工作区目录引导。同步收紧 `StartCard.module.css` 悬停守卫并将 `CSS_LEGACY_RATCHET` 归零。
3. **补齐左栏收起态全局 HITL 感知（不碰 `vendor/dsh/`，不抢 `sidebar.toggle.badge`）**：在 Layer 0 `contract/cross-panel-state.ts` 新增纯函数 `summarizePendingHitl(sessions, archivedIds)`（与侧栏 `partitionSidebarSessions`「进行中」完全同源：排除 archived / blank / subagent / side / 内部 `method-editor` 会话，仅认 `phase === 'hitl_pending'`）；`apply.ts` 派生 `hitlSummary` `HostObservable`（`dispose` 时归零并清监听）经 `registerResearchSidebar` 注入 `ResearchSidebarShell`（`!wide` 折叠钮右下角 7px 琥珀 `StateDot`）与 `ResearchHeaderLeading`（`shell.leading` 重开钮同款右下角琥珀点），与右上角 `DesktopUpdateBadge` 物理分离，悬停提示中英双语播报待拍板数量与最新课题名。

## 判据形状

- 权威事实：Host `sessionProjections` 下发的 `researchRun.phase === 'hitl_pending'` + `workspaces.archivedSessionIds`（零新增写盘或本地状态）。
- 读取方：`summarizePendingHitl`（`src/client/contract/cross-panel-state.ts`）→ `apply.ts` `hitlSummary` observable → `ResearchSidebarShell`（`!wide`）与 `ResearchHeaderLeading`。
- 坏输入：缺投影 / `archived` / `blank` / `subagent` / `side` / 内部 `method-editor` (`method-coach-*`) / 非 `hitl_pending` → 均不计入（`count: 0, latestTitle: null`，零渲染圆点）；空 `slug` 归 `null`（不产出 `drt_`）；非有限 `updatedAt` 归 `0`。
- 旧形态：`ResearchInboxCard` / `inbox-model.ts` / `drp.inbox.seen.v1` / `StartCard.recentStrip` / `StartCard.workspaceRuns` 同变更完整删除。
- 反证：单元负控覆盖归档/空白/子会话/旁路/内部方法编辑排除、重溯自有 HITL 与左栏同源一致、`title`→`displayTitle`→`drt_<slug>`→空 slug 回退、`NaN` 时间戳、`applyClient` 全链路响应式与 `dispose` 复位、展开态不渲染圆点、收起态/150ms 过渡态/Windows 标题栏与 `ResearchHeaderLeading` 渲染圆点；`client-load.entry.ts` 活 DOM 断言 `research-inbox`、`deep-research-start-recent` 与 `deep-research-start-workspace-runs` 缺席。

## 验收标准

- [x] 空白首屏不再渲染 `research-inbox`、`deep-research-start-recent` 与 `deep-research-start-workspace-runs`，仅保留副标题 + 无工作区引导（条件）+ 瘦身 4 张起题卡（无重复 `<Tag>`、1 行预览、保留 `start-card-outcome-*`）。
- [x] `StartCard.module.css` 悬停守卫补齐且 `CSS_LEGACY_RATCHET` 中该文件条目归零移除。
- [x] 左栏收起态（`!wide`）与 `ResearchHeaderLeading` 在存在未归档正式 `hitl_pending` 研究时展示右下角琥珀圆点及中英双语提示；左栏展开或无 `hitl_pending` 时不渲染。
- [x] `zh-cockpit.ts` / `en-cockpit.ts` 同步新增收起态 HITL 双语键并清除全部废弃 `inbox*` / `startRecent*` / `startWorkspaceRuns*` / 死 `startBadge*` 键。
- [x] `docs/contracts/client-ui.md`、`docs/reference/cockpit-registry.generated.md`、`docs/guides/dsh-showcase.md` 与 Note 同步更新。
- [x] `pnpm verify`、`pnpm docs:check`、`pnpm release:check`、`pnpm build`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`、`pnpm test`、`pnpm test:vendor`、`client-load.entry.ts --seed`、`cockpit-locale.entry.ts`、`preset.e2e.ts`、`release.entry.ts --install-only`、`snapshot-replay.entry.ts --read-only --layers a,b` 全绿，并通过双轴隔离审查与本地通道重刷。

## 关闭条件

全部验收标准打勾、双轴审查清零、Note 落地、本卡 `git mv` 至 `_backlog/_archived/settled_issues/` 并同步归档索引。
