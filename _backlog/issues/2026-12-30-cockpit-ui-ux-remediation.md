---
status: 等人拍板
opened: 2026-12-30
---

# 驾驶舱全量 UI/UX 审计修复计划（Wave 1–4，53 项实证问题）

> 立卡：2026-12-30 ｜ 状态：等人拍板 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：`implemented` — `notes/implemented/bug-fix/2026-12-30-cockpit-ui-ux-remediation.md`（业务验收 owner：用户）
> 调研来源：[cockpit-ui-ux-full-audit](../research/cockpit-ui-ux-full-audit/README.md) · [方法与覆盖矩阵](../research/cockpit-ui-ux-full-audit/2026-12-30-methodology-and-surface-map.md) · [53 项发现清单](../research/cockpit-ui-ux-full-audit/2026-12-30-ui-ux-findings.md)

**问题与期望结果：** 两轮全界面实机扫描（Round 1 活工作区 S01–S10 78 张截图 + Round 2 隔离沙箱动态/HITL/打印/英文 27 张截图，共计 105 张实机证据）证实研究驾驶舱存在 **53 项真实缺陷与边界问题**（31 项 UI Bug [`UI-11 #4` 已核清非 Bug] + 19 项 UX Bug + 3 项探针/上游边界项）。本卡给出经过源码级根因核验的四波执行蓝图，目标是在**不触碰只读 `vendor/dsh/`、不新增 §5.2 脆弱 DOM CSS 接缝**的前提下，按 Wave 1 → 4 系统性清零并沉淀类级回归护卫。
**当前情况：** 调研题已翻 `已定性`；全部 P0/P1 根因均已对 `packages/deep-research-pack/src/` 与 `vendor/dsh/` 只读源码核实（含发现 DSH `0.3.0` 公开槽位 `conversation.input.placeholder` 可零 hack 收口输入框占位符）；目前**未改任何产品代码**。
**未决问题：** `D1`（Settings `远程连接` 保留或关闭）、`D2`（首屏纵向密度取舍）、`D3`（Hub 孤儿/已废弃档案打开策略）、`D4`（执行授权粒度）。
**下一步：** 等待用户对下方 **待用户拍板清单（D1–D4）** 作出明确答复并授权开干；拍板后状态翻为 `待落地` 并按授权波次启动修复。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - **合同页 [client-ui.md](../../docs/contracts/client-ui.md)：**
    - `§2.0` 出厂面白名单受 L0 `surface-disabled-sync` 四方全等把守（`cordis.patch.yml` ↔ `SURFACE_HIDDEN` ↔ `client-ui.md §2.0` ↔ 双语 README）；故 `UI-06`（`remote-connection`）若关闭必须同步四面，不可只改单处。
    - `§2.3` 约定 `DefaultsButton` 在纯自动且健康态静默隐藏（已确认 Round 2 `r2-en-02` 属正常设计而非缺陷）。
    - `§2.4` 约定「杜绝跨会话串台」——`UI-13`（`RunsView.tsx:243`）直接违反现行合同。
    - `§2.6` V6.0/V6.1 约定稳态并排阅读与 `final/` 文件全集为唯一事实；任何 Wave 1–3 改动不得恢复已退役的自动整屏或隐藏文件面。
    - `§4` 严格要求 day-one 双语（改动文案必须走 `changing-ui-copy` 流程同步 `{zh,en}*.ts`）、词表门禁 `client-vocab`、令牌 `client-tokens`、常量单源 `client-keys` 与单向域依赖 `client-domain-graph`。
    - `§5.2` 禁止未经专门评审新增第 4 类宿主私有 DOM CSS 接缝；已验证 `UX-02` placeholder 可走官方公开槽位 `conversation.input.placeholder`（`vendor/dsh/packages/extensions/cordis-client-runner/src/client/slot-catalog.ts:2354`），`UI-12`（`1214` 模型徽标）属上游 `conversation.input.model.label` 不加 CSS hack。
  - **已否决路线（`notes/rejected/`）：**
    - [2026-09-24-ui-skin.md](../../notes/rejected/feature/2026-09-24-ui-skin.md)：不另造自定义品牌皮肤，延续 DSH 原生组件与 `--dsw-alias-*` 令牌。
    - [2026-10-06-hitl-feedback-protocol.md](../../notes/rejected/feature/2026-10-06-hitl-feedback-protocol.md)：不自造旁路 HITL 反馈协议，所有动作继续走 DSH `inputActions` / 原生问卡（守 D18 只预填不代发）。
    - [2026-09-24-floor-gates.md](../../notes/rejected/process/2026-09-24-floor-gates.md)：Wave 4 回归护卫只做类级行为/不变量断言，不立脆阈值数字门禁。
  - **相关活跃 `notes/implemented/`：** 已核对 [v55-zero-confusion-native-research-ux](../../notes/implemented/feature/2026-12-06-v55-zero-confusion-native-research-ux.md)、[v60-calm-return-experience](../../notes/implemented/feature/2026-12-09-v60-calm-return-experience.md)、[v61-final-file-surfacing](../../notes/implemented/feature/2026-12-10-v61-final-file-surfacing.md)、[v7-final-ux-architecture-closure](../../notes/implemented/feature/2026-12-15-v7-final-ux-architecture-closure.md)、[ui-ux-invariant-defense-v3](../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md)——本计划完全兼容其设计主轴，无回退冲突。
  - **硬红线：** `vendor/dsh/` 绝对只读；`UI-12`、`UI-20`、`OBS-03` 中属上游内部实现的问题仅登记边界与可做包装，不修改 vendor 亦不 bump pin。

