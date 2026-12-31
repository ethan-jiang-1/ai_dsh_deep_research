---
status: 已结
opened: 2026-12-31
---

# 推敲：面向非 DSH 用户的 UX 细节打磨（Wave 1：上游工程面清零、方法库破版修复与聪明右栏引导）

> 立卡：2026-12-31 ｜ 状态：已结（Wave 1 全部落地、双轴审查 0 Blocker / 4 Major / 6 Minor 全闭环、全量 L0/真挂载/真浏览器/干净室验收全绿） ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/feature/2026-12-31-non-dsh-ux-polish-wave1.md)（业务验收 owner = 用户）

**问题与期望结果：** 2026-12-31 实机走查与红蓝对抗审查确认了 3 处面向非 DSH 用户最高频、最高 ROI 的低风险痛点：① DSH 0.3.0 新增「个性化推荐」6 行在设置页暴露 “DSH” 并向模型注入指向已禁用插件管理页的 `official-plugins` 技能，顶栏「隐藏会话面板」（`ui-session-panel`）浮出 IDE 路径/子智能体卡片；② 方法库顶栏「切换工作区」按钮被长绝对路径挤成两行折行，且双标题重复；③ 右栏 `🧭 开始` 引导页无上下文感知，已交付或进行中会话仍教用户“去左侧对话提问”。完成后三处问题全部消除，全量 L0/单测/构建/真浏览器冒烟全绿，且不触发红蓝对抗排出的 4 处雷区。
**当前情况：** 已完成全部代码、四方同步、单测补齐、真浏览器活 DOM 断言、Fresh-Context 双轴隔离审查修复与 Note 沉淀，同变更归档。
**未决问题：** 业务验收待用户在重启后的活通道抽查确认（Wave 2 纯文案与收件台轻按钮留存归档研究题按需单立新卡）。
**下一步：** 已归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md) §2.0（出厂面白名单与 `surface-disabled-sync` 四方同步；D1=A 保留 `remote-connection` 不动）、§4（三层域拓扑与 day-one 双语词表）、§5.1–5.2（窄注入与高危接缝禁增）。
  - [docs/guides/run-ops.md](../../../docs/guides/run-ops.md) §3（禁用 `ui-session-panel` 将同步退役上游原生 `TeamBoard` 观察面，由驾驶舱「研究状态 › 推理脉络 / 队员动态」唯一承接，同 diff 更新文档）。
  - [notes/implemented/feature/2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md](../../../notes/implemented/feature/2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md)（方案 A 顶栏与 `MethodLibraryView` 分工，保留 `源自 drt_*` 磁盘溯源与 `BUG-575` 完整路径悬停验证）。
  - [notes/implemented/feature/2026-12-06-v55-zero-confusion-native-research-ux.md](../../../notes/implemented/feature/2026-12-06-v55-zero-confusion-native-research-ux.md)（`ResearchGuideTab` 占 `sidebar.right.tab.guide`，保留 `guide-open-status` 与 `guide-open-files` 稳定契约）。
  - 研究证据：[non-dsh-ux-polish](../research/non-dsh-ux-polish/README.md)。
  - `notes/rejected/` 核对：无冲突；主动遵循红蓝对抗排雷边界（严禁禁用 `workspace-changes`、严禁修改 `reader-final/SKILL.md` `canonical` 协议、严禁 `ResearchGuideTab` 自动抢跳引发关闭死循环）。

## 方案与取舍

1. **W1-1 · 上游工程面清零（7 行 `disabled: true` + 四方同步）**：
   - 在 `packages/deep-research-pack/cordis.patch.yml` 新增禁用：`ui-session-panel`、`action-cards`、`client-ui-action-cards`、`creation-recommendations`、`client-ui-creation-recommendations`、`plugin-recommendations`、`client-ui-plugin-recommendations`。
   - 同步更新 `tests/vendor/bundle-composition.vendor.spec.ts`（`SURFACE_HIDDEN`）、`docs/contracts/client-ui.md` §2.0、`packages/deep-research-pack/README.md` & `README.zh.md`、`docs/guides/run-ops.md` §3 及 `cordis.patch.yml` 团队注释。
