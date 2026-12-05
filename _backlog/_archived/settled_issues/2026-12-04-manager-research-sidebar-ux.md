---
status: 已结
opened: 2026-12-04
---

# 推敲：面向管理者的「无痛研究参谋台」体验重塑（纯 DSH 原生机制落地）

> 立卡：2026-12-04 ｜ 状态：已结（2026-12-05，Slice 1+2 与 UI 一键升格已落地并经多轮加固，Slice 3 模型面延后入 triggers） ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [manager-research-sidebar-ux](../../../notes/implemented/feature/2026-12-04-manager-research-sidebar-ux.md)（业务验收：用户 2026-12-05 授权收口；Slice 3 模型面 deferred → [triggers](../../triggers.md)）

**问题与期望结果：** 当前实机界面停留在通用聊天底座与 Agent 工程师心智：顶栏按钮与空行写死「新会话」，正式深度研究与普通问答平铺混排在 `research-workspace` 目录下（仅靠 8px 圆点区分），表层暴露 `HITL1 / W2 / drt_<slug> / 证据卡数 / 多智能体` 等内部黑话，且侧栏「研究工作台」与会话列表职责重叠、空白首屏旋钮过多。面向**非 AI Agent 专家的管理者**，期望在**完全借用 DSH 原生能力与原生机制、不改 `vendor/dsh`、零自造轮子**的前提下，重塑左侧栏为「参谋台」（「新研究」主钮 + 进行中/研究报告/折叠其他对话三段隔离 + 点击已交付报告直达右栏简报）、完成表层去黑话与首屏减负，并打通“先聊思路 → 零弹窗立项”的真实分流闭环。

**当前情况：** 调研与可交互原型已收敛并获用户确认——详见 [sidebar-research-ux 题名页](../research/sidebar-research-ux/README.md)、[Owner 定案](../research/sidebar-research-ux/2026-12-04-owner-manager-ux-decision.md) 与 [prototype-sidebar-ux.html](../research/sidebar-research-ux/prototype-sidebar-ux.html)（默认视图「★ 管理者无痛版」）。已逐一核验 `vendor/dsh`（`dsh-v0.2.1-rc.5`）的 `ui-sidebar`、`ui-workspace`、`ui-slots`（`SlotCore`）、`ui-renderer` 与本包 `researchRun` 投影源码，确认全部能力可纯靠 DSH 原生槽位、原生服务与 Loader patch 组合落地。

**未决问题：** 无设计阻塞项；仅保留两项实施期实测校准：① Slice 3 放宽纯思路探讨轻问答后，须经真模型行为探针证实正式研究 `HITL1` 门①零逃逸；② 落地时确认 `ResearchSessionRow.tsx` 旧三槽在 `sidebar.workspaces` 接管后的保留/清理口径（避免挂死代码）。

**下一步：** 等待用户明确实施授权后，按 **Slice 1 → Slice 2 → Slice 3** 垂直切片落地（先落 P0 Slice 1：左侧栏参谋台 + 表层去黑话 + 点击报告直达右栏简报，独立验收后再进 Slice 2 / Slice 3）。

---

## 核心原则：严格借用 DSH 原生机制，绝不自造轮子

本卡所有改动严守 **DSH 原生优先** 与 **`vendor/dsh` 只读红线**（D10 / D18）：