## 待用户拍板清单（D1–D4）

| 编号 | 决策事项 | 方案 A（推荐） | 方案 B | 影响波次 |
|---|---|---|---|---|
| **D1** | `UI-06` Settings 左侧「远程连接」（DSH `0.3.0` Web 浏览器配对页，桌面端自动隐藏） | **保留并同步文档**：在 `client-ui.md §2.0` 明确 Web 配对例外说明，保留局域网/跨设备登录能力 | **关闭隐藏**：在 `cordis.patch.yml` 加 `remote-connection: disabled: true`，并同步 `SURFACE_HIDDEN` + `client-ui.md` + 双语 README 四方门禁 | Wave 4 |
| **D2** | `UX-01` 首屏纵向密度与重复入口 | **去重收紧**：收紧 `StartCard` 副标题与 2 行预览；收件台在场时隐藏重复的「继续最近研究」条目并统一主动词，保证 `1440×900` / `1180×760` 一屏见底 | **仅压间距**：保留全部 4 块卡片，仅缩减 padding/gap | Wave 3 |
| **D3** | `UI-13` Hub 打开无归属会话（孤儿 / `_abandoned`）终稿策略 | **显式隔离只读预览**：允许在当前窗口预览，但页签标题与顶部警示带必须明示 `档案：<slug>（只读/已废弃，非当前会话）`，与当前会话终稿物理区分 | **新建空白会话挂载**：点击前自动开空白会话再挂载，彻底零共享右栏（代价是产生空会话） | Wave 1 |
| **D4** | 实施授权粒度 | **一次性按波推进**：授权按 Wave 1 → 2 → 3 → 4 逐波落地（每波独立单测 + 真浏览器复验 + 双轴审查） | **分阶段放行**：先仅授权 Wave 1 + Wave 2（P0/P1 止血），复看效果后再放行 Wave 3 + Wave 4 | 全局 |

## 方案与取舍 — 四波实施蓝图（Wave 1–4）

取舍原则：优先清零**事实撒谎 / 跨会话串台 / 阻断性交互坏件**（Wave 1），再打掉**所有高感知低级 UI/UX 错误与双语无障碍缺口**（Wave 2），随后完成**响应式、深色模式、打印、英文版与体验减噪**（Wave 3），最后**把发现的问题类毕业成最低层回归防线并闭环上游边界**（Wave 4）。

### Wave 1 · P0 事实诚信、防串台与状态一致性止血（6 项）

