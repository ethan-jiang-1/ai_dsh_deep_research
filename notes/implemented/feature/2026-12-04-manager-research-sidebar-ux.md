# Agent Note: 面向管理者的「无痛研究参谋台」侧栏与首屏重塑

Status: implemented

## Problem

在通用 DSH 底座形态下，左侧栏与空白首屏暴露了明显的通用对话工具与工程实现心智：

1. 顶栏与空行主按钮固定为「新会话」，正式深度研究课题与随手试探/未立项对话平铺在同一目录树下（仅靠 8px 状态圆点区分），且单工作区下高调暴露原始目录名 `research-workspace`；
2. 侧栏、顶栏状态胶囊与首屏徽标外溢 `HITL1 / W2 / drt_<slug> / 多智能体` 等内部术语，而侧栏顶部「研究工作台」又与下方会话列表职责撞车；
3. 空白首屏同屏暴露过多分散配置入口与 6 张模板卡，对非 AI Agent 专家的管理者造成入门压迫。

## Decision

在严格遵守 `vendor/dsh/` 只读铁律与「借用 DSH 原生能力、零自造协议/存储」前提下，以以下五条架构与产品规则完成研究侧栏与首屏重塑（完整设计推敲与可交互原型留存 归档卡（`_backlog/_archived/settled_issues/2026-12-04-manager-research-sidebar-ux.md`） 与 调研目录（`_backlog/_archived/research/sidebar-research-ux/README.md`））：

