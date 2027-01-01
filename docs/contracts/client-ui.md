# 研究驾驶舱（Research Cockpit）：观察面 client 套件合同

> **读法**：本页是驾驶舱**架构、出厂面白名单、数据通道、分层与防御红线**的当前合同正本；全量源码模块路径清单由 [reference/cockpit-registry.generated.md](../reference/cockpit-registry.generated.md) 自动生成（`docs-reference-fresh` 门禁校验新鲜度）。
> 命名分层正本 = §1（历史定夺见 [cockpit-naming 快照](../../notes/archived/architecture/2026-09-28-cockpit-naming.md)）；运行模型与四类状态 = [data-model.md](./data-model.md)。

## 1. 定位与命名分层

**一句话**：DSH Web GUI 右栏与工作台的观察面 client 套件——多 agent 研究运行期间，人在这里"看仪表、关键时刻接手"（[architecture.md §6](../architecture.md) 纯配置包教义的有界例外 = [observability-gui Note](../../notes/implemented/feature/2026-09-24-observability-gui.md)；另一处 = 抓取回退 provider，[fetch-fallback Note](../../notes/implemented/architecture/2026-10-27-fetch-fallback-provider.md)）。

| 层 | 名 | 指什么 | 改动频率 |
|---|---|---|---|
| 伞 | 观察面 | 驾驶舱 + 仪表盘投影（只读观察边界，见 [observability-gui Note](../../notes/implemented/feature/2026-09-24-observability-gui.md)） | — |
| **套件** | **研究驾驶舱（Research Cockpit）** | `src/client/` 的 React 件全体 | **最频** |
| 折算层 | folds | `src/lib/` 纯函数谓词（keyless 单测；驾驶舱与 HTML 投影共享 HITL/步骤适配） | 少 |
| 投影 | 仪表盘（run-dashboard） | `probes/analyze/run-dashboard.ts` 只读 HTML 投影（抛弃型、永不入库） | 少 |

目录名守 DSH 双半约定 host/client（不叫 `src/cockpit/`）；套件名钉 `src/client/index.ts` 头注。

## 2. 构成（出厂面白名单与核心件）

<a id="cockpit-surface"></a>
### 2.0 出厂面契约（哪些出厂入口在、哪些不在）

研究界面是**一张白名单**，用 Loader 第一类语义（后置 bundle 层按 id `disabled: true`）关面，不用 CSS 隐藏。机检守卫 = L0 `surface-disabled-sync`（`cordis.patch.yml` ↔ `SURFACE_HIDDEN` ↔ 本节 ↔ 双语包 README 四方全等 + Host 引擎不可禁用护栏）+ [bundle-composition](../../tests/vendor/bundle-composition.vendor.spec.ts)（真 Loader 零跳过 + 两侧白名单与 Host 共存实检）；像素面归真 Web 证据。

| 面 | 出厂行 | 状态 | 为什么 |
|---|---|---|---|
| 主区 Trajectory 页签 | `ui-trajectory` | 关 | 展示 harness 内部事件流，非研究证据；证据在 `drt_<slug>/` |
| 右栏 New Terminal | `ui-sidebar-terminal` | 关 | 研究逃生口不是 shell；工作区是文件面的 |
| 左栏 自动化任务 | `ui-schedule` | 关 | 四研究角色不挂定时任务工具，不暴露空壳定时面板 |
| 左栏 更多 / 右栏 更多工具 | `entry-customization` | 关 | 取消固定与 `cordis` 创建插件流程不属于深研工作台 |
| 左栏 插件管理 | `ui-plugin-manager` | 关 | 研究 profile 的插件装卸统一走 CLI，界面保持纯研究导航 |
| 左栏 通用壳 | `ui-sidebar` | 关 | 由本包极薄研究侧栏壳（`ResearchSidebarShell` + `ResearchHeaderLeading`）替代，原样声明 8 个标准子槽，主入口改为「新研究」 |
| 预设选择器与设置页 | `ui-agent-preset` | 关 | 单用户入口（`lead`）无需选角色；关面后 Hero 静默退场、移除 Settings「Agent 预设」及 `cordis` 后门，Host 11 个预设保持原生注册 |
| 官方品牌装饰画布 | `ui-brand-official` | 关 | 关闭 0.3.0 注入 `conversation.hero.frame` 的 `PixelWhale` 画布，保持 Sousa 深度研究空白首页纯净（全部品牌槽位由本包 `BrandMark.tsx` 独立接管） |
| 目标条 / 联网设置 / 权限切换（P0 护栏） | `ui-goal`、`ui-settings-web-search`、`ui-permission` | 关 | 保留 Host `tool-goal`、D31 `deepseek-fallback-fetch` 与 `workspace-write`，堵死前端暂停击穿状态机、保存覆写抓取回退与误切只读三条 P0 暗门 |
| 内部 SOP 技能、工程画布与顶栏外链 | `ui-skill`、`skill-office`、`ui-plan`、`ui-cordis`、`ui-jobs`、`session-log-download`、`command-feedback`、`ui-message-feedback`、`ui-open-in-app` | 关 | 隐藏内部英文 SOP 技能与全局 Office 技能（保留 Host `tool-skill` 与右栏 `office-kit` 预览；详见 [0.2.2 升 pin Note](../../notes/archived/process/2026-12-06-vendor-pin-bump-022rc5.md)）、开发者命令与会话顶栏外部应用入口，使 `/` 与技能目录收口于纯研究面 |
| 开发者与系统设置页 | `ui-settings-shell`、`ui-settings-agent-loop`、`ui-settings-subagent`、`ui-shortcuts`、`ui-settings-session-log`（0.3.0 起 `ui-settings-plugins` / `ui-settings-plugin-inventory` 两个包已从上游移除，Plugins 页并入 settings section） | 关 | 设置弹窗收敛为「通用设置 + 模型」消费级双栏（保留底层 `shortcuts` 服务与 `preset-fallback.ts` 零副作用兜底字典）；通用设置内 `open-document` 与 `developer-tools` 由 `preset-surface.ts` 借原生 `SlotCore priority: -1` 遮蔽 |
| 会话顶栏浮层面板 | `ui-session-panel` | 关 | 移除顶栏「隐藏会话面板」浮层（本地路径/子智能体/任务开发视角），队员与共享任务由驾驶舱「研究状态 › 推理脉络 / 队员动态」原生承接（`ui-subagent`/`ui-agent-team` 软注入，零崩溃） |
| 个性化推荐卡片与插件推荐 | `action-cards`、`client-ui-action-cards`、`creation-recommendations`、`client-ui-creation-recommendations`、`plugin-recommendations`、`client-ui-plugin-recommendations` | 关 | 关闭 DSH 0.3.0 新增个性化推荐开关、回答末尾推荐卡片与模型侧 `official-plugins` 技能注入，避免暴露底层宿主品牌与已禁用插件页入口 |
| 主区 对话 | `ui-chat` | 留（`compact`） | 研究的入口与出口；bundle patch 声明 `transcriptView: compact` 与 `performanceUsage: compact`，静默研究期避免工具瀑布刷屏 |
| 右栏 文件树 | `ui-sidebar-files` | 留 | 终稿页签读 `workspaceFiles`；保留盘上可见性 |
| 右栏 浏览器 | `ui-sidebar-browser` | 上游关（非 desktop） | 沿用 DSH profile 关面机制 |