| ID | 严重度 | 精确文件 / 符号 | 具体改动方案 | 验证与回归护卫 |
|---|---|---|---|---|
| `UI-13` | P0 | `src/client/research-hub/internal/RunsView.tsx:243` 及上层 `onOpenFinal` 调用链、`ResearchFinalTab.tsx` | 按 `D3` 拍板：严禁无归属孤儿/`_abandoned` 档案复用同名「终稿」页签且无警示；区分 `archive`/`abandoned`/`active orphan` 标头与顶部只读警示带（或新建会话挂载），与当前会话报告去重键物理隔离 | JSDOM 单测覆盖孤儿/`_abandoned` 点击不撞名、显式警示；真浏览器复拍 `56-hub-abandoned-final` |
| `UI-14` | P0 | `src/client/contract/run-bundle-scan.ts:320`、`src/lib/review/internal/readiness-declaration.ts:315-365` | 修正 `readinessArt.state === 'invalid'` 被折叠成 `declarationText = null` 的失真路径；透传真实 `parseReadinessDeclaration` 错误分类（缺席 vs 非法 vs 版本冲突），去掉面向用户的 Agent SOP 修复指令；同步核对 `TrackRail` 已交付态停转与证据计数口径（`39` vs `40` gap 卡说明） | 新增 `readiness-declaration` 与 `run-bundle-scan` 负例单测：`invalid` 绝不报「缺席」，必带可读原因 |
| `UI-15` | P0 | `src/lib/run/internal/final-target.ts:643-652`（`briefTargetOf`）、`bundle_freeze_delivery`（必要时） | 当查看特定 `final/vN.md` 且 `brief-vN.json` 缺席时，若存在合法 `final/brief.json` 且无其他冲突 `brief-v*.json` 版本（单版/最新回退），安全回退读取 `final/brief.json`；存在多版本时仍守「不跨版本冒充」；如实对齐 Hub `delivered.json invalid` 与终稿页签背书矛盾 | `final-target` 单测覆盖单版回退、多版不冒充、Thermo Fisher 样本复验显示「简报」tab |
| `UI-21` | P1 | `src/client/contract/workspace-boot.ts:83-85`、`src/client/start-and-chrome/internal/DirectoryBrowseDialog.tsx`、`DirectoryBrowseDialog.module.css:60-65` | ① `"native"` picker 超时不应在未支持 `browse` 能力时误弹 `DirectoryBrowseDialog`（弹出前校验宿主能力或仅在 `browse` 能力下 fallback），并对原生超时期给出人话提示；② `.errorRow` 按钮加 `flex-shrink: 0` 修复 `重\n试` 竖折；③ 将底层 `directory-picker/unavailable` 翻译成双语人话；④ 排查并确保 `Escape` 正确触发 `store.cancel()` 关闭遮罩 | 单测覆盖 native 超时不误弹 browse、Esc 关闭弹窗、长错误文本下重试钮不折行 |
| `UX-14` | P0/P1 | `src/lib/run/brief-fold.ts:217,288`、`src/client/research-status/internal/StatusRecoveryBanners.tsx`、`ResearchStatusTab.tsx` | 确立状态文案互斥优先级：`streamDead` / `finalMissing` / `hitlPending` 在场时，Hero 正文绝不输出「不需要你操作 / 研究推进中——按既定问题自主研究」；合并 HITL1 顶部横幅与 Hero 重复提示为单一清晰聚焦块，窄屏 `1180px` 调整换行防孤字 `首）` | `brief-fold` 穷举状态矩阵单测 + 复拍 `r2-02a/02b/05/06` |
| `UX-19` | P2 | `src/client/sidebar/` 冷启动投影水合核查（`research-projection` / `sidebar-partition`） | 核实 `r2-01` 首屏会话先跌入「其他对话」再迁回「进行中」是合成夹具缺冷对账索引还是真实客户端水合滞后；若是真缺陷则在 cold reconcile / 标题回退处补齐 | 复验冷启动首屏分栏与标题，记录实测结论 |

### Wave 2 · P1 显性 UI/UX 错误、公开槽位与双语/无障碍清零（20 项）

