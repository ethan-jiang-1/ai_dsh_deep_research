---
status: 排查中
severity: P2
opened: 2026-12-03
---

# BUG-514：禁止侧栏出现「未命名」会话（冷读缓存缺失与历史零回合空壳显露）

> 严重级别：P2｜发现：2026-12-03｜状态：排查中（本仓触发面与清理已修；DSH 上游冷读兜底受 `vendor/dsh/` 只读约束，待上游协同/换 pin）

## 症状

1. 在 3083 研究通道左侧栏「研究工作区」与「未分组」桶下出现大量「未命名」行（用户反馈："不管什么样，不许有什么未命名这种事情，否则根本没法用"）。
2. 本仓 2026-12-03 现场同时复现了三种路径：
   - 在飞通道与 `snapshot-replay.entry.mjs` 并发共用 `DSH_HOME=runtime/harness-home`，新写会话未进入在飞 3083 内存的 `workspace.json` 与 `session_projcache`，全部掉进「未分组 / 未命名」；
   - `session_projcache` 缺席的冷会话（实证样本 `session-e2e00001-0000-4000-8000-000000000001`，日志内实际存在 `session/title: "E2E 停摆横幅计时测试"`）在重启后仍显示为「未命名」；
   - `runtime/harness-home` 历史积累的 52 个零回合空壳会话（`seq <= 3`、`title: null`）在缓存失效或冷加载时会直接变成「未命名」。

## 分诊与授权

- 严重级：P2 — 导致侧栏会话清单失去可辨识性、无法定位历史研究与当前会话。
- 表面 / 边界：`checks/smoke/snapshot-replay.entry.mjs`、`tools/clean/runtime-clean.mjs`、`checks/lib/channel/runtime-clean-core.mjs` + **上游 `vendor/dsh`**（`packages/api/session-controller/src/list.ts:167-181`、`packages/client/ui-workspace/src/client/rows/Rows.tsx:49`）
- DSH 不变量：never silently degrade identity — 历史会话不得退化成无区别的「未命名」，零回合废空壳不应进入可见历史列表。
- 触及面：本仓部分 = smoke 隔离与 `runtime-clean`（自授权 P2）；根本兜底部分 = `vendor/dsh` 只读上游（不可在本仓就地改 `vendor/dsh/`）。
- 授权：本仓部分已落地；上游部分待 `vendor/dsh` 协作修复后随 `bumping-vendor-pin` 收口。
- 批：none

## 复现与根因（已证）

1. **已在本仓定位并修掉的触发源**：
   - [snapshot-replay.entry.mjs](../../checks/smoke/snapshot-replay.entry.mjs) 原先直写共享 `runtime/harness-home`，导致回放会话立即在在飞 3083 界面变成「未分组 / 未命名」；
   - [runtime-clean-core.mjs](../../checks/lib/channel/runtime-clean-core.mjs) 与 [runtime-clean.mjs](../../tools/clean/runtime-clean.mjs) 未将零回合空壳（`untitled-empty-session`）、repo 根探针组及 `runtime/` 内烟雾工作区纳入审计与 `--prune-home` 清理。
2. **上游 `vendor/dsh` 平台缺陷（待上游修 + 换 pin 收口）**：
   - `vendor/dsh/packages/api/session-controller/src/list.ts`（L167-L181）中 `summarizeCold()` 当 `session_projcache` 缺失时（外部写入、清理缓存、首轮落盘前异常退出），硬写 `blank: metadata?.blank ?? false` 且不冷折叠日志里的 `session/title` 或首条 `user/message` / `agentPreset`，使哪怕日志已有 `session/title` 的会话也被返回成非空且无标题；
   - `vendor/dsh/packages/client/ui-workspace/src/client/rows/Rows.tsx`（L49）在 `node.blank === false && !node.title` 时直接渲染 `t('session.untitled')`（「未命名」），缺少可读语义兜底（如角色预设 / 创建时间 / 首条提示摘要或对无回合会话继续视作 `blank` 隐藏）。

## 本仓已落地缓解（2026-12-03）

1. [snapshot-replay.entry.mjs](../../checks/smoke/snapshot-replay.entry.mjs) 改为独立 `runtime/smoke-workspace/snapshot-replay-home`（复制 profile 隔离，结束清理），并发运行不再向持久 `runtime/harness-home` 注入任何未分组/未命名会话。
2. [runtime-clean-core.mjs](../../checks/lib/channel/runtime-clean-core.mjs) 与 [runtime-clean.mjs](../../tools/clean/runtime-clean.mjs) 新增 `isUntitledEmptyProjcache`、`pruneOrphanSessionIds`、repo 根会话组与 `runtime/` 内路径工作区裁剪及 `--audit` 告警（回归守卫：[runtime-clean.spec.mjs](../../tests/run/channel/runtime-clean.spec.mjs)）。

## 下一步与修复判据（待上游 `vendor/dsh` 修复后关单）

1. 上游 `vendor/dsh` `summarizeCold` 缓存缺失时能从会话日志头/索引恢复已有 `session/title` 或识别零回合无提示会话为 `blank: true`（隐藏），且任何非空历史会话均带非「未命名」的可辨识标题（至少基于首条用户输入或 `agentPreset` + 创建时间语义生成）。
2. 随新 DSH tag 通过 `bumping-vendor-pin` 合入后，用缺失 `session_projcache` 的合成会话与未发完消息断流会话做浏览器冷加载回归验证（侧栏零「未命名」行），再翻 `已修` 归档。

## 修复关联

去向：none
审查：待上游修复