2. **W1-2 · 方法库顶栏破版修复与标题去重**：
   - `packages/deep-research-pack/src/client/research-hub/hub.module.css`：`.workspaceSwitch` 补 `white-space: nowrap; flex-shrink: 0;`。
   - `packages/deep-research-pack/src/client/research-hub/internal/ResearchHubPanel.tsx`：工作区胶囊正文显示目录 basename（`title` 保留完整路径与 `data-workspace-path` 供可测/悬停）。
   - `packages/deep-research-pack/src/client/method-library/internal/MethodLibraryView.tsx` + `apply.ts` + `ResearchHubPanel.tsx`：新增可选 `hideTitle?: boolean`，由 `ResearchHubPanel` 经已有 `HubMethodLibrarySlotProps` 透传以消除第二行重复的「方法库」大字（严守 `client-domain-graph` 零跨域直引）。
3. **W1-3 · 右栏 `🧭 开始` 上下文聪明卡片（稳健方案 B，零自动抢跳）**：
   - 在 `packages/deep-research-pack/src/client/contract/rightbar-nav.ts` 新增 `openGuideReplacementResource(tab, address)` 唯一门面（`tab.actions.openResource(address, { replaceTab: true })`）。
   - `apply.ts` 向 `ResearchGuideTab` 注入 `finalAvailability`；`ResearchGuideTab.tsx` 读当前 `sessionId` 的 `researchRun` 态势投影与 `finalAvailability`（已交付时主动 `ensure` 终稿可用性），分 4 态渲染：
     - **已交付且终稿可用（或未判 missing）**：撤掉三步教学，主按钮「打开研究报告」（`data-testid="guide-open-final"`），次按钮「查看当前研究进度」（保留 `data-testid="guide-open-status"`），底部「底层研究文件」（`data-testid="guide-open-files"`）；
     - **已交付但终稿缺失（`missing`）**：明示终稿文件不在盘，不给打不开的「打开研究报告」按钮，主按钮路由至「查看当前研究进度」（`guide-open-status`）；
     - **进行中 / HITL 待确认 / 重跑中**：撤掉“去左侧提问”教学，展示当前阶段标与简要提示 + 主按钮 `guide-open-status` + `guide-open-files`；
     - **全新空白 / 未绑定会话**：保留三步研究节奏 + `guide-open-status` + `guide-open-files`（100% 兼容现有探针与单测）。
   - 全部新增可见文案同步写入 `locales/zh-v55.ts` 与 `locales/en-v55.ts`（day-one 双语）。

## 判据形状

不适用（不引入新的盘上/门禁判据；仅消费已有 `researchRun` 投影、`finalAvailability` 与 Loader `SURFACE_HIDDEN` 既有判据）。

## 验收标准

1. `tests/vendor/bundle-composition.vendor.spec.ts`（`pnpm test:vendor`）验证新增 7 行在真实 DSH Loader 组合中零跳过且 `disabled: true`，`SURFACE_REQUIRED` 全在场；`pnpm verify`（含 `surface-disabled-sync`、`client-domain-graph`、`client-vocab`、`client-tokens`、`client-keys`）全绿。
2. 新增/更新 keyless 单测覆盖：① `ResearchGuideTab` 空白 / 进行中 / 待确认 / 已交付可用 / 已交付缺失 5 态 + 中英文渲染与 `openGuideReplacementResource`；② `ResearchHubPanel` basename 展示 + `title` 保留完整路径 + `hideTitle` 去重验证。
3. `pnpm test`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`、`pnpm build`、`pnpm release:check` 全绿。
4. 真浏览器验证：`client-load.entry.ts`（含活 DOM 验证「切换工作区」不折行、`ui-session-panel` 缺席、设置页无「个性化推荐」）与重启后的 `run-driver.ts up --force-probe` 全绿。
5. 通过 Fresh-Context 双轴隔离审查（Spec + Standards），修复全部发现项，沉淀 `notes/implemented/feature/2026-12-31-non-dsh-ux-polish-wave1.md` 并同步归档本卡与研究题。

## 关闭条件

全部验收标准达成、Note 落地且双轴审查闭环后，同变更 `git mv` 本卡至 `_archived/settled_issues/` 并将 `_backlog/research/non-dsh-ux-polish/` 归档至 `_archived/research/`。