| ID | 严重度 | 精确文件 / 符号 | 具体改动方案 | 验证与回归护卫 |
|---|---|---|---|---|
| `UI-01` | P1 | `src/client/defaults/internal/DefaultsModal.tsx:44-59`、`DefaultsPanel.tsx:147-153`、`SelectMenu.tsx` | 给 `DefaultsPanel` 增加 `hideHeader?: boolean` 嵌入参数，弹窗态不再渲染第二遍标题与副标题；统一 `SelectMenu` 容器 `width: 100%` 与输入框等宽对齐 | 复拍 `05a/05b-defaults-modal` |
| `UI-02` | P1 | `src/client/research-final/internal/FinalToc.tsx`、`ResearchFinalTab.module.css` | 收紧 `.tocDetails` 展开最大高度与流内布局（防遮盖滚动正文），修复 9 处 `elementFromPoint` 冲突 | 几何探针 `hit=0` + 复拍 `23b/40b/41b/42a` |
| `UI-03` | P1 | `src/client/research-final/internal/FinalToolbar.tsx`、`ResearchFinalTab.module.css` | 统一收紧工具栏窄容器断点与次要动作收敛规则，解决 HTML 视图与 `1180px`/`900px` 分屏下 `过程 →`/图标孤行破版 | 复拍 `22/41b/42a` |
| `UI-04` | P1 | `src/client/research-final/internal/ResearchFinalTab.tsx:262,380`、`FinalToolbar.tsx` | 保持 `<iframe sandbox="">` 安全红线（`BUG-789`）不变；新增多 `final/*.html` 文件切换下拉/胶囊、默认优先静态可读版（如 `report.html`），检测到交互脚本/deck 时显性提示「交互翻页需下载后本地打开」 | 多 HTML 夹具单测 + 复拍 `22-final-tt-html` |
| `UI-05` / `UI-24` | P1 | `src/client/method-library/internal/views.tsx:367`、`library.module.css` | `ReadMineView` 与 `BuiltinView:307` 对齐统一调用 `stripInlineMarkdown`（或安全 Markdown 渲染）消除裸露 `**` 星号；`.textarea` 增大默认行数或启用自动撑高防裁切第 4 行 | 单测断言无 `**` 裸出 + 复拍 `33a/r2-11b/11c/en-07b/en-08` |
| `UI-23` / `UX-16` | P1 | `src/client/method-library/internal/views.tsx:266,450-455`、`MethodLibraryView.tsx` | `EditorView` `marker()` 接入 `sourceFields` 并按非空值显示状态（绝不给已填项挂灰色 `待定`）；编辑态 `MethodSummaryView` 不再重复 4 遍 `来自来源`；移除双黑主按钮冲突（工作台激活时降级右上「新建」）；补足「访谈」页签空态引导文案与视觉层次 | `method-library` 视图单测 + 复拍 `r2-11a/11b` |
| `UI-07` | P1 | `src/client/start-and-chrome/StartCard.module.css`、`ResearchFinalTab.tsx` / `FinalToolbar.tsx` | 修复 `390×844` 移动端空白首屏垂直溢出，保证 Hero、工作区与输入框发送钮完整可见；在窄屏/触控端隐藏桌面 `Esc` 键帽 | 复拍 `43a/43c-mobile390` + `viewport-geometry` 全绿 |
| `UI-08` | P1 | `src/lib/workspace/runs-catalog.ts`、`src/client/research-hub/internal/RunsView.tsx`、`FinalStatusBanners.tsx` | 区分历史 v2 `delivered.json` 旧 schema 兼容提示与真损坏，消除已交付报告同屏并挂黄警告「审查未定」与绿带「独立核查背书」的自相矛盾 | 兼容单测（v1/v2/v3 回执与缺失字段矩阵）+ 复拍 `21/32a` |
| `UI-09` | P2 | `src/client/locales/{zh,en}-v55.ts`、`ClaimsAuditView.tsx:96-102`、`FinalToolbar.tsx` | 动态化补查文案（不再对 v2 报告硬编码「发起 v2 补查」，改为「下一版补查」/ `v{n+1}`）；对豁免 `claims.json` 的报告（如 `quick_factual`）隐藏/置灰「核查清单」或展示明确豁免说明而非 `claims.json 未就绪或读取失败 [重试]` | 单测 + 复拍 `25a/28b/r2-en-06b` |
| `UI-10` | P2 | `LensesView.tsx`、`research-commands.ts`、`research-triggers.tsx`、`defaults/defaults.module.css`、`hub.module.css` | 缩短或放宽搜索框 placeholder 避免截断；消除 `/research-defaults` 截断；`@` 引用列表改为「标题 + 相对短路径」（禁露 `/Users/...`）；放大 `defaults-method-library-link`、`切换工作区`、`溯源` 等热区至 `>= 24px` | 几何热区检查 + 复拍 `34/37/38` |
| `UI-11`（不含已核清 `#4`） | P2 | `rightbar-nav` / 菜单图标配置、侧栏快捷键样式、`BriefView` CSS | 右栏「打开方法与档案」改用档案/工作台图标（替换放大镜）；提升浅色模式下 `⌥⌘N` 快捷键对比度及深色模式下 `BriefView` 蓝色 `溯源：` 链接对比度（`>= 4.5:1`）；`#4` 行菜单滞留已在 Round 2 实证为非 Bug | 对比度检查 + 复拍 `30b/02/39/40c` |
| `UI-16` | P1 | `src/client/research-status/internal/ProtocolCard.tsx`、`status.module.css` | 统一「查清什么 / 方法 / 怎么防偏核验 / 交付给你什么」grid/flex 行对齐，修复前两行多行文本异常居中/右偏 | 复拍 `44/48` |
| `UI-22` | P1 | `src/client/research-status/internal/TrackRail.tsx:27` | 去除 `upcoming` 锚点多余尾字符 `'·'`（只保留干净的 `◆交付审阅` / `◆Delivery review`） | 单测 + 复拍 `r2-02a/04a/en-04` |
| `UI-25` | P1 | `src/client/locales/en.ts:259` | 修正英文 `anchorKickoff` 误译（由 `'Kickoff confirmed'` 改为中性状态名 `'Kickoff review'` 或 `'Scope review'`，避免待拍板横幅出现语义矛盾） | `client-locale` 护卫 + 复拍 `r2-en-04` |
| `UI-26` | P1 | `src/client/research-final/internal/ResearchFinalTab.tsx:416`（及宿主包裹层协同） | 全屏专注阅读 `studio` 态对背景层施加 `inert` / `aria-hidden="true"` 并在退出时恢复焦点，消除 `hit=18/20` 穿透风险 | `aria-hidden`/`inert` 断言 + 复拍 `r2-04b/en-06b` |
| `UX-02`（placeholder 部分） | P1 | `src/client/apply.ts`、`src/client/locales/{zh,en}*.ts`、`contract/keys.ts` | 注册 DSH `0.3.0` 官方公开槽位 `conversation.input.placeholder`（`slot-catalog.ts:2354`），双语替换「描述你想要构建的内容 / Describe what you want to build」为研究语境引导语（零改 vendor、零 §5.2 CSS hack）；`tok/s` / `排队发送` / `1214` 归 Wave 4 上游边界记录 | `client-load` + 复拍 `02/r2-en-01` |
| `UX-15` | P1 | `src/client/locales/{zh,en}*.ts`、`DefaultsPanel.tsx`、`ResearchGraphTab.tsx`、`ProtocolCard.tsx` | 将 `protocol.json 契约无效`、`schema/status`、`question.md §Decisions`、`Tier 1 · 开题路由头`、`depth:unknown; extraKey:unknown` 等内部工程字段改写为面向研究用户的人话；精简 `ResearchGraphTab` 重复计数器行（合为单行摘要） | `client-vocab` + 复拍 `r2-03/12/en-05` |
| `UX-17` | P1 | `src/client/start-and-chrome/research-shortcuts.ts` | 排查 Web Playwright 下 `Primary+Shift+U/G/D` 全部返回 `false` 的根因（核查 `ctx.shortcuts` web profile 绑定、`regions`、焦点前提或测试派发方式），修到真实按键触发 `status` / `graph` / `hub` 面板 | `host-capability-matrix` + 真实浏览器快捷键端到端断言 |