1. **Loader 第一类语义替换 `ui-sidebar`，同时保持 `ui-workspace` 启用并严守 `SlotCore` 单声明铁律**：
   - `packages/deep-research-pack/cordis.patch.yml` 以 `disabled: true` 关闭通用 `ui-sidebar`（纳入 `tests/vendor/bundle-composition.vendor.spec.ts` 的 `SURFACE_HIDDEN` 契约与 [client-ui.md §2.0](../../../docs/contracts/client-ui.md#cockpit-surface) 白名单），由 [ResearchSidebarShell.tsx](../../../packages/deep-research-pack/src/client/sidebar/internal/ResearchSidebarShell.tsx) 接管 `sidebar` 与 `shell.leading` 两槽、原样声明全部 8 个标准 `sidebar.*` 子槽，并将主入口改为「新研究 / New Research」；
   - **不禁用 `ui-workspace`**，继续复用原生 `uiWorkspace` 服务、Hero `WorkspacePicker` 与全局 controller；[ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/sidebar/internal/ResearchSidebarBrowser.tsx) 仅以 `priority: -1` 占领 `sidebar.workspaces` 单槽，**严禁重复声明 `ui-workspace` 的 5 个子槽**（避免 `SlotCore` 启动期抛重复声明异常），全部行操作直调原生 `uiWorkspace` / `remote.session` / `workspaces` 公开服务与 `@deepseek-ai/dsh-client-ui-primitives`。
2. **纯确定性分区 + 复用原生右栏简报，绝不自造第二套简报视图或后端索引**：
   - [sidebar-partition.ts](../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts) 以 DSH 原生 `SessionListState` 与 Host `sessionProjections` 增量下发的 `researchRun` 投影为唯一权威输入，将顶层会话确定性划为 `draft / active / delivered / other / archived`：缺省或 `null` 投影严格归入 `other`（绝不伪造为正式研究），`active` 内 `hitl_pending` 置顶，`delivered` 呈清爽单行书架且点击直调既有 `openSessionFinal(sessionId, deliveredPath)` 在 DSH 原生右栏展开 `ResearchFinalTab`（缺路径时安全回退 `openSession`）；`other` 默认折叠并提供零弹窗「深挖 / 发起深度研究」（非 Lead 会话自动 fork 到 Lead）与 7 天旧对话整理；单工作区自动隐藏目录切换栏。
3. **表层人话化 + 首屏减负，同时保留常驻默认指示器与旧三槽兼容件**：
   - 表层双语词典（`packages/deep-research-pack/src/client/locales/`）统一去除 `HITL1 / HITL2 / W2 / drt_` 等工程术语，审计版、图谱、证据卡与悬停明细保留完整专业信息（Progressive Disclosure）；
   - 空白首屏 Hero 徽标改为「研究助手 / Research Assistant」（同步更新 [hero-headline-harness-branding](../../archived/feature/2026-12-03-hero-headline-harness-branding.md) 现行事实），[StartCard.tsx](../../../packages/deep-research-pack/src/client/start-and-chrome/internal/StartCard.tsx) 收敛为 4 张高频管理场景卡，原 `HeroResearchOptions.tsx` 收口为单枚「自动托管 · 偏好」原生 `<Menu>`（后于 V7 退役并由 [DefaultsModal.tsx](../../../packages/deep-research-pack/src/client/defaults/internal/DefaultsModal.tsx) 承接），侧栏主面板入口改名为「方法与归档」；
   - **保留 [DefaultsButton.tsx](../../../packages/deep-research-pack/src/client/defaults/internal/DefaultsButton.tsx)**（composer 常驻 D50 项目默认状态与配置异常告警位，不并入仅在空白首屏出现的 `HeroResearchOptions`）与 **[ResearchSessionRow.tsx](../../../packages/deep-research-pack/src/client/sidebar/internal/ResearchSessionRow.tsx)**（作为未来上游开槽撤回薄壳时的休眠回退兼容件）。
4. **接管原生壳必须补齐完整宿主交互 Parity 与跨面板单一真值**：
   - 替换原生 `ui-sidebar` / `sidebar.workspaces` 后，宿主隐式提供的归档 6 秒撤销 `Toast`、已归档恢复抽屉、`WorkspaceArchiveError` 停止确认、归档当前会话安全落点、`role="treeitem"` / `aria-selected` / IME 组合态守卫、`session.new` 服务级所有权以及跨面板共享的 `selectedWorkspacePath` 与 Hub 离场守卫，统一由本包显式承接（细则与防线见 [BUG-515..531 批 Note](../../archived/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md) 与 [BUG-640..656 批 Note](../../archived/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)）。
5. **不放宽 Lead 的「HITL1 零例外」防线（原卡 Slice 3 模型面暂缓）**：
   - 保持 [lead.patch.yml](../../../packages/deep-research-pack/presets/lead.patch.yml) 与 `tests/pack/scripts/presets.spec.ts` 的 `HITL1 零例外` 契约不动，不为“纯思路探讨/概念快问”向 Lead 开隐式免弹卡口子；UI 侧一键「深挖」对历史非研究会话与非 Lead 会话独立成立。原 Slice 3 模型面收口为延后观察项，登记于 [triggers.md](../../../_backlog/triggers.md)。

## Alternatives considered

- **保留 `ui-sidebar` 用 CSS `::after` / `:has(...)` 改文案与隐藏区**：属脆性 DOM hack，破坏无障碍语义、双语切换与上游样式升级兼容性。
- **禁用 `ui-workspace` 或自建后端研究列表接口与第二份会话 store**：重复造轮子且丢失原生 `WorkspacePicker`、快捷键、会话生命周期与全局 controller。
- **在中栏对话区自造「简报 / 对话」双模式切换器**：与既有右栏 `ResearchFinalTab`（`BriefView` + 原生全屏三栏精读）重复实现并制造同步分叉。
- **左侧栏顶部分栏双轨 Tab（方案 B：「正式研究 | 随手聊」）**：把非研究闲聊抬成 50% 一等公民，稀释深度研究工作台定位。
- **将 `DefaultsButton` 合并进 `HeroResearchOptions`**：`HeroResearchOptions` 仅在空白首屏可见，发首句即消失；合并会丢失会话全程的项目默认状态与「需检查」异常告警位。
- **立即删除 `ResearchSessionRow.tsx` 旧三槽**：文件轻量且零运行期开销，保留为休眠兼容件可在未来上游 `ui-sidebar` 开放扩展槽、本包撤回薄壳时平滑回退。
- **按原卡 Slice 3 放宽 Lead 对隐式轻问答免弹 HITL1**：直接冲击 BUG-006（门①）零逃逸防线；因 Lead 刻意不挂 `tool-web`，模型一旦将需查证的问题误判为轻问答就会凭训练记忆裸答，且改动模型可见面需全量重录快照与新增多 trial 行为探针，当前收益低于风险。

## Verification

- **组合面、纯分区与侧栏组件回归**：`tests/vendor/bundle-composition.vendor.spec.ts`（`SURFACE_HIDDEN` 含 `ui-sidebar` 零跳过校验）、`tests/cockpit/lib/workspace/sidebar-partition.spec.ts`（全状态与坏输入变异矩阵）、`tests/cockpit/client/research-sidebar.spec.ts`（薄壳双语、三段分区、报告直达、一键深挖、归档撤销/恢复、快捷键与工作区回落）、`tests/cockpit/client/start-card.spec.ts`、`tests/cockpit/client/research-session-row.spec.ts` 与双语/token/key 守卫均纳入常规 `pnpm verify` + `pnpm test` 绿线。
- **真浏览器与多轮缺陷硬化**：`checks/smoke/client-load.entry.ts` 验证研究薄壳「新研究」主钮与三段式参谋台真挂载；上线后的实机走查与探索验证覆盖了 `BUG-515..679` 多轮跨面板与宿主 Parity 缺陷批修复。
- **本次收口验证**：2026-12-05 Owner 授权收口时复跑全量 `pnpm verify`（64/64 全绿）与 `pnpm test`（`test:spec` + `test:checks` 全绿，0 fail）。

## Consequences

- **所得**：左侧栏与空白首屏从通用聊天底座收敛为面向管理者的「参谋台」（待拍板置顶、报告书架直达简报、其他对话安静折叠、零工程黑话），且全程 100% 复用 DSH 原生会话、投影与右栏能力、零修改 `vendor/dsh/`。
- **代价与上游回迁条件**：接管 `ui-sidebar` 与 `sidebar.workspaces` 带来约 1.5k 行客户端维护面与持续宿主 Parity 义务；一旦上游 `vendor/dsh` 在 `ui-sidebar` 开放 `sidebar.newSession` 或在 `ui-workspace` 开放原生分组槽位，应优先撤回自研薄壳回迁轻量注入。
- **延后项边界**：Lead 纯思路轻问答免弹 HITL1（原 Slice 3）未实施；若未来实机高频出现“用户只想先聊思路却被三问考卷反复打断”的明确痛点，按 [triggers.md](../../../_backlog/triggers.md) 重议并优先评估“仅显式口令免弹”而非隐式放宽。

## Related

- 现行合同正本：[client-ui.md](../../../docs/contracts/client-ui.md)
- 归档实施卡与调研：`_backlog/_archived/settled_issues/2026-12-04-manager-research-sidebar-ux.md` · sidebar-research-ux 调研（`_backlog/_archived/research/sidebar-research-ux/README.md`）
- 延后触发登记：[triggers.md](../../../_backlog/triggers.md)
- 关联决策与后续 Parity 硬化：[hero-headline-harness-branding](../../archived/feature/2026-12-03-hero-headline-harness-branding.md) · [BUG-515..531 侧栏接缝批](../../archived/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md) · [BUG-640..656 快捷键与离场守卫批](../../archived/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 核心实现与守卫：[ResearchSidebarShell.tsx](../../../packages/deep-research-pack/src/client/sidebar/internal/ResearchSidebarShell.tsx) · [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/sidebar/internal/ResearchSidebarBrowser.tsx) · [sidebar-partition.ts](../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts) · [sidebar-shell-and-wiring.spec.ts](../../../tests/cockpit/client/sidebar/sidebar-shell-and-wiring.spec.ts) · [sidebar-partition.spec.mjs](../../../tests/cockpit/lib/workspace/sidebar-partition.spec.ts)