| 产品能力 | 绝不自造的东西 | 直接借用的 DSH 原生能力 / 本包既有设施 |
|---|---|---|
| **「新会话」→「新研究」主按钮** | 不写 CSS `::after` 改字 hack；不改 `vendor/dsh`；不自建快捷键/布局系统 | DSH Loader 第一类语义（`cordis.patch.yml` 的 `- id: ui-sidebar; disabled: true`，同 `ui-trajectory` / `ui-schedule`）+ 在 `sidebar` 与 `shell.leading` 注册极薄研究壳，原样声明 8 个标准子槽，直连原生 `uiWorkspace.startSession`、`layout.toggleSidebar`、`layout.selectPanel`、`shortcuts.catalog` |
| **三段式左侧栏（进行中 / 研究报告 / 折叠其他对话）** | **不自建后端列表接口、不自写磁盘索引、不自造第二份会话 store、不禁用 `ui-workspace`** | **保持 `ui-workspace` 启用**（继续复用 `uiWorkspace` 服务、Hero `WorkspacePicker` 与全局 controller）；本包仅以 `priority: -1` 注册 `sidebar.workspaces` 单槽，**不重复声明 `ui-workspace` 的 5 个子槽**（严格遵守 `SlotCore` 单声明铁律）；数据 100% 消费原生 `useSessions` + `useWorkspaces` + Host `sessionProjections`（既有 `researchRun` 投影）；行操作 100% 直调原生公开 API（`uiWorkspace.openSession` / `pinSession` / `unpinSession` / `archiveSession` / `unarchiveSession` / `pickDirectory`、`remote.session.rename`、`sessions.search`）；UI 组件与颜色 100% 用 `@deepseek-ai/dsh-client-ui-primitives` + `--dsw-*` 语义令牌 |
| **点击已交付报告直接看简报** | **绝不在中栏对话区自己再造第二套“简报 / 对话”视图切换器** | 直接调用本包既有 `openSessionFinal(sessionId, deliveredPath)`（底层 = DSH 原生 `uiWorkspace.openSession` + `sidebarRight.openResource`），自动在 DSH 原生右栏打开 `ResearchFinalTab`（默认 `BriefView` 简报视图，并天然支持原生 `sidebar.fullscreen` 全屏精读） |
| **管理者表层去黑话** | 不改 canonical 工件/协议字段、不删深层审计信息 | 复用 DSH `ctx.locale` 与本包既有 `src/client/locales/{zh,en}*.ts` 双语字典；表层给管理者人话，审计版/证据卡/图谱/悬停仍保留完整专业细节（Progressive Disclosure） |
| **首屏减负 & 工作台去重** | 不隐藏/破坏 DSH 原生 Hero 工作区或角色选择器，零 `:has(...)` CSS hack | 直接精简本包已挂在原生槽位的 `StartCard`（`conversation.input.dock`）、`HeroResearchOptions`（`conversation.hero.options`）、`DefaultsButton`（`conversation.input.toolbar`）与 `ResearchHubPanel`（`sidebar.panellist`） |
| **零弹窗升格立项 & 先聊后研** | 不造重型立项表单弹窗、不发明自定义立项 RPC、不破 `BUG-006` 门① | 复用 DSH 原生 `remote.session.prompt` / `inputActions.insertText` 发起立项、原生 `dsh-session-title` / `session-title-fallback` 自动拟课题名、原生 `ask_user_question` 承接确认卡；Lead 仅对纯思路探讨/轻问答放行 1 轮自然对话，凡启动检索/建档仍 100% 走 HITL1 |

---

## 已知与未决

### 已核验的 `vendor/dsh` 真实机制事实

1. **`ui-sidebar` 可安全经 Loader `disabled: true` 替换**：核查 `vendor/dsh/packages/client/ui-sidebar/src/client/index.ts` 及全仓引用，确认 `ui-sidebar` 不提供任何 Cordis service，也无其他启用插件依赖其 `sidebar` 词典；它只注册 `sidebar`（含 8 个子槽）与 `shell.leading`（`HeaderLeadingControls`，折叠态/桌面端展开与新建按钮）。本包接管时须同时注册 `sidebar` 与 `shell.leading` 两槽，并同步更新 [bundle-composition.vendor.spec.mjs](../../../tests/vendor/bundle-composition.vendor.spec.mjs) 的 `SURFACE_HIDDEN` 契约与 [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md) §2.0 出厂面白名单。
2. **`SlotCore` 单声明铁律（关键防坑）**：核查 `vendor/dsh/packages/client/ui-slots/src/index.ts` 与 `vendor/dsh/packages/client/ui-renderer/src/client/scoped-slots.tsx`，同一子槽名只能被单个 registrant 声明（重声明会在启动期抛 `slot "..." is already declared`），且组件只能 `renderSlot` 自己声明的子槽。因此：
   - 替换 `sidebar.workspaces`（`priority: -1`）且保持 `ui-workspace` 启用时，**不得**重复声明 `ui-workspace` 的 5 个子槽，行菜单与行操作直接调原生 `uiWorkspace` / `sessions` / `workspaces` / `remote.session` 服务并用 `ui-primitives` 的 `Menu` / `Modal` / `Tooltip` 渲染；
   - 替换 `sidebar` 时因已通过 `disabled: true` 关闭 `ui-sidebar`，本包薄壳可以且必须原样声明全部 8 个 `sidebar.*` 子槽，使 `BrandMark`、`ResearchHubPanel`、`sidebar.workspaces`、`sidebar.settings`、`sidebar.footer.action` 全量无缝挂载。