### Wave 3 · 响应式、深色模式、打印、英文版与高密度体验打磨（21 项）

| ID | 严重度 | 精确文件 / 符号 | 具体改动方案 | 验证与回归护卫 |
|---|---|---|---|---|
| `UI-17` | P1 | `src/client/research-status/internal/StatusActivitySection.tsx`、`QualityRadar.tsx`、`status.module.css` | 队员行名称与图标增加 `gap` 防粘连；折叠/归并历史 0/0 子代理（或区分「无可见活动」）；`QualityRadar` 监听 `scroll`/`mouseleave`/`blur` 立即销毁黑底 tooltip 防滞留 | 复拍 `45-tt-status-scrolled` |
| `UI-18` | P1 | `src/client/research-graph/internal/DagMap.tsx`、`GraphNotices.tsx`、`ResearchGraphTab.tsx` | 窄屏 DAG 改为可横滚最小节点宽或紧凑纵向卡片视图（防 5px 微缩字）；已交付报告将开发者 plan linter 大红框降级收进折叠技术明细；`0 映射` 时不假报「可能卡住」 | 复拍 `46/49` |
| `UI-19` | P2 | `src/client/research-evidence/internal/ResearchEvidenceTab.tsx` | 顶栏已显示证据卡标题时去重或收敛正文重复首行 H1 | 复拍 `52-tt-evidence-tab` |
| `UI-27` | P2 | `src/client/research-final/ResearchFinalTab.module.css:741-752`、`src/client/contract/styles.ts` | 终稿 `@media print` 增补隐藏 `.triageDetails`、`.prioritiesBox`、`.hitlNotice`、`.endorsementStrip`；为状态页与图谱页补齐 `@media print` 隐藏侧栏与对话列、全宽打印主体 | Playwright `emulateMedia({ media: 'print' })` 复拍 `r2-14a/14b` |
| `UI-28` | P2 | `FinalToolbar.tsx`、`LensesView.tsx`、`locales/en*.ts` | 缩短或调整英文 `FinalToolbar` `narrowTabs` 阈值防 `1180px` `Process →` 孤行；精简英文 8 视角搜索 placeholder 防半词 `adversaria` 截断 | 复拍 `r2-en-06a/07c` |
| `UI-29` | P2 | `src/client/research-hub/internal/ResearchHubPanel.tsx`、`hub.module.css`、`SidebarBrowserSections.tsx` | 修复 `390×844` Hub 头部虎鲸图标 `align-self: flex-start` 与操作按钮组对齐（防 `[New]` 孤立掉左）；确保 `Switch workspace` 与 `All archives ›` 热区高度 `>= 24px` | 复拍 `r2-en-08` + 触控热区零告警 |
| `UI-30` | P2 | `StatusActivitySection.tsx`、toast 容器定位样式 | 给折叠态活动流标题行补充清晰展开箭头图标并修正垂直对齐；检查归档 toast 的顶部偏移防止压盖 Hub 工作区标题 | 复拍 `r2-02b/04a/11a` |
| `UI-31` | P2 | `src/client/research-hub/internal/RunsView.tsx:246`、`locales/en-cockpit.ts` | 按 `run.location` 精准区分按钮文案（仅 `archive` 用 `Open archived report`，活跃孤儿用 `Preview report` / `Open draft`）；调整卡片操作栏间距防止 `[Copy path]` 孤行；统一英文 Hub tab 为 Title Case（`Research Archive` / `Method Library` / `Kickoff Defaults`） | 复拍 `r2-en-07a` |
| `UX-01` | P1 | `src/client/start-and-chrome/internal/StartCard.tsx`、`StartCard.module.css` | 按 `D2` 拍板收紧首屏密度、去重收件台与「继续最近研究」、统一三处「读报告 / 打开终稿 / 阅读简报」动词口径 | 复拍 `02-landing-clean` |
| `UX-03` | P1 | `src/client/research-status/internal/InheritedBaselineCard.tsx`、`locales/{zh,en}*.ts` | 空白新会话未输题前不宣称「已按本题推荐前 3 项」；去重「只跟本会话自己的 run」；基线标签补齐轴名（如 `来源：官方`） | 复拍空白首屏右栏 |
| `UX-04` | P1 | `ResearchSidebarShell.tsx`、`SidebarBrowserSections.tsx`、`ResearchHubPanel.tsx` | 侧栏收起态常显可辨识展开按钮（非仅 hover）；将「添加研究目录」移出「研究报告」标题栏；Hub 页内降级右上第二颗「发起新研究」黑主钮 | 复拍 `06/09/32a` |
| `UX-05` | P1 | `ResearchHeaderPill.tsx`、`ResearchFinalTab.tsx` | 让已交付会话的「研究状态」成为一等可达入口（顶栏胶囊点击或清晰切换入口可直达状态/进度/雷达，而非死留终稿） | 复拍 `14/16/30a` |
| `UX-06` | P1 | `src/client/research-final/internal/BriefView.tsx`、`FinalToolbar.tsx` | 修复「16:9 演示」在侧栏分屏的舞台比例或调整诚实命名（`演示模式` / `Slide view`），保证窄屏关键按钮保有可见短标签或清晰 tooltip | 复拍 `27/28` |
| `UX-07` | P2 | `DefaultsPanel.tsx`、`RunsView.tsx`、`StartCard.tsx`、行菜单与页脚文案 | 统一「来源」轴 `自动` 位置到最左侧；去 `v18` / `slug` / `bundle` / 本机绝对路径展示；「填入草稿」补按钮描边；无简报报告右键菜单不写「阅读简报」；统一灵感卡占位符语法并预填后自动选中 | 双语词表审查 + 复拍 `04/05a/08/23b/32a/36` |
| `UX-08` | P2 | `MethodLibraryView.tsx` / `SourceSelectionView`（`views.tsx`） | 进入新建方法来源选择时自动预载已完成研究列表、优化右侧留白，并禁用右上角重复「新建」按钮 | 复拍 `35-hub-method-coach` |
| `UX-09` | P2 | `ResearchFinalTab.tsx`、`FinalToolbar.tsx` | 收敛全屏精读台顶部 5 组重叠退出/切换入口，保留单一清晰返回主路与必要视图切换 | 复拍 `26a-final-studio-evidence` |
| `UX-10` | P1 | `StudioInspectorPane.ts` / 证据速览空态 | 全屏默认「读者版」且无行内引用链时，「证据速览」空态提供一键切「审计版」或切「核查清单」直达按钮 | 复拍 `53-studio-inspector-evidence` |
| `UX-11` | P1 | `ResearchStatusTab.tsx`、`ProtocolCard.tsx` | 已交付态隐藏矛盾的「当前工作稿」副标；将长篇内部协议指令墙与枚举（`deep_report` / `8000–12000 words`）折叠进 `<details>` 技术详情 | 复拍 `44/48` |
| `UX-12` | P2 | `src/client/research-graph/internal/NodeCard.tsx` | 消除 `owner/依赖/深度` 元数据重复渲染两遍，补齐面向读者的一句可读进展摘要 | 复拍 `47-tt-graph-node` |
| `UX-13` | P2 | `src/client/research-final/internal/CitationHoverLayer.tsx` | 摘录预览跳过证据卡顶部「卡片形态说明（非摘录）」等元说明块，优先提取首段实质原文摘录 | 单测 + 复拍 `51-tt-citation-hover` |
| `UX-18`（pack 侧） | P2 | `ResearchGuideTab.tsx` / 文档展示提示 | 上游 `ui-sidebar-files` 保持只读边界不加 CSS hack；对本包控制面打开 `plan.md` 等宽表视图保证滚动提示可见 | 复拍 `r2-08a/08b` |