> **Web 配对设置例外（D1=A）**：Web profile 保留设置弹窗中的「远程连接 / Remote connection」入口用于浏览器配对（桌面端由上游平台过滤自动隐藏）；消费级设置面板保持收敛为「通用设置 / 模型 / Web 远程连接」，不改动上表 Loader 关面集合。

### 核心件索引（全量 `src/{client,lib}` 模块见 [cockpit-registry.generated.md](../reference/cockpit-registry.generated.md)）

| 件 | 文件 | 一句话 | 详情 |
|---|---|---|---|
| Host 研究态势投影 | src/index.ts / research-projection.ts | Host `sessionProjections` 纯增量折算 `researchRun` 跨会话态势 | [§2.1](#cockpit-1) |
| 左栏研究侧栏壳与参谋台 | ResearchSidebarShell.tsx / ResearchSidebarBrowser.tsx / SidebarBrowserSections.tsx / SidebarArchiveSection.tsx / useSidebarArchives.ts / useSidebarSessionActions.ts / sidebar-partition.ts | 极薄 `sidebar`+`shell.leading` 壳（「新研究」+ 一级「方法库」+「开题默认」轻弹窗入口）+ `sidebar.workspaces`（`priority: -1`）三段隔离（进行中 / 研究报告直达简报 / 折叠其他对话）+ 可恢复已归档抽屉 + 底部「研究档案」抽屉（补位/全量 + 原生 HoverCard + 孤儿续跑） | [§2.1](#cockpit-1) |
| 左栏会话研究态 | ResearchSessionRow.tsx | `sidebar.session.row.leading` / `hover` 状态标与右键开终稿 | [§2.1](#cockpit-1) |
| 研究状态页签 | ResearchStatusTab.tsx / ProtocolCard.tsx / InheritedBaselineCard.tsx / QualityRadar.tsx / StatusRecoveryBanners.tsx / StatusActivitySection.tsx | 一眼三看态势台（2A 继承研究基线 + 2B 顾问立项蓝图 + 信源含金量比例条 + 真议题雷达 + Critic 严谨自愈卡 + 断流双键冷静自救 + 顶部 `进度与覆盖 ↔ 推理脉络` 嵌入切换） | [§2.1](#cockpit-1) |
| 流失败恢复指引 | stream-failure.ts | 上游流畸形死亡的人话恢复横幅 | [§2.1](#cockpit-1) |
| 品牌（中华白海豚属 Sousa） | BrandMark.tsx | 侧栏与空首屏 Hero 品牌标/品牌名槽 | [§2.2](#cockpit-4) |
| 面板数据面 | config-tables.ts | 内置打法、判型映射、底线与领域示范纯常量 | [§2.3](#cockpit-6) |
| 右栏研究引导页 | ResearchGuideTab.tsx | 官方 `sidebar.right.tab.guide` 链槽替代 shipped 指南针，按会话态势分态展示（已交付直达终稿 / 进行中直达进度 / 空白三步节奏）+ 底层文件回退 | [§2.1](#cockpit-1) |
| 项目默认与按钮 | DefaultsPanel.tsx / DefaultsButton.tsx / DefaultsModal.tsx | 全产品唯一 `DefaultsModal`（左栏全局入口 + 协议未锁 composer 胶囊共用 `DefaultsPanel` 与 `DefaultsStore`，[project-research-defaults](../../notes/implemented/feature/2026-11-12-project-research-defaults.md)） | [§2.3](#cockpit-6) |
| 全局方法库 | ResearchHubPanel.tsx / MethodLibraryView.tsx / LensesView.tsx | 全幅双栏方法库面板（无二级 Tab 栏）+ 次级 8 视角只读弹窗 + Method Editor 写库队列 | [§2.4](#cockpit-7) |
| 推理脉络（嵌入式图谱） | ResearchGraphTab.tsx / DagMap.tsx | 并入「研究状态」顶部 `进度与覆盖 ↔ 推理脉络` 切换的只读 SVG DAG、版本轨与追问预填 | [§2.5](#cockpit-8) |
| 终稿精读台 | ResearchFinalTab.tsx / FinalToolbar.tsx / FinalStatusBanners.tsx / BriefView.tsx / CitationHoverLayer.tsx / StudioInspectorPane.tsx | 独立核查背书带 + 稀疏版本切换（`v1 → v2`）+ 带字「专注阅读」主动进入与 `← 返回`/Esc 单一退路（回到进入前位置）+ `final/*.html` 视图（lead 手写可视化成品一等呈现：内嵌 sandbox 渲染 + 安全下载；不可信 HTML 绝不在宿主 Origin 开窗执行）+ 150ms 悬停证据溯源 + 风险前置核查与退全屏补查闭环 | [§2.6](#cockpit-9) |
| 证据卡阅读页签 | ResearchEvidenceTab.tsx | 认领 `evidence/*.md`，展示 8 字段与 Question List | [§2.6](#cockpit-9) |
| Composer 指令流与快捷键 | research-commands.ts / research-triggers.tsx / research-shortcuts.ts | `/` 模糊命令弹窗、`@` 证据/计划引用胶囊与跨平台快捷键 | [§2.7](#cockpit-10) |
| 浏览器 RunSource 适配器 | run-source-browser.ts | `workspaceFiles` → `RunSource`（含工作区 `root`、区分 missing 与 unreadable） | [§2.7](#cockpit-10) |
| 终稿可用性单一事实 | final-availability.ts / final-availability-store.ts | 宿主 `workspaceFiles` 三值探测（available/missing/unknown）+ 客户端唯一事实源（TTL / 在飞去重 / 排队去重 / 并发上限 / 单条超时），胶囊·书架·行菜单·状态页·右栏引导页同源消费 | [§2.1](#cockpit-1) |
| 研究语义工具卡 | ResearchToolCard.tsx | 原生 `<WebBlock>` 检索/抓取结果卡 + 组队/波次扇出卡 | [§2.7](#cockpit-13) |
| 挂起显性化与装配入口 | apply.ts / index.ts | `index.ts` 极薄入口（<30L）；`apply.ts` 唯一跨城装配 `scoped.effect` 槽位与插件生命周期 | [§2.7](#cockpit-14) |
| keyed 常量 | keys.ts | 全部槽名/页签键/命令/快捷键/wire 工具名族的唯一正本（`client-keys` 把守） | [§2.7](#cockpit-15) |
| 意图首屏 | StartCard.tsx | 空白会话紧凑起题灵感卡（左栏承载全部存量研究与档案，主列零重复） | [§2.8](#cockpit-17) |
| 单入口预设面与消费设置收口 | preset-surface.ts / NonLeadHeaderBadge.tsx / preset-fallback.ts | 原生 `SlotCore priority: -1` 遮蔽通用设置工程项、`settings.agentPreset` 双语兜底字典、脏 `selectedDefault` 幂等自愈回 `lead`、非 Lead 顶层会话只读提示标 | [§2.8](#cockpit-17) |
| 启动工作区恢复 | startup.ts | 挂载后选/切研究工作区与空白 Lead 会话 | [§2.8](#cockpit-18) |

### 「研究状态」页签 3 层阶段自适应架构（自上而下）

| 层 | 职责 |
|---|---|
| 顶部切换与异常/安心置顶 | 顶部 `SegmentedControl` 提供 `进度与覆盖 ↔ 推理脉络` 嵌入式视图切换；HITL 挂起横幅 / Critic 严谨自愈琥珀卡（自主推进期未交付且 `reviewVerdict === 'fail'` 且运行态有活力时不误报红字警戒） / 断流与停摆双键冷静自救卡 / 工具熔断与交付前置恢复条 / 主会话与队员静止暂停恢复条（V7 M9） / 静默推进免打扰安心条 |
| 顶层 · 阶段焦点卡与 2A/2B 立项卡 | 2A 期 `InheritedBaselineCard` 淡雅列出「本次将继承的研究基线」并呈统一方法索引条数提示；默认/方法库异常时显性告警并可拉起 `DefaultsModal`（纯自动态保持静默，不伪造未提交问答草稿）；2B 期真实读盘 `question.md`/`plan.md`/`topics.md`/`protocol.json` 展示 `ProtocolCard` 方法/分析视角与 3 句高管承诺及中文并行支线（原始参数收进 `<details>`）；推进期展示紧凑 `TrackRail` 与分工；审阅期实时跃迁至 HITL2 时单次自动直达预审终稿（窄屏 `<768px` 与历史会话回看让路）；已交付展示交付印章与精读主按钮 |
| 中层 · 可视化 `QualityRadar` | 顶部可视化一手/二手/三手/弱源含金量比例条（取代裸工程缩写）+ 真中文议题名 × Lens 质量矩阵；点击命中单元格就地展开证据微列表，缺口格悬停说明盲区 |
| 底层 · 折叠矢量活动流与队员直达 | `StatusActivitySection` 折叠呈现检索/抓取/组队/交付动态与 `agentTeam` 队员子会话跳转；空白无页签时由 `ResearchGuideTab.tsx` 经官方 `sidebar.right.tab.guide` chain 槽按会话态势分态呈现（已交付直达终稿 / 进行中直达进度 / 空白三步节奏）与底层文件回退 |

<a id="cockpit-1"></a>
### 2.1 Host 态势投影、左栏会话标与研究状态页签

- **Host `researchRun` 投影与启动冷对账**：`src/index.ts` 通过 `ctx.inject(['sessionProjections'], ...)` + `scoped.effect` 注册纯增量状态机（`src/lib/events/research-projection.ts`），从已提交会话日志确定性折算 `slug / phase / hitlKind / deliveredPath / reopenedAt / updatedAt`（`reopenedAt` = 交付后同一 bundle 在更晚回合被写；新 present 复位），零额外写盘、零按行 N+1 订阅。由于 DSH `getProjectionsFromCache` 按 key 逐列校验 `stateVersion` 且不自动迁移过期列，且 `sessionProjectionCache.write` 为整文件原子替换，启动期 `reconcileColdSessions` 须等待 `researchRun` 注册与 `appReady` 就绪后，以窄键 `['researchRun','title','agentPreset','sessionListMetadata']` 扫描（`formatStatus === 'migration-required'` 严格零 open 仅低格式读 `['title']`；外部预设跳过且禁写盘；`origin: 'rewind'` 放行；含未落盘 `interruptedTurnClosers`、异常快照、`aborted()` 或已转活会话时禁 `cache.write`），为缺/过期/滞后 `researchRun` 的非空 `current` 会话只读冷折并回写缓存、经 `summaryKeys()` 过滤后推送 `api-session/added`（[冷会话投影补齐 Note](../../notes/archived/bug-fix/2026-12-28-cold-projection-backfill-and-sidebar-stability.md)）。
- **左栏研究参谋台与活队列**：`ResearchSidebarShell.tsx` 替代通用 `ui-sidebar`（`cordis.patch.yml` 关闭，原样声明 8 个标准子槽，主钮为「新研究」，并补齐 `shell.leading` 折叠顶栏；在左栏收起态 `!wide` 与 `shell.leading` 重开钮右下角展示 `hitlSummary` 全局 `hitl_pending` 琥珀状态点与双语悬停提示，避开右上角上游更新槽）；`ResearchSidebarBrowser.tsx` 在保持 `ui-workspace` 启用的前提下以 `priority: -1` 接管 `sidebar.workspaces`（严守 `SlotCore` 单声明铁律，不重声明 5 个子槽，行操作全量直调原生 `uiWorkspace` / `remote.session` / `workspaces` 服务），消费 `useSessions` + `researchRun` 投影经 `sidebar-partition.ts` 折算为「进行中（待确认置顶；交付后被重开的重跑行也在此，标「重跑中」） / 研究报告（单行书架，点击直调 `openSessionFinal` 右栏简报） / 瞬态识别中（`pending`：仅在启动期 `current` 格式 Lead 会话缺 `researchRun` 的短暂窗口存在，`migration-required` 不入此区） / 折叠其他对话（零弹窗一键发起深度研究 + 7 天旧对话整理；已选中会话因重分类跌入 `other` 时不突然展开抽屉）」，单工作区时隐藏原始目录名。将下拉筛选 `selectedWorkspacePath`（保持单工作区归 `null` 防死路径锁死 Hub）与已登记工作区集合 `registeredWorkspaceCwds` 解耦：未归组外部目录的非研究普通会话不混入侧栏，「整理旧对话」仅在选定工作区或单工作区下作用于当前登记目录，杜绝共享 `$DSH_HOME` 跨 profile 误归档（排除 `origin: 'subagent' | 'side'`；未归组但携带真实 `active`/`delivered` 的研究仍保可见）。`ResearchSessionRow.tsx` 同步保留原三槽兼容件。
- **状态页签与活标题**：`ResearchStatusTab.tsx` 并行扫描 bundle 工件（`useStatusFeed.ts`），与 `ResearchHeaderPill`（`session.header.actions` + `HoverCard`）、`ResearchMilestoneCard`（`chat.turnTail`，并在同回合存在原生 `ui-deliverables` 交付卡时自动降噪去重）及图谱页签经 `session-stream-store.ts` 按 `sessionId` refcount 复用单路 `follow` 流。HITL 挂起时页签名翻为简短的「状态 · 待拍板」（带右侧安全留白避开活跃页签关闭钮）。
- **客户端异步资源生命周期（BUG-795/797/798）**：`session-stream-store` / `defaults/store` / 方法库写 watcher 的终态纪律——abort/dispose 先于缓冲；`finally` 复位占用；`pending` 用独立写计数；重连 history 按 per-session 回执高水位只补一次增量（决定理由 = [client async lifecycle Note](../../notes/archived/bug-fix/2026-12-13-client-async-resource-lifecycle.md)）。
- **终稿可用性单一事实（BUG-772）**：`deliverables/presented` 只是**历史声明**（`present` 当时宿主验过文件在场），不承诺文件此刻仍在盘；把它当成现在的承诺就是观察面撒谎。终稿可用性因此收敛成客户端唯一事实：探测住 `src/lib/run/final-availability.ts`（经 DSH 原生 `remote.workspaceFiles` 的 `RunSource` 读面、复用 D28 位置规则，三值 `available` / `missing` / `unknown`，**`unknown` 绝不冒充 `missing`**），持有住 `src/client/contract/final-availability-store.ts`（按 `sessionId + deliveredPath` 单条事实、TTL 60s、在飞去重、并发上限 3、`dispose` 可撤回），装配只经 `apply.ts` 一处。消费面 = 顶栏胶囊 / 左栏书架 / 会话行菜单 / 状态页 / 右栏引导页：`missing` → 胶囊转警告点「终稿缺失」且点击进状态页、书架行退出「研究报告」落「其他对话」并带警示标（点击进会话而非打不开的终稿页签，且不被「7 天旧对话整理」扫走）、行菜单与「打开终稿」入口不再提供、状态页挂横幅、右栏引导页隐藏打开报告按钮并回退研究状态；`pending` / `unknown` 一律保持既有结论——已落定的 `missing`/`available` **不被一次探针失败翻回**（通道抖动 ≠ 文件回来了），也不把读失败说成文件没了。终稿页签不消费该事实，它与探针共享同一读面（`runSource`），失败态保留「回到会话」出口。Host 投影本身仍只折会话日志，不掺盘面。
- **纯状态机与读面**：异步状态收口到 `status-state.ts`（`reduceStatusFeed` / `collectStatusNotices`）；工件读取统一经 `run-bundle.ts`（`internal/artifact-read.ts`）输出五态（`ok` / `absent` / `unreadable` / `empty` / `invalid`），杜绝把读失败或空文件折成「正常缺失 / 0 份」。

<a id="cockpit-4"></a>
### 2.2 品牌（中华白海豚属 Sousa）

`BrandMark.tsx` 占领 `sidebar.brand.mark`（`SousaMark`）、`sidebar.brand.name`（`SousaName`，zh `Sousa 深度研究` / en `Sousa Deep Research`）与 `conversation.hero.brand.mark`（`SousaHeroBrand`，随 locale 渲染品牌标 + zh `Sousa 深度研究 · 研究助手` / en `Sousa Deep Research · Research Assistant`，并由 `styles.ts` 经 `[data-slot="conversation.hero.brand.mark"]` 契约锚点隐藏同级原生 `.titleGroup`）。

<a id="cockpit-6"></a>
### 2.3 项目默认与条件显性按钮（全产品唯一 `DefaultsModal`）

- **右栏配置页退役（[v55-zero-confusion-native-research-ux Note](../../notes/implemented/feature/2026-12-06-v55-zero-confusion-native-research-ux.md) · 部分取代 [research-config-tab Note](../../notes/implemented/feature/2026-10-12-research-config-tab.md)）**：V5.5 彻底移除右栏独立 `ResearchConfigTab.tsx` 与 `RESEARCH_CONFIG_TAB_KIND`，避免偏好在首屏/输入框/右栏/工作台四处套娃。
- **唯一轻量弹窗与条件显性胶囊（[project-research-defaults Note](../../notes/implemented/feature/2026-11-12-project-research-defaults.md) · [V7 收口 Note](../../notes/implemented/feature/2026-12-15-v7-final-ux-architecture-closure.md)）**：左栏顶部「开题默认」入口、composer 左侧 `DefaultsButton.tsx` 与 `/research-defaults` 统一收口到 `shell.overlay` 的 `DefaultsModal.tsx`（共用 `DefaultsPanel.tsx` 与 `src/client/defaults/store.ts`）；只存 `depth` / `output` / `source`（首项「自动」= 字段省略 = Lead 判断），经 `/research-defaults` host command 原子写 `<workspace>/research-defaults.json`，面板不直写盘。`DefaultsModal` 按触发作用域二分：`kickoff-capsule`（空白会话输入框胶囊）在协议锁定后自动退场并关闭弹窗；`workspace-global`（左栏「开题默认」入口与已锁会话 `/research-defaults`）在任意阶段可打开编辑下场默认，并在当前会话已锁协议时于弹窗顶部显性提示「不影响正在进行的研究，将自动应用于本工作区后续新研究」。

<a id="cockpit-7"></a>
### 2.4 全局方法库与左栏「研究档案」抽屉（`ResearchHubPanel` + `SidebarArchiveSection`）

- **全幅方法库主面板**：经 `sidebar.panellist` + `main` 注册全局「方法库」（零 `:has(...)` CSS 隐藏补丁，无二级 Tab 栏），以紧凑单行工作区工具条 + 全幅双栏 `MethodLibraryView` + 只读「8 种内置分析视角参考」弹窗 `LensesView` 呈现；右栏研究页签经 `sidebar.right.tab.menu.item` 注入「打开方法库」。
- **左栏底部「研究档案」抽屉与精确反查**：原 `RunsView` 三位置磁盘档案（根 / `archive/` / `_abandoned/`）下沉至左栏底部 `SidebarArchiveSection.tsx`（由 `useSidebarArchives.ts` 按低频研究态势指纹防抖扫盘、`partitionSidebarArchives` 纯折算）：默认「补位」模式仅露出上方「进行中 / 研究报告」未覆盖的归档、停放、无会话孤儿与盘上读取失败/审查异常目录（零重复噪音），支持一键切「全部」与搜索自动全量展开；悬停采用 DSH 原生 `HoverCard`（行菜单打开或窄屏抽屉态自动禁用）呈现完整路径、证据数、版本与错误详情；点击或行菜单支持进入研究会话、右栏并排打开终稿、孤儿一键预填续跑草稿（D18）与复制路径。
- 方法编辑走第 5 个 preset（`shell.overlay` portal，[roles.md §5](./roles.md) · [method-library-workbench Note](../../notes/implemented/feature/2026-10-29-method-library-workbench.md)）；写库唯一路径 = Method Editor 窄 host 工具 + `useOperationQueue.ts` 串行队列与回读三态回执。

<a id="cockpit-8"></a>
### 2.5 嵌入式推理脉络（`ResearchGraphTab`）

- `ResearchGraphTab.tsx` + `DagMap.tsx`（CSS Modules + `--dsw-*` 语义令牌）已并入「研究状态」顶部 `进度与覆盖 ↔ 推理脉络` 嵌入式切换（不再作为独立右栏页签占位），通过 `embedded` + `onRegisterRefresh` 共享父页签 `bindCommands({ refresh })` 与稳定 `follow` 流；`Primary+Shift+G`、`revealGraphTab(nodeId?)` 与 `@plan-node` 引用经 `requestedStatusView` 透明直达态势台「推理脉络」视图并高亮目标节点。节点卡展示子问题摘要与负责角色标识，支持一键「针对此路追问 / 纠偏」预填草稿（守 D18 只读观察边界，不自动发送）、复制引用及 `plan/vN` 版本轨 diff（`plan-diff.ts`）。
- 映射四态（`mapped` / `unmapped` / `stale` / `plan-only`）由 `graph-model.ts` 折算：未映射节点明确显示「状态未知」，绝不假称「未执行」；无依赖边时只显示任务快照并说明原因。

<a id="cockpit-9"></a>
### 2.6 终稿精读台与证据卡阅读页签

- `ResearchFinalTab.tsx` 认领 `drt_<slug>/` 终稿地址族（`final.md`、`final/vN.md`、`final/readable*.md`、`final/brief*.json`，由 `run-delivery.ts` 严格过滤），顶部由 `FinalStatusBanners.tsx` 呈现独立核查背书带（`endorsementSummaryOf` 仅在 `claims` 与 `verdicts` 均 `ok` 时渲染，含一键跳转风险主张）与单条工具栏 `FinalToolbar.tsx`（左：`SegmentedControl` 切换 **简报 / 读者版 / 审计版 / 核查清单** 与基于实际存在版本的稀疏切换器 `v1 → v2`；右：目录开关、分屏审阅、独立 HTML 导出、全屏态 `← 返回对话分屏` 与全屏切换）。存在合法 `final/brief*.json` 时默认打开 `BriefView.tsx` 并支持离线独立 HTML 导出（`deck-html.ts`）。
- **终稿地址族单一正本（BUG-796/799）**：页签去重与文件树认领共用 `final-target` 的段锚定终稿族（`finalFamilyPathOf`/`finalPathOf`/`bundleDirOf`），父目录含 `drt_` 子串不碰撞；`brief*.json` 属终稿族；交付回执的 `present.path` 必须属于同 `slug` 且落终稿族，跨 bundle/穿越拒绝（决定理由 = [final address family Note](../../notes/archived/bug-fix/2026-12-13-final-address-family-and-receipt-ownership.md)）。
- **交付回执旧形自愈**：`delivered.json` 的 `present.path` 不在终稿族（旧版 Lead 手写 `final/report-vN.html`）时，研究状态的红错与「研究档案」的悬停卡/菜单各给一个「修回执」入口。入口经 Host `/research-repair-receipt` 命令走同一修复核（[delivery-receipt-repair](../../packages/deep-research-pack/src/host/delivery-receipt-repair.ts)）；只把 path 归一成实际存在的 `final/vN.md` 并复验原 `decodeDeliveredReceipt`，不改 `gate`/`acceptedAt`/version，其余坏形仍红。Lead 另有同核窄工具 `repair_delivered_receipt`；通用 `write/edit` 仍被 `ops-artifact-readonly` 拦住（决定理由 = [交付回执旧形自愈 Note](../../notes/implemented/feature/2027-01-01-delivery-receipt-self-heal.md)）。
- **不可信 HTML 出口（BUG-789）**：终稿 `final/*.html` 的内嵌预览只走 `<iframe sandbox="">`；用户要带走时走 `<a download>` 安全下载，绝不以同源 `blob:` 文档开窗。工作区 HTML/SVG 等模型产物不得在宿主 Origin 执行脚本（决定理由 = [final-html-download Note](../../notes/archived/bug-fix/2026-12-13-final-html-download-not-window.md)）。
- **稳态阅读与用户主权（V6.0 / 文件面健壮化 V6.1）**：`final/` 文件全集 = 终稿页签的唯一事实——视图按文件类型自动映射，交付后补进的 html/brief/新版本自动出现（类型级变化在读也不吞）；已有文件修订走带文件名的提示（`finalStaleFiles`）。任何入口打开已交付报告 = 右栏并排显示，布局纹丝不动（V5.5 的「点击即整屏」与 `maybeAutoFullscreen` 已退役）；宽幕三栏精读由用户点终稿工具栏「专注阅读」主动进入，退路唯一（「返回」或 Esc，回到进入前的滚动位置；宿主自带图标与之一致）；终稿「过程」直达 `研究状态 › 推理脉络`；HITL 挂起到达不打断（侧栏置顶 HITL 卡 + 侧栏收起态/`shell.leading` 右下角琥珀状态点 + 右栏胶囊 + 全屏阅读时终稿顶部一条提示，`avoidFullscreenOcclusion` 仅响应用户主动打开）；原 V6.0 S2 首屏收件台已由专用研究侧栏完全吸收并正式退役，空白首屏回归纯起题画布（[方案 3A Note](../../notes/implemented/feature/2026-12-31-blank-start-screen-subtraction-and-collapsed-hitl.md)）。落地 = [V6.0 Note](../../notes/implemented/feature/2026-12-09-v60-calm-return-experience.md) + [V6.1 Note](../../notes/implemented/feature/2026-12-10-v61-final-file-surfacing.md)（文件面健壮化），取代 V5.5 铁律 1/3 的自动整屏默认（铁律 2 让路保留为提示形态）。
- **150ms 悬停溯源与风险前置补查闭环**：经内存 `citation-linkify.ts` 与 `CitationHoverLayer.tsx` 悬停/聚焦 `[来源: evidence/xx.md]` 预览质量、层级与摘录；`ClaimsAuditView.tsx` 在存在风险主张时默认优先激活「仅看风险」筛选（不覆写用户手动切换）、表层隐藏裸 `claimId` 与原始路径（保留在悬停与审计底稿），并为每条风险主张直配「针对此缺口发起 v2 补查 →」（经 `useDraftPrefill` 与 `BUG-654` 退出全屏守卫回填左侧真实原生输入框，绝不自造假输入框或越权自动发送）。
- 页脚 `FinalFollowupFooter` 从「下一版优先项」生成点击预填按钮（经 `inputActions.insertText` 不自动发送），守住只读观察边界。

<a id="cockpit-10"></a><a id="cockpit-13"></a><a id="cockpit-14"></a><a id="cockpit-15"></a><a id="cockpit-16"></a>
### 2.7 Composer 指令流、工具卡、适配与装配底座

- **Composer `/` 与 `@` 指令流及快捷键**：`research-commands.ts` 经 `ctx.commandUi` 装饰 `/research-defaults` 并注册 `/lens`、`/method`、`/hub` 模糊选择弹窗；`research-triggers.tsx` 经 `ui-input-trigger` 与 `conversation.user.text.node` 提供 `@` 证据卡/计划节点补全与可点击 `ReferenceChip`；`research-shortcuts.ts` 经 `ctx.shortcuts` 注册无冲突全局快捷键（`Primary+Shift+S` 状态、`Primary+Shift+G` 图谱、`Primary+Shift+D` 方法库）。
- **富语义工具卡与适配**：`ResearchToolCard.tsx` 解析 `block.meta` 与结果正文，对 `web_search` / `web_fetch` 渲染 DSH 原生 `<WebBlock>`，对 `spawn_teammate` / `subagent` 呈现角色与波次标识及队友跳转按钮；`run-source-browser.ts` 将 `remote.workspaceFiles` 与工作区 `root` 适配为 `RunSource`；`apply.ts` 全量 `scoped.effect` 注册槽位，HITL 挂起时按 V6.0 S4 保持不抢跳并经顶栏胶囊亮起信号（`index.ts` 只保留 <30L 插件元数据与 `apply` 转发）；`keys.ts` 为全部 keyed 常量唯一正本（`client-keys` 把守）。

<a id="cockpit-17"></a><a id="cockpit-18"></a>
### 2.8 意图首屏与启动工作区恢复（[run-forms.md §6](./run-forms.md)）

- `conversation.hero.options` 保持空槽（零前置「研究偏好」菜单）；因 `ui-agent-preset` 已通过 Loader `disabled: true` 关闭，`conversation.hero.agentPreset` 空槽静默退场。
- `preset-surface.ts`、`NonLeadHeaderBadge.tsx` 与 `locales/preset-fallback.ts` 承担单入口与消费设置的边界收口：① 以原生 `SlotCore` 列表槽 `priority: -1` 空占位遮蔽通用设置中的 `open-document`（`settings.action`）与 `developer-tools`（0.3.0 起为 `settings.general.group.display.item`），使设置弹窗无需 CSS hack 即纯净收敛为「通用设置 + 模型」；② 注册 `'settings.agentPreset'` 兜底字典，供 settings 通用设置展示 preset 名称时不现裸 key（0.3.0 起 settings 插件清单并入 Plugins 页，不再依赖 `ui-settings-plugin-inventory`）；③ 监听 `remote.settings`（`agent-preset-registry`）与 `connection/reset`，仅当 `writable === true` 且 `selectedDefault` 明确存在且非 `'lead'` 时幂等写回 `'lead'`（新安装零写入，遇 `settings/conflict` 至多重试 1 次）；④ `NonLeadHeaderBadge` 挂入 `conversation.session.header.actions`（`order: -10`），仅对顶层非 `lead` 会话显示只读双语提示标，`lead` / `undefined` / `subagent` 观测会话均返回 `null`。
- `StartCard.tsx` 挂在 `conversation.input.dock`，响应 DSH 原生 `session` / `useConversation` / `useSessions` 空白会话生命周期：仅在空白新会话展示极简副标题与 4 张带预期产出微标的紧凑起题灵感卡（点击 `inputActions.insertText`），首条发送/进入对话即同步收起；会话已绑定有效研究工作区时不再重复渲染大号工作区路径框，未绑定时突出引导目录选择；存量研究与磁盘档案统一归左栏承载，主列零重复。
- `startup.ts` 在挂载后按「已保存 `workspaceId` → 唯一 `Deep Research — ` 标题」恢复研究工作区并切到对应 Lead 会话。

## 3. 数据通道与接线

- **两条官方通道，零自建协议**：`remote.session.follow`（WebSocket journal 流）喂活动流 / HITL 谓词 / 会话绑定；`remote.workspaceFiles` 喂 bundle 渐进面（失败显性降级，不折成空态）。remote 命名空间须两级声明（`remote` + `remote.session`）。
- **项目默认写通道**：面板 → `remote.commands.execute('/research-defaults …')` → host command 原子写 `<workspace>/research-defaults.json`。
- **交付判据与自动打开**：终稿“交付见证”只认 live 帧 `deliverables/presented`（`present` 见证），`final.md` 在场仅代表可审；`delivery-watch.ts` 只对在屏会话的 live 交付触发一次 `openResource`（`callId` 去重、焦点在输入框时不打断）。
- **交付 ≠ 验收**：`present` 仍是交付见证；`delivered.json`（由 `run-accept` 写出）才是验收回执。顶栏胶囊与状态页在仅有 present 时显示“已交付 · 待验收”/warning，读到合法回执后才显示“报告已就绪/已交付”；方法库“读取已完成研究”只列有 `delivered.json` 或旧式 `acceptance.md` 的 run。
- **双半构建与接线**：client 半由 `exports["./client"]` ↔ `cordis.patch.yml` 的 `research-client` 行装配，构建为 cjs/browser + `window.__ModuleLoader__.load` 外壳（细节 = [guides/plugin-authoring.md](../guides/plugin-authoring.md)）。

## 4. 分层纪律

- **三层单向域拓扑**：`src/client/` 分为 `locales/` + `contract/`（Layer 0 公共契约/UI原语/导航/样式）← 9 个独立 `<domain>/`（`defaults/`、`method-library/`、`research-evidence/`、`research-final/`、`research-graph/`、`research-hub/`、`research-status/`、`sidebar/`、`start-and-chrome/`）← 唯一装配文件 `apply.ts` / `index.ts`（Layer 2）；禁止兄弟域直接互调，禁止底层反向引用上层（由 `client-domain-graph` 零债务把守）。
- **折算进 `src/lib` 纯函数 + keyless 单测；组件薄渲染**（全量 `src/lib/` 列表见 [cockpit-registry.generated.md](../reference/cockpit-registry.generated.md)）。
- **keyed 字面量单一正本** `contract/keys.ts`（`client-keys` 门禁把守）；全部注册包裹 `scoped.effect`（`client-effect-wrap` 把守）；样式颜色严守 `--dsw-alias-*` 令牌（`client-tokens` 把守）。
- **界面文案 day-one 双语与锁定词表**：任何用户可见文本必须同时有 zh/en——chrome 住 `src/client/locales/{zh,en}.ts`，折层住 `{zh,en}-fold.ts`，驾驶舱扩展住 `{zh,en}-cockpit.ts` 与 `{zh,en}-v55.ts`；canonical 内容不动，UI 经 `builtin-display.ts` 投影取词；模型面 prompt 不翻译。统一用户面词表为「方法库 / 开题默认 / 同题默认偏好 / 研究方法 / 分析视角 / 研究报告 / 研究档案」，退役旧词由 L0 `client-vocab`（[client-vocab.ts](../../checks/lib/repo/client-vocab.ts)）机械拦截。
  守卫 = `tests/cockpit/client/builtin-display.spec.ts`、`tests/cockpit/client/locales/client-locale.spec.ts`、`tests/cockpit/client/method-library/locales.spec.ts`、`tests/cockpit/shared/i18n.spec.ts`、`tests/checks/repo/cjk-source.test.ts`、`tests/checks/repo/client-vocab.test.ts`；步骤 = [changing-ui-copy](../../.agents/skills/changing-ui-copy/SKILL.md)。
- **默认语言 = 中文（[default-locale-zh Note](../../notes/archived/feature/2026-11-12-default-locale-zh.md)）**：bundle patch 钉 `locale.preference: zh`，用户可在 profile patch 切 English。
- **页签自带滚动口**：vendor `.tabBody` 为定高 `overflow: hidden`，页签根必须 `flex: 1; minHeight: 0` + 内容区 `overflowY: auto`。
- **会话绑定与发现单源**：三位置发现（根 / `archive/` / `_abandoned/`，[data-model.md](./data-model.md)）唯一实现 = `src/lib/run/bundle.ts`（`internal/run-context.ts`，`run-context-single-source` 把守）；写强读弱 + `client-run.ts`（`internal/binding-trust.ts`）抑制立项预检错绑。

## 5. 验证面与防御红线

| 面 | 入口 | 断言什么 |
|---|---|---|
| keyless 真浏览器 | [client-load.entry](../../checks/smoke/client-load.entry.ts) + `cockpit-*.entry.ts` | 装配零失败 + 页签渲染 + 磁盘真值对账 + 工件/内容/残余/英文场景 |
| 真模型档 | [client-hitl.entry](../../checks/smoke/client-hitl.entry.ts) | 活标题翻转 + 横幅 + V6.0 S4 挂起不抢跳与顶栏胶囊唤醒 |
| keyless 单测 | `pnpm test` | 全部 `src/lib/` 纯件与 `src/client/` 逻辑直测 |

命令与改动次序 = [guides/dev-loop.md §2](../guides/dev-loop.md)「改驾驶舱」行；判据 = [evaluation](../testing.md)。

<a id="defensive-redlines"></a>
### 5.1 防御式与契约红线（`vendor/dsh/docs/defensive-patterns/` 本地化）

| 上游规则 | 本仓落点与具体禁止 | 机检防线 |
|---|---|---|
| One value states one fact | `ArtifactState` / `StepSignal` / `BriefInputs` 等判别联合；禁止用 `null`/`undefined` 混指未查询/缺席/读失败/非法 | `semantic-guardrails.test.ts` + `tsc` |
| Honor public contracts on BOTH sides | `readArtifact` 为唯一 `RunView.read` 入口且 JSON 强制传 `{ decoder }`；Skill/模板样例与门禁 parser 双向对账 | `semantic-guardrails.test.ts` + `skill-parser-contract.spec.ts` |
| Identity, initial state & disposal | 异步状态收进纯 Reducer + 原子 `reset-session`；`AbortController` 必 `.abort()` 回收；`catch` 禁静默吞错（例外标 `@silent-catch:`） | `semantic-guardrails.test.ts` + Reducer/Feed 行为测试 |
| Narrow injection face / Timing correctness / Choke points | 页签组件通过 `*Injected` 窄接口注入；面板/会话/目录动作走 `rightbar-nav` / `hubNav` / `directory-browse` 唯一门面；异步 I/O `useEffect` 禁把 `t` 放进 deps；JSX `follow`/`runSource` 禁传内联箭头/函数表达式防重渲染流撕裂；`onClick` 禁直传非 `Event` 参数；宿主覆盖 CSS 选择器经 `COCKPIT_HOST_OVERRIDE_SELECTORS` 同源导出 | `client-keys` / `semantic-guardrails.test.ts` / `client-load.entry` |
| Native UI primitives upgrade boundary | 驾驶舱刻意复用 `@deepseek-ai/dsh-client-ui-primitives` 与 `@deepseek-ai/dsh-client-ui-slots` 以保持原生外观与 `--dsw-*` token 一致；因上游 `dsh-doc/practices.md` 提示原语导出可随小版本调整，全部运行时具名导入必须受真实 vendor TypeChecker 值导出契约守卫（换 pin 即秒级捕获移除/改签） | `tests/vendor/client-primitives.vendor.spec.ts` + `pack-deps` + `client-load.entry` |

### 5.2 高危接缝登记表（Seam Hazard Register）

凡穿透 DSH 原生私有结构或包裹宿主运行时 API 的接缝，均须在此登记；禁止未经专门评审新增第 4 类同级逆向接缝，上游一旦开放公开扩展点即回迁删除：

| 接缝文件 | 耦合宿主边界 | 高危风险与强制配对守卫 |
|---|---|---|
| `src/client/contract/styles.ts` | DSH `ui-conversation` DOM 包裹层级与 `:has()` 覆盖补丁（含 V5.5 决策 C1 `CONTEXT_METER_HIDE_RULES` 隐藏输入框下方 `ContextMeter` 百分比圆环） | 上游 DOM 改层导致选择器静默 0 命中或窄屏失效（`BUG-642/657`）→ 由 `COCKPIT_HOST_OVERRIDE_SELECTORS`（含 `'context-meter'`）+ `client-load.entry` 活 DOM 命中率（种子会话强制 `matched >= 1 && visible === 0`）与 `390px/350px` 物理几何实检把关 |
| `src/client/contract/session-start-ownership.ts` | 运行时包裹 `uiWorkspace.startSession` 所有权分发 | 同参重入 / HMR 双重包裹栈溢出（`BUG-664`）→ 由 `host-capability-matrix.spec.ts` 强制配对重入与 `startSessionUnwrapped` 原始句柄隔离测试 |
| `src/client/sidebar/research-sidebar-wiring.ts` | `shortcuts.observeFixedInput` 跨运行态全局键盘拦截 | Web/Desktop × macOS/Windows Dead 键、空白态与 Panel 脏阻止漏消费（`BUG-643/646/647`）→ 由 `host-capability-matrix.spec.ts` 多平台状态矩阵把关 |

## 6. 已知限制与延后工作

- **项目默认只存 `depth`/`output`/`source`**：方法默认仍在方法库；lens/语言/跨 workspace 默认留 v2；启动空会话不自动复用（触发 = [_backlog/triggers.md](../../_backlog/triggers.md)）。
- **独立 oracle 保留**：`run-dashboard` 与 `client-load-reference.support` 保持独立，不复用 `run-context`（[run-context Note](../../notes/implemented/architecture/2026-10-23-run-context.md)）。
- **问卡窄列、Hero 标题与 `ContextMeter` 补丁**：`src/client/contract/styles.ts` 按 `data-question-key` 注入窄列换行规则（vendor 卡头自带换行后移除）；按 `[data-slot="conversation.hero.brand.mark"]` 契约锚点隐藏原生 `.titleGroup`（0.4.0-rc.2 只新增 `conversation.hero.headline`，`previewBadge` 仍在 titleGroup 内；待上游提供 `conversation.hero.brand.name` 或把 previewBadge 移出后才迁移并移除补偿）；按 `CONTEXT_METER_HIDE_RULES`（V5.5 决策 C1，CSS Unicode 转义适配中英 `aria-label`）隐藏输入框下方 `ContextMeter` 百分比圆环（上游 `ui-conversation` 开放 `ContextMeter` 显示开关后迁移并移除）。
- **失败态与空态严格分流**：新增观察面读取路径必须沿用 `ArtifactState` 五态，严禁 `catch` 后落回空态；终稿版本账（`final/vN`）≠ 交付凭证（`present`）；`task_id` 空白的 plan 节点固定显式报「状态未知」。
- **右栏会话绑定与范围**：会话须建在研究工作区才有渐进面；vendor 切会话后右栏偶发滞留上一会话需收起重开；`present` 见证仅覆盖最近 journal 窗口；G6 跨会话串联归 vendor UI（历史链 = [cockpit-flow-face](../../notes/archived/feature/2026-09-28-cockpit-flow-face.md)）。
- **归档指针说明**：队员动态折叠区首验记录见 [member-activity-first-validation](../../notes/archived/architecture/2026-10-11-member-activity-first-validation.md)。
- **Workspace v3 与同目录多 workspace**：研究侧栏仍以“目录”作为研究档案的选择单位；同目录的多个上游 workspace 不拆成两个换选项。Host 启动与新建会话按真实 `workspaceId` 归属，不按路径取第一个；旧产品设置无 id 时首升后补写。
- **remote exec-host 读盘**：本轮只支持本地 WorkspaceFiles。open Session binding 虽可提供 `workingDirectoryHost`，但本包自建 `dsh-resource://` 文件地址、右栏 tab 与读盘适配均未接入 hostId；remote-only 会话显式失败，不静默读本机同名路径。
- **Hero 新公共槽**：目标 `conversation.hero.headline` 可替换默认标题文字，但 `previewBadge` 仍留在 titleGroup 之外。本包继续用 `conversation.hero.brand.mark` 一次画「标 + Sousa 标题 + 研究助手徽标」并配合隐藏 titleGroup 的补偿；只有将来迁到官方 API 且能移除该补偿时才重审。
- **版本兼容**：`engines.dsh` = `>=0.4.0-rc.2 <0.4.1-0`（已测基线 `0.4.0-rc.2`）。

### 6.1 上游 DSH 只读边界观察台账

因 `vendor/dsh/` 绝对只读，以下在全量 UI/UX 走查（`_backlog/_archived/research/cockpit-ui-ux-full-audit/`）中确认属于上游 DSH `0.3.0-rc.4` 的现象在此集中留档；`0.4.0-rc.2` 升级不扩大这些私有 CSS 侵入，真实浏览器回归只复核本包自身装配：

- **`UI-12`（`ui-sidebar-changes`）**：非 git 工作区打开变更面会请求 `/api/changes.summary` 返回 404；非本包路由，待上游在无 git 仓库时优雅跳过或降级空态。
- **`UI-20`（`ui-chat`）**：对话主列内宽 Markdown 表格横向裁切且浮动回到底部按钮偶发遮挡末行内容；待上游改善表格横滚与按钮避让。
- **`UX-18`（`ui-sidebar-files`）**：右栏文件树预览区宽表滚动提示与本包自研 `ResearchEvidenceTab` / `ResearchFinalTab` 不同源；本包自研页签已保障 `md-table-wide` 横滚。
- **`OBS-03`（`ui-chat` / `ui-settings-general`）**：转录流偶现原始 `<goal_round>` XML、折叠摘要命中区重叠、模型徽章 `1214` 与 `tok/s` 及默认「排队发送」文案，以及通用设置中空「版本与更新」分组；均归上游组件，不在本包以私有 CSS 补丁侵入。

## 7. 演进链（指针，不是设计合同）

选型与输掉的方案住 `notes/`：

- 早期演进（冻结快照）：[ui-observability-surfaces](../../notes/archived/feature/2026-09-24-ui-observability-surfaces.md) → [research-status-ui](../../notes/archived/feature/2026-09-25-research-status-ui.md) → [bundle-face-wiring](../../notes/archived/bug-fix/2026-09-26-bundle-face-wiring.md) → [right-pane-ux-debt](../../notes/archived/bug-fix/2026-09-28-right-pane-ux-debt.md) → [cockpit-naming](../../notes/archived/architecture/2026-09-28-cockpit-naming.md)
- 现行核心决策：[observability-gui](../../notes/implemented/feature/2026-09-24-observability-gui.md) · [research-config-tab](../../notes/implemented/feature/2026-10-12-research-config-tab.md) · [research-config-explicitness](../../notes/implemented/feature/2026-10-18-research-config-explicitness.md) · [method-library-workbench](../../notes/implemented/feature/2026-10-29-method-library-workbench.md) · [cockpit-i18n-coverage](../../notes/implemented/architecture/2026-11-11-cockpit-i18n-coverage.md) · [default-locale-zh](../../notes/archived/feature/2026-11-12-default-locale-zh.md) · [project-research-defaults](../../notes/implemented/feature/2026-11-12-project-research-defaults.md) · [state-machine-and-contract-architecture](../../notes/implemented/architecture/2026-11-23-state-machine-and-contract-architecture.md) · [cockpit-ux-ui-native-upgrade](../../notes/implemented/feature/2026-11-26-cockpit-ux-ui-native-upgrade.md) · [cockpit-ux-v2-and-dsh-showcase](../../notes/archived/feature/2026-11-28-cockpit-ux-v2-and-dsh-showcase.md) · [hero-headline-harness-branding](../../notes/archived/feature/2026-12-03-hero-headline-harness-branding.md) · [manager-research-sidebar-ux](../../notes/implemented/feature/2026-12-04-manager-research-sidebar-ux.md) · [single-entry-preset-surface](../../notes/implemented/feature/2026-12-06-single-entry-preset-surface.md) · [v55-zero-confusion-native-research-ux](../../notes/implemented/feature/2026-12-06-v55-zero-confusion-native-research-ux.md) · [快捷键所有权·离场守卫·全屏分屏批（BUG-640…656）](../../notes/archived/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md) · [第二轮 UI/UX 与跨面闭环批（BUG-657…679）](../../notes/archived/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md) · [UI/UX 变动不变量防线（v3）](../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md) · [V7 终局 UX 架构收口](../../notes/implemented/feature/2026-12-15-v7-final-ux-architecture-closure.md) · [`ResearchFinalTab` 状态机与测试减负](../../notes/archived/testing/2026-12-26-test-diet-and-final-tab-state-machine.md) · [冷会话投影补齐与左栏稳态](../../notes/archived/bug-fix/2026-12-28-cold-projection-backfill-and-sidebar-stability.md) · [驾驶舱公开 Seam 收口与脆源码正则测试退役](../../notes/archived/bug-fix/2026-12-28-cockpit-seam-fixes-and-brittle-test-retirement.md) · [驾驶舱全量 UI/UX 审计修复（Wave 1–4）](../../notes/implemented/bug-fix/2026-12-30-cockpit-ui-ux-remediation.md) · [Sousa 品牌更名与侧栏/全局工作台导航腾挪（方案 A）](../../notes/implemented/feature/2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md) · [面向非 DSH 用户的 UX 细节打磨（Wave 1）](../../notes/implemented/feature/2026-12-31-non-dsh-ux-polish-wave1.md) · [空白首屏彻底减法与左栏收起态 HITL 全局感知（方案 3A）](../../notes/implemented/feature/2026-12-31-blank-start-screen-subtraction-and-collapsed-hitl.md) · [开题默认弹窗与方法库局部 UX/UI 精细化调优](../../notes/implemented/feature/2026-12-31-defaults-and-methods-ux-polish.md)
- 已否决路线：[ui-skin（品牌皮肤）](../../notes/rejected/feature/2026-09-24-ui-skin.md)
- 第五轮 TS 对齐后探索批：`BUG-727…757` 的 20 张 P1 修复与证据 = [batch Note](../../notes/archived/bug-fix/2026-12-09-exploratory-round5-bug-batch.md)