3. **Host `researchRun` 投影已就绪**：[research-projection.ts](../../../packages/deep-research-pack/src/lib/events/research-projection.ts) 已随 `useSessions` 增量下发 `{ slug, phase, hitlKind, deliveredPath, updatedAt }`，零新后端协议、零 N+1 `follow` 请求。
4. **Lead 真实行为约束**：[lead.patch.yml](../../../packages/deep-research-pack/presets/lead.patch.yml) 现行规定“HITL1 零例外”，且 Lead 刻意不挂 `tool-web`。因此把“左侧栏与人话体验改造（Slice 1/2）”和“Lead 纯思路轻问答边界放宽（Slice 3）”解耦，避免未验证模型行为前阻塞前端体验交付。

### 排除项（本卡不做）

- 不改 `vendor/dsh/` 任何代码（D10；上游若未来开放 `sidebar.newSession` 或自定义分组槽，另行瘦身回迁）；
- 不修改 run bundle 文件格式（`question.md` / `protocol.json` / `final/brief*.json`）与 `run-accept` 门禁口径；
- 不新增用户侧外部依赖或云端存储，所有状态严格遵循 DSH 原生会话与投影。

---

## 方案与取舍

拆为 3 个独立可验证的垂直切片（D8：最薄全路径先行）：

### Slice 1（P0 · 核心主路径）：左侧栏参谋台 + 表层去黑话 + 报告直达简报

- **纯函数分区层**（新增 `packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts`）：
  - 输入 = DSH 原生 `SessionListState`（含 `researchRun` 投影）+ 工作区归属 + 搜索词；
  - 输出 = `{ drafts, active, delivered, other }`，严格排序：`active` 内 `hitl_pending` 置顶于 `running/intake`，各段内按 `updatedAt` 倒序；
  - 分类规则见下方 `## 判据形状`。
- **DSH `sidebar` + `shell.leading` 薄壳**（`cordis.patch.yml` 置 `ui-sidebar: disabled: true`）：
  - 顶部主钮改名为 **「新研究」**（en `New Research`），直连既有 `startResearch()`；
  - 原样声明 8 个标准子槽并保留宽/窄收折、macOS 桌面端 `shell.leading` 控制、快捷键提示与滚动条显隐体验。
- **DSH `sidebar.workspaces` 参谋台浏览器**（`priority: -1`，保持 `ui-workspace` 启用）：
  - **第一区「进行中」**（0 条自动隐藏）：`hitl_pending` 呈暖琥珀轻卡（「方案待确认」/「终稿待审阅」），`running/intake` 呈紧凑单行带蓝呼吸点（「正在收集与核验资料」）；
  - **第二区「研究报告」**（已交付）：清爽单行书架（课题名 + 相对时间，去掉第二行证据数/轮次噪音）；点击默认调用既有原生 `openSessionFinal(sessionId, deliveredPath)` 直达右栏简报视图，悬停/菜单同时提供「查看对话」「置顶」「重命名」「归档」；
  - **第三区「其他对话 (N)」**：默认折叠在底线下方（选中内部对话时自动展开），无唠叨解释横幅，行操作提供一键「发起深度研究」（零弹窗，复用既有会话或预填立项指令交 Lead 自动拟题），菜单提供安静的「归档 7 天前对话」批量调用原生 `uiWorkspace.archiveSession`；
  - **单工作区去目录噪音**：仅 1 个工作区时隐藏顶部的 `research-workspace` 文件夹行，工作区切换安静收进底部区域；多工作区时自动显出轻量工作区切换胶囊。