### Wave 4 · 类级回归防线升级 & 上游边界闭环（6 项 + 防线毕业）

| ID | 范围 | 具体改动方案 | 护卫形式 |
|---|---|---|---|
| `OBS-01` | `probes/browser/cdp-probe.ts` | 修复中文「预览版说明（0.2 版本）」全屏弹窗仍报 `overlay-clear: ok` 的假绿（补齐中英双语弹窗匹配与真实遮罩断言） | 负控单测（塞中文预览弹窗必判红） |
| `OBS-02` | `checks/smoke/client-load-seed.support.ts` / 测试夹具 | 扩充合成夹具覆盖多版本（`v1/v2`）、多 HTML（静态+交互）、历史 v2 `delivered.json`/`readiness.json`、单版 `brief.json` 回退、`quick_factual` 无 `claims.json` 及高密度证据样本 | `client-load.entry` 与 `cockpit-locale.entry` 真实 Chromium 回归 |
| 类级护卫毕业 | `tests/cockpit/` + `cockpit-locale.entry` | 按 `exploratory-verification` W1–W5 原则，将 Wave 1–3 核心缺陷类（`readiness` 五态分流、`briefTargetOf` 回退、Hero 逆境文案互斥、孤儿打开防串台、Markdown 星号剥离、`en` 关键词误译、全屏 `inert`、`@media print`）毕业为最低层 keyless 断言 | 零脆 CSS 正则、零慢 E2E 堆砌 |
| `UI-06` | `D1` 拍板项 | 按用户 `D1` 选择执行：① 方案 A 补充 `docs/contracts/client-ui.md §2.0` 对 Web `remote-connection` 的说明；或 ② 方案 B 在 `cordis.patch.yml` 禁用并四方同步 `surface-disabled-sync` | `pnpm verify` 39/39 全绿 |
| `UI-12` / `UI-20` / `OBS-03` | 上游 DSH `0.3.0` 只读边界台账 | 在 `docs/contracts/client-ui.md §6` 登记上游只读观察边界（`/api/changes.summary` 404、`<goal_round>` 展开文本、`ui-chat` 表格裁切与悬浮回底钮、`ui-chat` 折叠摘要重叠、`1214` 模型徽标、`tok/s`、`排队发送` 默认值），供未来上游升 pin 时复核迁移 | 文档与源码只读边界一致 |

## 判据形状

本卡 Wave 1 涉及三处判据语义修正：

1. **`readiness.json` 非法态分流（`UI-14`）**
   - 权威事实：盘上 `review/readiness.json`（Critic 窄工具 `review_submit_readiness` 原子写入的 v3 结构化 JSON，或历史 v2 JSON）与 `parseReadinessDeclaration` 校验结果。
   - 读取方：`run-bundle-scan.ts` → `resolveReadinessWithFinalBinding` → `ResearchStatusTab` / `FinalStatusBanners`。
   - 坏输入：缺 → `missing`（如实报缺席）；非法（如 `PASS` 但 `counts.unverified > 0`）→ `invalid`（显性展示校验原因，绝不折成 `missing`）；与 `review.md` 互斥 → `conflict`。
   - 旧形态：`run-bundle-scan.ts:320` 将 `invalid` 折叠成 `null` 触发 `missing` 报错文案；修复后直接删除该静默折叠路径。
   - 反证：`tests/cockpit/` 新增 `invalid` / `absent` / `mismatch` / `ok` 四态负控矩阵。

2. **`brief.json` 单版回退规则（`UI-15`）**
   - 权威事实：`final/` 目录下实际文件全集（`brief-vN.json` 与 `brief.json`）及 `parseBriefDocument` 校验结果。
   - 读取方：`final-target.ts` `briefTargetOf` → `useFinalBundleLoader` → `FinalToolbar` / `BriefView`。
   - 坏输入：多版本且无对应 `brief-vN.json` → `null`（绝不跨版本冒充）；`brief.json` 非法 → 显式报错而非静默隐藏入口；单版/无冲突 `brief-v*.json` 且 `brief.json` 合法 → 返回 `final/brief.json`。
   - 旧形态：`target.fallback === false` 一律拦截 `brief.json`；本改动收窄为仅存在多版本或版本冲突时拦截。
   - 反证：覆盖 Thermo Fisher 单版回退、双版 `v1/v2` 防冒充、非法 JSON 显性报错三组单测。