- **表层管理者人话化词典**（`zh.ts` / `zh-cockpit.ts` + 镜像 `en.ts` / `en-cockpit.ts`）：
  - 统一清理侧栏、顶栏 `ResearchHeaderPill`、`ResearchStatusTab` 焦点卡等表层的 `HITL1 / HITL2 / W2 / drt_slug` 工程词；审计版、悬停明细、图谱与证据卡继续完整保留专业信息。

### Slice 2（P1 · 首屏减负与导航去重，前置 = Slice 1）

- **工作台入口去重**：侧栏顶部 `sidebar.panellist` 的研究工作台不再显示与下方冲突的重复计数，定位明确为低频的「方法与归档」（`ResearchHubPanel` 继续承载归档/停放历史 + 方法库 + 研究偏好）。
- **空白首屏瘦身**：
  - `BrandMark` Hero 去除 `多智能体` 技术徽标，保留干净 `Orca 深度研究` + 管理者人话副标题；
  - `StartCard` 起题灵感卡从 6 张收敛为 4 张高频管理场景（行业格局 / 标的尽调 / 方案对比 / 事实核查）；
  - 将 `HeroResearchOptions`（方法 / 视角 / 工作台）与 `DefaultsButton` 收口为统一轻入口（默认全自动托管，按需展开），不删原生工作区与角色选择器。

### Slice 3（P1 · 先聊后研闭环，前置 = Slice 1）

- **Lead 轻问答分流边界**：修订 `presets/lead.patch.yml` 与 `presets/lead/skills/research-brief/SKILL.md`，保持“凡启动检索/建档 `drt_<slug>`，HITL1 零例外（门①不变）”，仅对纯思路探讨/概念快问/非检索轻对话放行 1 轮自然简答并在末尾轻提示可立项深挖，避免用户随便问一句就被强弹 3 问考卷。
- **零弹窗一键立项**：在「其他对话」行操作或会话顶栏点击「发起深度研究」，直接经原生 `remote.session.prompt`（或 `inputActions.insertText` 守住 D18 边界，实施前确认是否自动发送或一键预填）触发 Lead 立项并由原生标题机制自动起题。

### 取舍记录

- **舍弃「在中栏对话区自造简报/对话双模式视图」**：虽然原型里直观演示了报告优先感，但在 DSH 中 `ResearchFinalTab`（`BriefView`）已是原生右栏资源页签且具备全屏三栏精读。直接用 `openSessionFinal` 借用 DSH 原生能力，零重复代码、零同步分叉。
- **舍弃「顶部分栏双轨 Tab（方案 B）」与「保留 `ui-sidebar` 用 CSS 改字」**：前者把闲聊抬成 50% 一等公民；后者属脆性 hack，破坏无障碍与测试。

---

## 判据形状

本卡引入左侧栏四分类纯折算谓词（`draft | active | delivered | other`），按 D51/D52 锚定如下：

- **权威事实**：
  1. 会话空白态与归档态 = DSH 原生 `SessionListState`（`session.blank`、`workspaces.archivedSessionIds`、`session.origin === 'subagent'`）；
  2. 研究生命周期态 = Host `sessionProjections` 增量折算并下发的 `ResearchRunProjection`（`phase: 'idle' | 'intake' | 'running' | 'hitl_pending' | 'delivered'`、`slug: string | null`、`hitlKind`、`deliveredPath`、`updatedAt`）。
- **读取方**：左侧栏纯函数分区器（`src/lib/workspace/sidebar-partition.ts`）与 `ResearchSidebarBrowser` 薄渲染组件。
- **坏输入**：
  - `projection === null` 或 `undefined`（冷会话/历史非研究会话）→ 严格归入 `other`（其他对话），**绝不**伪造为正式研究；
  - `phase === 'delivered'` 但 `deliveredPath === null` → 仍列在「研究报告」区，点击安全回退 `uiWorkspace.openSession(id)` 而不崩、不伪造路径；
  - `phase === 'idle' && slug !== null`（历史仅读过目录或异常回退态）→ 以 `slug !== null` 归入 `active`（已绑定档案态），或按显式规则分流，禁止静默丢失会话；
  - `origin === 'subagent'` 队员子会话 → 沿用 DSH 原生过滤，不污染顶层研究列表；
  - 非法/缺失 `updatedAt` → 视作 `0` 排末尾，不产生 `NaN` 破坏排序。