3. **状态页 Hero 逆境文案优先级（`UX-14`）**
   - 权威事实：`streamFailure.dead`、`finalMissing`、`hitl.pending`、`reviewVerdict` 与 `delivered` 独立布尔/枚举态。
   - 读取方：`brief-fold.ts` → `ResearchStatusTab` Hero 与 `StatusRecoveryBanners`。
   - 坏输入：断流或终稿缺失并发 `reviewVerdict === 'fail'` / 在飞阶段 → 优先级 `streamDead` / `finalMissing` / `hitlPending` 严格高于常规「自主推进 / 静默修复」，禁止输出「不需要你操作」。
   - 旧形态：Hero 分支只看 `reviewVerdict` / 阶段名而无视 `streamDead` 与 `finalMissing`；修复后合并成单一确定性优先级决策树。
   - 反证：`brief-fold` 状态组合穷举单测（确保 `streamDead` 与 `finalMissing` 下永不出现 `briefActionNone`）。

## 验收标准

- [ ] **全部批准波次完成**：Wave 1–4（或用户 `D4` 授权范围）内所有 `pack-local` 与 `DSH-public-slot` 项均已合入，无静默跳过项；`upstream-boundary` 项已如实登记边界且零修改 `vendor/dsh/`。
- [ ] **L0 静态与单测全绿**：`source tools/env.sh && pnpm verify && pnpm test && pnpm typecheck && pnpm lint:type-aware && pnpm lint && pnpm dup && pnpm release:check` 全通过（0 error）。
- [ ] **真实浏览器冒烟全绿**：`client-load.entry.ts` 与 `cockpit-locale.entry.ts` 均通过（含扩充后的 `OBS-02` 夹具与 `OBS-01` 中文预览弹窗负控）。
- [ ] **视觉前后对比复验**：在隔离沙箱与只读活工作区重新采集 `1440×900` / `1180×760` / `900×760` / `390×844` × 浅/深色 × `zh`/`en` × `@media print` 截图并逐张视觉核对，确认目标 ID 真实消失且未引入新破版/溢出/遮挡。
- [ ] **双轴审查闭环**：完成 Standards + Spec 隔离双轴审查（`reviewing-a-delivery`），无未处理 P0/P1；`git diff` 干净无遗留临时文件。
- [ ] **用户业务验收**：用户抽查确认关键体验改善（首屏密度、状态页一致性、终稿简报/HTML/打印、方法编辑、英文版与快捷键）。

## 关闭条件

- 批准范围内全部波次代码与回归护卫落地，上述技术验收项全绿且证据留档；
- 用户确认业务验收通过；
- 同次变更产出 `notes/implemented/bug-fix/2026-12-30-cockpit-ui-ux-remediation.md`（汇总决策、变更与验证），本卡状态行补 `可关闭：是`、`status` 改为 `已结`，并经 `git mv` 归档至 `_backlog/_archived/settled_issues/` 同时更新索引（连同无活跃消费者的调研目录 `cockpit-ui-ux-full-audit/` 一并归档）。