- **旧形态**：100% 兼容既有盘上历史会话与冷缓存投影，零磁盘迁移、零新增持久化文件；若上游 DSH 未来原生提供 `sidebar.newSession` 槽或列表分组扩展点，可平滑删薄壳回迁。
- **反证**：在 `tests/cockpit/lib/workspace/sidebar-partition.spec.mjs` 建立覆盖全状态组合与坏输入的变异矩阵（`blank` / `hitl_pending(hitl1|hitl2)` / `running` / `intake` / `delivered(with/without path)` / `idle(with/without slug)` / `null projection` / `subagent` / `archived` / `search query`），验证任一分支都不出现会话静默消失、串区或把闲聊误判为正式研究。

---

## 验收标准

### Slice 1（P0）验收

1. **组合层与出厂面契约**：[bundle-composition.vendor.spec.mjs](../../../tests/vendor/bundle-composition.vendor.spec.mjs) 更新 `SURFACE_HIDDEN` 纳入 `ui-sidebar` 且断言零跳过、零误关，运行 `pnpm test` 全绿。
2. **纯分区状态机回归**：新增 keyless 单元测试 `tests/cockpit/lib/workspace/sidebar-partition.spec.mjs` 覆盖上述全部判据与反证矩阵（先红后绿）。
3. **DSH 原生装配与无冲突验证**：
   - `pnpm verify`（含 `client-keys` / `client-effect-wrap` / `client-tokens` / `cockpit-doc-registry`）与 `pnpm typecheck && pnpm lint` 全绿；
   - keyless 双语守卫（`client-locale.spec.mjs` / `cjk-source.test.mjs` / `i18n.spec.mjs`）全绿（zh/en 成对齐全）；
   - 真浏览器 keyless 冒烟 `checks/smoke/client-load.entry.mjs` 证实：`sidebar` / `shell.leading` / `sidebar.workspaces` 零 `SlotOwnershipError` 与重复子槽报错、顶部显示「新研究」、三段分区按真实投影正确渲染、点击已交付报告触发右栏 `ResearchFinalTab` 打开。
4. **真浏览器像素与业务验收**：在实机启动 `run-driver` 人工走查——表层无 `HITL1 / W2 / drt_` 黑话，单工作区无 `research-workspace` 文件夹噪音，折叠「其他对话」视觉干净，置顶/重命名/归档/搜索均通过 DSH 原生能力正常工作。

### Slice 2（P1）验收

5. 空白首屏模板卡为 4 张、无 `多智能体` 噪点、偏好控件收口为单一轻入口，且侧栏「方法与归档」不与下方报告列表出现重复计数；`StartCard` 单测与 `client-load.entry.mjs` 全绿。

### Slice 3（P1）验收

6. [presets.spec.mjs](../../../tests/pack/scripts/presets.spec.mjs) 与既有 `run-gates` 全绿；新增真模型行为探针覆盖双分支——① 明确研究请求 100% 触发 HITL1（门①零逃逸）；② 纯思路探讨/轻问答 1 轮自然回应不强弹三问考卷并留在「其他对话」。

---

## 关闭条件

- Slice 1–3 全部按验收标准通过（或经用户明确拆出/延后后续切片并登记去向）；
- 同步更新现行合同文档 [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)（§2.0 出厂面白名单 + 左侧栏与首屏节）；
- 落成实现 Note `notes/implemented/feature/2026-12-04-manager-research-sidebar-ux.md`，经用户完成实机业务验收；
- 与本卡归档至 `_backlog/_archived/settled_issues/` 及研究目录 [sidebar-research-ux](../research/sidebar-research-ux/README.md) 归档同一变更完成。
