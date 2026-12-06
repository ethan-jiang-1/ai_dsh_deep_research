---
status: 已结
opened: 2026-12-06
---

# 推敲：V5.5 零困惑原生研究 UX——四幕式决策可信度工作室重构与 DSH 零误伤底座收口

> 立卡：2026-12-06 ｜ 状态：已结（2026-12-06 三切片全量交付 + 独立对抗自审闭环；L4 真模型与人类终端体感待后续复核） ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [notes/implemented/feature/2026-12-06-v55-zero-confusion-native-research-ux.md](../../../notes/implemented/feature/2026-12-06-v55-zero-confusion-native-research-ux.md)（审查：独立上下文对抗自审已过并闭环修复 5 项缺陷；业务验收：用户）

**问题与期望结果：** V5/V5.1 已收口左侧研究参谋台与单入口零选择器架构，但主工作面仍停留在「干净一点的聊天工具」骨架：中栏 `ui-chat` 未覆写而跑在 `detailed`，5–20 分钟静默自主研究刷出 40+ 行工具瀑布；右栏 6 个页签混战且同一偏好在 4 处套娃；立项阶段直接裸展 `protocol.json` 服务器参数表；推进期使用 `P:5 S:3` / `T1` 工程密码，且正常的 Critic 返工补搜标为 `reviewFailed` 警戒态引发恐慌；交付期报告被关在 390px 窄栏、核查清单未优先前置风险主张；底座层还暴露着 `ui-goal`（误点暂停击穿 `GOAL_TOOL_RESUME_PAUSED` 状态机）、`ui-settings-web-search`（保存即静默摧毁 D31 `deepseek-fallback-fetch`）与 `ui-permission`（误切只读瘫痪写盘）三条 P0 暗门，以及 18–19 项工程噪声面。期望在**严守 `vendor/dsh/` 只读铁律、全量借用 DSH 原生机制**的前提下，把产品升维为**「四幕式决策可信度工作室」**：空间随真实研究时机呼吸（起题收右栏 → `2A` 三问基线 / `2B` 真实读盘顾问蓝图 → 静默态势台与逆境自愈 → `4A` 同屏审阅裁决 → `4B` 宽幕精读与 D18 退全屏回填闭环），终结页签与偏好冗余，并彻底闭合全部底座 P0 暗门。

**当前情况：** 已完成三轮源码级自审调研与交互式高保真单文件原型沉淀，调研题已定性——见 [zero-confusion-native-research-ux 题名页](../research/zero-confusion-native-research-ux/README.md)、主调研报告 [2026-12-06-v55-zero-confusion-native-research-ux.md](../research/zero-confusion-native-research-ux/2026-12-06-v55-zero-confusion-native-research-ux.md) 与可浏览器直接体验的高保真原型 [prototype-target-ui.html](../research/zero-confusion-native-research-ux/prototype-target-ui.html)。已逐行核验 `vendor/dsh`（`dsh-v0.2.1-rc.5`）的 `ui-user-questions`、`ui-layout`、`ui-chat`、`ui-goal`、`ui-settings-web-search`、`ui-permission-presets`、`ui-sidebar-right` 及本包 `src/client/` 源码，完成 4 处源码诚实纠偏（`2A→2B` 真实读盘时机、全屏态移除假输入框并沿 `BUG-654` 退全屏回填真输入框、推进期 Critic 自愈安心卡、`ClaimsAuditView` 默认风险前置与退役路由闭环）。

**未决问题（已全部收口，2026-12-06 用户全权委托专家裁定）：**

1. **决策 C = C1（已定案）**：在 [styles.ts](../../../packages/deep-research-pack/src/client/styles.ts) 新增 1 条受控语义隐藏规则隐藏输入框下方 `ContextMeter` 百分比圆环，并入 `COCKPIT_HOST_OVERRIDE_SELECTORS` 活 DOM 守卫，彻底消除管理者 Token 焦虑（上游开放配置开关后回迁）。
2. **决策 D = D1（已定案）**：在 [cordis.patch.yml](../../../packages/deep-research-pack/cordis.patch.yml) 通过 Loader `disabled: true` 禁用 `ui-open-in-app`，会话顶栏仅留极简研究态势胶囊与必要异常标。
3. **推进范围与授权（已定案）**：按 **Slice 1（底座护栏与静默期降噪）→ Slice 2（四幕核心体验、逆境自愈与可信度闭环）→ Slice 3（空间韵律主权、智库重组、退役配置页与全量人话化）** 全量自主连续实施，每片先红后绿、实跑完整验证链 + 真浏览器冒烟 + 独立对抗自审后同变更收口归档。

**下一步：** 立即按 **Slice 1 → Slice 2 → Slice 3** 静默自主实施，完成后同步 `docs/contracts/client-ui.md`、`notes/implemented/feature/2026-12-06-v55-zero-confusion-native-research-ux.md`、重渲染 overlay 并跑全量门禁、真浏览器冒烟与对抗自审，同变更收口归档。

---

## 已知与未决

- **调研依据**：[zero-confusion-native-research-ux 题名页](../research/zero-confusion-native-research-ux/README.md) · [V5.5 主调研报告](../research/zero-confusion-native-research-ux/2026-12-06-v55-zero-confusion-native-research-ux.md) · [V5.5 高保真交互原型](../research/zero-confusion-native-research-ux/prototype-target-ui.html)
- **历史 ADR 与否决边界核对（全仓二步找法）**：
  - [client-ui.md](../../../docs/contracts/client-ui.md)：§2.0 出厂面白名单坚持用 Loader `disabled: true` 关面、不以 CSS 隐藏整插件；§4 严守 `src/lib` 纯函数折算、`keys.ts` 单一正本、`scoped.effect` 包裹、`--dsw-alias-*` 令牌与 zh/en day-one 双语；§5.1 严守 `ArtifactState` 五态与 `COCKPIT_HOST_OVERRIDE_SELECTORS` 同源导出；§5.2 高危接缝登记表禁止未经专门评审新增第 4 类同级逆向接缝（`styles.ts` 属既有已登记接缝，新增隐藏选择器须受控挂活 DOM 实检）。
  - [run-forms.md](../../../docs/contracts/run-forms.md)：深研工作区合法承载 `drt_<slug>/`、`method-library.md` 与 `research-defaults.json`，**保留原生 `WorkspaceChip`**（与私人助理封闭桌面本质不同）。
  - [roles.md](../../../docs/contracts/roles.md) · [presets.md](../../../docs/contracts/presets.md)：不新增第五角色或冗余配置层；Lead 持续依赖 Host `tool-goal` + `goal-round-driver` 自主续轮，仅在客户端关闭会破坏 `GOAL_TOOL_RESUME_PAUSED` 状态机的 `ui-goal`。
  - `notes/rejected/`：严守 [ui-skin（已否决）](../../../notes/rejected/feature/2026-09-24-ui-skin.md)，100% 沿用 DSH 原生明暗主题与语义令牌，绝不自建品牌皮肤层。
  - 活跃 `notes/implemented/`：
    - 守住 [fetch-fallback-provider](../../../notes/implemented/architecture/2026-10-27-fetch-fallback-provider.md)（D31）：必须禁用 `ui-settings-web-search`，堵死用户在设置保存一次即永久覆盖 `deepseek-fallback-fetch` 的暗雷；
    - 守住 [observability-gui](../../../notes/implemented/feature/2026-09-24-observability-gui.md)（D18 只读观察边界）：全屏精读态绝不伪造直发输入框，追问/补查一律走 `useDraftPrefill`（含 [BUG-640…656 批](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md) 的 `BUG-654` 退全屏回填真输入框）；
    - 承接 [manager-research-sidebar-ux](../../../notes/implemented/feature/2026-12-04-manager-research-sidebar-ux.md)（`DefaultsButton` 纯自动静默、设值或异常必显性）与 [single-entry-preset-surface](../../../notes/implemented/feature/2026-12-06-single-entry-preset-surface.md)（单入口零选择器架构不变；Slice 1 禁用 `ui-settings-plugin-inventory` 后，`preset-fallback.ts` 作为零副作用兜底字典保留以兼容自定义 profile）；
    - 承接 [BUG-657…679 批](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)（`BUG-673` 窄屏与 HITL 挂起防压盖）与 [ui-ux-invariant-defense-v3](../../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md)；
    - **部分取代预告**：Slice 3 退役右栏 `ResearchConfigTab.tsx` 后，部分取代 [research-config-tab](../../../notes/implemented/feature/2026-10-12-research-config-tab.md) 的「右栏独立页签载体」，同时完整保留 [research-config-explicitness](../../../notes/implemented/feature/2026-10-18-research-config-explicitness.md) 与 [project-research-defaults](../../../notes/implemented/feature/2026-11-12-project-research-defaults.md) 的配置显性化能力（路由收口至 `openHubTab('methods')` 与 `/research-defaults`），交付时按 [notes/AGENTS.md](../../../notes/AGENTS.md) 同变更标注取代边界。
- **已核验的上游边界与明确排除项（本卡不做）**：
  - 绝不修改 `vendor/dsh/` 任何文件；
  - 诚实保留三处上游边界：① `ui-conversation` 的 `placeholder.hero` 文案；② `ui-reference` 在 `@` 菜单拉出底层子代理会话；③ `ModelSelect` 原生两级菜单（作模型切换唯一入口，与研究深度正交）；
  - 不修改 run bundle canonical 工件格式（`question.md` / `protocol.json` / `plan.md` / `evidence/*.md` / `review/readiness.json` / `final/brief*.json`）、不修改四角色 prompt / skill 与 `run-accept` 门禁口径；
  - 不新增 `client-ui.md §5.2` 第 4 类同级逆向接缝。

---

## 方案与取舍

按 **3 个可独立验证的垂直切片** 递进交付（前置严格串行，每片独立过 L0/单测/真浏览器验证）：

### Slice 1（P0 · 底座卫生、三条引擎护栏与静默期降噪地基）

1. **Bundle 声明式裁剪（[cordis.patch.yml](../../../packages/deep-research-pack/cordis.patch.yml)）**：
   - 新增禁用白名单（18 项，若决策 D1 获批则含 `ui-open-in-app` 共 19 项）：
     - **3 条 P0 引擎护栏**：`ui-goal`（保 Host `tool-goal`）、`ui-settings-web-search`（保 D31 `deepseek-fallback-fetch`）、`ui-permission`（保 Host `workspace-write`）；
     - **主画布与命令净化（8 项）**：`ui-skill`（隐藏 `/` 中 8 个英文内部 SOP skill，Host `tool-skill` 照常运行）、`ui-plan`、`ui-cordis`、`ui-jobs`、`ui-workflow-run`、`session-log-download`、`command-feedback`、`ui-message-feedback`（实查全仓无下游消费 `feedbackUi`）；
     - **开发者设置净化（7 项，含上列 `ui-settings-web-search` 共 8 项）**：`ui-settings-plugins`、`ui-settings-plugin-inventory`、`ui-settings-shell`、`ui-settings-agent-loop`、`ui-settings-subagent`、`ui-shortcuts`（保留底层 `shortcuts` 服务）、`ui-settings-session-log`；
     - **`+` / `/` 最终收口 5 条研究指令**：`添加文件(/file)`、`研究方法(/method)`、`分析视角(/lens)`、`研究默认值(/research-defaults)`、`切换模型(/model)`；
   - **静默期中栏降噪**：在 `cordis.patch.yml` 为 `ui-chat` 声明式配置 `transcriptView: compact` + `performanceUsage: compact`；
   - 保持 `SURFACE_REQUIRED` 4 项（`ui-chat`、`ui-conversation`、`ui-sidebar-right`、`ui-sidebar-files`）完整启用。
2. **通用设置残余两项（+ 可选 C1 `ContextMeter`）受控语义隐藏（[styles.ts](../../../packages/deep-research-pack/src/client/styles.ts)）**：
   - 使用 `[data-slot="settings.action"]` 隐藏 `打开配置文件`，使用 `:has([aria-label="显示代码工作视图"], [aria-label="Show coding view"])` 隐藏会把证据卡当代码 Diff 展出的 `显示代码工作视图`，使设置弹窗纯净收口为 **「通用设置 + 模型」** 双栏；
   - 若决策 **C1** 获批，同批新增 1 条 `ContextMeter` 受控语义选择器；所有新增选择器均导出至 `COCKPIT_HOST_OVERRIDE_SELECTORS` 接受 [client-load.entry.mjs](../../../checks/smoke/client-load.entry.mjs) 活 DOM 实检。
3. **契约与守卫同步**：同步更新 [bundle-composition.vendor.spec.mjs](../../../tests/vendor/bundle-composition.vendor.spec.mjs) 的 `SURFACE_HIDDEN`、[client-ui.md](../../../docs/contracts/client-ui.md#cockpit-surface) §2.0 与 `client-load.entry.mjs`。

### Slice 2（P0 · 四幕核心体验、逆境自愈与可信度闭环，前置 = Slice 1）

1. **Act 2A → 2B 诚实立项蓝图（[ProtocolCard.tsx](../../../packages/deep-research-pack/src/client/research-status/ProtocolCard.tsx)）**：
   - `2A` 三问对齐阶段绝不偷窥或伪造 `ui-user-questions` 私有未提交草稿：未设项目默认时右栏保持安静，有生效默认/方法时仅淡雅展示「本次将继承的研究基线」；
   - `2B` 计划确认卡落盘触发后，真实读取 `question.md`、`topics.md`、`plan.md`、`protocol.json` 渲染 **「3 句高管立项承诺（查清什么 / 如何防偏核验 / 交什么与预计耗时）+ 中文调研支线预览」**，原工程师参数折叠进「查看完整协议详情」。
2. **Act 3「一眼三看」高管态势台 + 推理脉络合并 + 逆境自愈美学（[ResearchStatusTab.tsx](../../../packages/deep-research-pack/src/client/ResearchStatusTab.tsx) · [QualityRadar.tsx](../../../packages/deep-research-pack/src/client/research-status/QualityRadar.tsx) · [ResearchGraphTab.tsx](../../../packages/deep-research-pack/src/client/ResearchGraphTab.tsx)）**：
   - 将垂直 6 层堆砌压为 3 块：① 免打扰安心脉冲条与人话分工 + 紧凑 7 阶微轨；② **可视化信源含金量比例条**（取代 `P:5 S:3 A:4 B:6`）+ **真·中文议题名覆盖矩阵**（取代 `T1/T2` 裸 ID，点击就地展开摘录，悬停 `0` 格说明盲区）；③ 内置 **「进度与覆盖 ↔ 推理脉络」** 切换（并入原独立 `ResearchGraphTab`，点击逻辑分支一键 `针对此路追问 / 纠偏` 预填真实输入框）；
   - **快捷键与引用零断裂**：[research-shortcuts.ts](../../../packages/deep-research-pack/src/client/research-shortcuts.ts) 的 `Primary+Shift+G`、[rightbar-nav.ts](../../../packages/deep-research-pack/src/client/rightbar-nav.ts) 的 `revealGraphTab(nodeId?)` 与 `research-triggers.tsx` 的 `@plan-node` 引用统一无缝打开态势台并切换至「推理脉络」子视图且高亮目标节点；
   - **Critic `FAIL` 严谨自愈态**：自主推进期内 `reviewVerdict === 'fail'` 且未挂起 HITL2 时，不渲染红字报警 `reviewFailed`，改为琥珀色 **「严谨自愈中（独立反例核查发现缺口，团队正自动补搜复验，无需介入）」** 安心卡；
   - **记录流暂默 / 停摆冷静自救态**：`streamFailure.dead` 或 `stalledBanner` 首句明确承诺已落盘证据与草稿安全，仅提供双确定性按钮（`重新同步进度` + `向主理研究员询问进展 →`）。
3. **Act 4A/4B 同屏审阅裁决与核查闭环（[ResearchFinalTab.tsx](../../../packages/deep-research-pack/src/client/ResearchFinalTab.tsx) · [ClaimsAuditView.tsx](../../../packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx) · [FinalToolbar.tsx](../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx)）**：
   - HITL2 待审阅且终稿就绪时，自动直达预审终稿并在顶部展示 **「独立核查背书带」**；
   - `ClaimsAuditView` 三项打磨：① `riskCount > 0` 默认优先激活 `risk` 筛选（`riskCount === 0` 回落 `all`，绝不覆盖用户手动切换）；② 表层隐藏裸 `row.claimId`（`C01`）与 `evidence/*.md` 路径，保留在悬停提示与审计底稿；③ 每条风险卡直配 **`针对此缺口发起 v2 补查 →`**，统一经 [prefill.ts](../../../packages/deep-research-pack/src/client/research-final/prefill.ts)（`useDraftPrefill` + `BUG-654` 退出全屏守卫）切回分屏态并预填聚焦左侧真实原生输入框；
   - `FinalToolbar` 在 `versions >= 2` 时亮出 **`v1 → v2`** 版本演进切换胶囊。

### Slice 3（P1 · 空间韵律主权、智库重组、退役配置页与全量人话化，前置 = Slice 2）

1. **空白首屏、官方空态指南与宽幕精读主权护栏（[StartCard.tsx](../../../packages/deep-research-pack/src/client/StartCard.tsx) · [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx) · [rightbar-nav.ts](../../../packages/deep-research-pack/src/client/rightbar-nav.ts)）**：
   - 空白新会话右栏默认收起；`StartCard` 4 张起题卡补齐预期产出形态微标；接管 DSH 官方 `sidebar.right.tab.guide` chain 槽承载空态「3 步研究节律」，`ui-sidebar-files` 退居底部原始档案只读兜底出口；
   - 左栏「研究报告」或 Hub 点开已交付报告，宽视口下默认自动 `toggleFullscreen` 进入 3 栏宽幕精读，并严格遵守 **「自动化编排 vs 用户主权」4 条铁律**：
     - **铁律 1（单次跨幕跃迁）**：仅在跨幕触发当次自动切页签/进全屏；用户一旦手动切页签、退全屏或改栏宽，同一停留期内绝不强制拉回；
     - **铁律 2（窄屏与决策卡让路）**：沿用 `BUG-673`，HITL1/HITL2 挂起或视口 `<768px` 时拒绝全屏压盖原生决策卡；
     - **铁律 3（研究报告双意图分流）**：行主点击直达宽幕精读，行尾菜单保留「回到原始对话」；
     - **铁律 4（退役路由零断裂）**：见下条。
2. **退役 `ResearchConfigTab.tsx` + `DefaultsButton` 条件显性化（[DefaultsButton.tsx](../../../packages/deep-research-pack/src/client/defaults/DefaultsButton.tsx) · [ResearchTabMenuItem.tsx](../../../packages/deep-research-pack/src/client/ResearchTabMenuItem.tsx) · [keys.ts](../../../packages/deep-research-pack/src/client/keys.ts)）**：
   - 注销右栏 `ResearchConfigTab.tsx` 及其 `RESEARCH_CONFIG_TAB_KIND` 常量与菜单项，终结四处偏好套娃；
   - `/research-defaults`（[research-commands.ts](../../../packages/deep-research-pack/src/client/research-commands.ts)）保持独立 `popupSelect` 指令；
   - `DefaultsButton` 改为条件显性化（纯自动且读取正常时静默隐身；设过项目默认或读取/校验异常时强制亮出胶囊），其点击/异常告警路由统一改为 `openHubTab('methods')`。
3. **全局中心二段式正交重组与全量表层双语人话化（[ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/ResearchHubPanel.tsx) · [zh.ts](../../../packages/deep-research-pack/src/client/locales/zh.ts) · [zh-cockpit.ts](../../../packages/deep-research-pack/src/client/locales/zh-cockpit.ts) · [en.ts](../../../packages/deep-research-pack/src/client/locales/en.ts) · [en-cockpit.ts](../../../packages/deep-research-pack/src/client/locales/en-cockpit.ts)）**：
   - `ResearchHubPanel` 重组为 **「全部研究智库」↔「研究打法与偏好」** 二段式（顶部 3 行轻量偏好 + 开箱即用打法卡片；三栏 Method Editor 共创台默认折叠，点击「＋ 新建 / 沉淀模板」才展开；8 种分析视角收作折叠参考抽屉）；
   - 按调研报告 §4.3 对照表全量更新 zh/en 双语表层词条，确保表层零工程黑话，专业溯源与原词完整留存「审计底稿」与悬停提示；严守 `client-file-size`（单文件 ≤500 行，新增子视图按模块拆分）。

### 取舍记录（否决的备选方案）

- **否决「Act 2A 跨插件窃听或伪造未提交单选草稿联动」**：实读 `vendor/dsh/packages/client/ui-user-questions/src/client/draft-store.ts` 确认草稿严格私有且文件在提交后才落盘；伪造同步违背诚实机制。
- **否决「Act 4B 全屏精读内嵌第二套输入框」**：实读 `ui-layout` 确认全屏覆罩原生对话列且 D18 严禁观察面越权直发；一律沿 `BUG-654` 退出全屏回填真实原生输入框。
- **否决「照搬私人助理一刀切封死 `WorkspaceChip` 或关闭 Host `tool-goal`」**：深研多项目工作区合法、Lead 依赖 Host `tool-goal` 续轮；精准执行「保留 `WorkspaceChip` + 保 Host `tool-goal` 禁前端 `GoalBar`」。
- **否决「用 CSS 隐藏 18 个工程插件」**：严守 §2.0 出厂面白名单（Loader `disabled: true`），仅对无独立插件 ID 的 `ui-settings-general` 两项（及可选 `ContextMeter`）走已登记的 `styles.ts` + 活 DOM 守卫。

---

## 判据形状

本卡调整/新增 5 类确定性前端判定，按 [设计判据](../../methods/judgment-design.md) 锚定如下：

- **权威事实**：
  1. **出厂裁剪与对话密度**：[cordis.patch.yml](../../../packages/deep-research-pack/cordis.patch.yml) 的 `disabled: true` 清单与 `ui-chat` 声明式配置；
  2. **研究阶段、审阅结果与版本账**：Host `researchRun` 投影（`phase` / `hitlKind` / `deliveredPath`）+ 经 `artifact-read.ts` 五态读入的结构化文件（`protocol.json`、`review/readiness.json`、`claims.json`、`final/vN`）；
  3. **跨幕编排与用户主权态**：客户端纯状态机按 `(sessionId, transitionKey)` 记录的「已自动触发」与「用户手动覆写」标记（内存态，会话切换或进入下一幕按纯函数重置）；
  4. **项目默认显性化态**：`src/client/defaults/store.ts` 判别联合状态（`ok(defaults)` / `error` / `loading`），权威写盘仍为 `<workspace>/research-defaults.json`。
- **读取方**：
  - `tests/vendor/bundle-composition.vendor.spec.mjs`（组合树）；
  - `ResearchStatusTab`、`ProtocolCard`、`QualityRadar`、`ResearchFinalTab`、`ClaimsAuditView`、`DefaultsButton`、`rightbar-nav.ts`；
  - `checks/smoke/client-load.entry.mjs`（真浏览器活 DOM、选择器命中与几何巡检）。
- **坏输入**：
  - `protocol.json` / `plan.md` / `topics.md` 处于 `absent` / `unreadable` / `empty` / `invalid` → 严格沿用 `ArtifactState` 五态显性降级，绝不把读失败折算为「0 支线」或空蓝图；
  - `review/readiness.json` 缺失或非法 → 绝不误判为「严谨自愈中」或「全部通过」，维持显性读异常/未知态；
  - `claims.json` 缺失/非法 → 显性展示缺口/读异常，绝不折成「0 风险」；
  - `defaults/store.ts` 处于错误态 → `DefaultsButton` **强制显性化告警**（禁止静默隐身），点击直达 `openHubTab('methods')`；
  - 视口 `<768px` 或 HITL 决策卡挂起 → 拒绝自动全屏/展开右栏压盖原生 `QuestionComposer`（复用 `BUG-673`）；
  - 上游 DOM 变更导致 `styles.ts` 任一选择器 0 命中 → `COCKPIT_HOST_OVERRIDE_SELECTORS` 活 DOM 断言直接报红。
- **旧形态**：
  - 100% 兼容既有盘上历史 `drt_<slug>/`（无 `brief*.json`、无 `claims.json`、仅 `v1` 或纯英文/中文历史 run）；
  - 退役 `ResearchConfigTab.tsx` 后删除 `RESEARCH_CONFIG_TAB_KIND`，不留死页签；并入 `ResearchGraphTab.tsx` 后 `Primary+Shift+G` 与 `revealGraphTab(nodeId?)` 透明转接态势台「推理脉络」视图；
  - `styles.ts` 中针对 `ui-settings-general`（及可选 `ContextMeter`）的选择器删除条件 = 上游 `vendor/dsh` 开放官方配置开关或独立 slot。
- **反证**：
  - Slice 1：`bundle-composition.vendor.spec.mjs` 先扩 `SURFACE_HIDDEN` 证红、补 `cordis.patch.yml` 转绿；`permission-surface.spec.mjs` 证 Host `workspace-write` 4 条断言保持全绿；`client-load.entry.mjs` 证 `COCKPIT_HOST_OVERRIDE_SELECTORS` 全量命中且设置仅余 2 栏；
  - Slice 2：`tests/cockpit/` 新增纯函数与组件变异矩阵，覆盖 `reviewVerdict='fail'` × `{running, hitl2, delivered}` 分流、`ClaimsAuditView` `{riskCount>0, riskCount=0, manualOverride, readError}`、`useDraftPrefill` 全屏必退回填、`ProtocolCard` 五态坏输入；
  - Slice 3：`tests/cockpit/client/` 覆盖「单次跨幕自动全屏 + 用户手动退回后不再强拉 + 窄屏/HITL 让路」、「`DefaultsButton` 纯自动隐身 vs 设值/错误必显性」、「`Primary+Shift+G` 与 `@W3.1` 跳态势台推理脉络」。

---

## 验收标准

按 [验收设计](../../methods/validation-design.md) 分片定义可观察行为、反例与证据 owner（决策 C/D 按用户拍板分支执行）：

| # | 切片 | 行为 | 类别 | 输入/互补态与负例 | 过关信号与证据 Owner | 人工判断 |
|---|---|---|---|---|---|---|
| **A1** | S1 | 18–19 项工程面通过 Loader 关闭（含 3 条 P0 护栏 + 决策 D 分支），`ui-chat` 设为 `compact`，Host 引擎完好 | 编排 | 先扩 `SURFACE_HIDDEN` 未改 patch 必红；验证 Host `tool-goal`/`tool-skill`/`workspace-write` 与 `SURFACE_REQUIRED` 4 项均未被误删 | [bundle-composition.vendor.spec.mjs](../../../tests/vendor/bundle-composition.vendor.spec.mjs)（先红后绿）+ [permission-surface.spec.mjs](../../../tests/pack/contract/permission-surface.spec.mjs) + [preset.e2e.mjs](../../../checks/smoke/preset.e2e.mjs) 全绿 | 无 |
| **A2** | S1 | 设置弹窗收口为「通用设置 + 模型」双栏；通用设置工程项（及决策 C1 下的 `ContextMeter`）隐藏且活 DOM 命中非零 | 编排 / 确定性 | 互补：决策 C2 时不加 `ContextMeter` 规则；负例：选择器拼错或上游 DOM 变动时 `COCKPIT_HOST_OVERRIDE_SELECTORS` 活 DOM 检查必红 | [client-load.entry.mjs](../../../checks/smoke/client-load.entry.mjs) 真浏览器巡检（设置仅 2 栏、无 `GoalBar`/权限下拉/8 个英文 `/skill`、覆盖选择器命中率 >0） | 实机视觉复核 |
| **A3** | S2 | Act 2A→2B 诚实蓝图：2A 不造伪联动，2B 读盘渲染 3 句高管承诺与中文调研支线 | 确定性 | 负例：`protocol.json`/`plan.md`/`topics.md` 为 `absent`/`unreadable`/`empty`/`invalid` 五态均显性降级，不伪造空蓝图 | `tests/cockpit/client/research-status/` 扩展单测（先红后绿）+ `client-load.entry.mjs` 磁盘真值对账 | 文案质感走查 |
| **A4** | S2 | Act 3「一眼三看」态势台 + 推理脉络合并 + 推进期 Critic `FAIL` 自愈卡 + 断流双键自救 | 确定性 / 编排 | 互补：`reviewVerdict='fail'` 在 `running` 呈琥珀自愈卡、在 `hitl2`/终局仍显性审阅；`readiness.json` 损坏不误报自愈；`Primary+Shift+G` 与 `@W3.1` 正常直达推理脉络并高亮节点 | `tests/cockpit/client/research-status/`、`research-commands-shortcuts.spec.mjs`、`tabs-fault-matrix.spec.mjs` 全绿 | 信息密度与安心感验收 |
| **A5** | S2 | Act 4A/4B HITL2 自动直达预审 + `ClaimsAuditView` 风险前置/去裸 ID + D18 退全屏回填真输入框 + `v1→v2` 版本胶囊 | 确定性 / 编排 | 互补：`riskCount>0` 默认 `risk`、`riskCount=0` 回落 `all`、用户手切不被覆写；全屏态点击「发起 v2 补查」必先退出全屏再回填真实输入框，绝不自动发送 | `tests/cockpit/client/research-final/prefill.spec.mjs`、`final-studio-r2.spec.mjs`、`cross-panel-state-machine.spec.mjs` 全绿 | 精读与补查闭环实机验收 |
| **A6** | S3 | 空白首屏收右栏 + 官方 `sidebar.right.tab.guide` 接管 + 宽幕精读单次触发不抢主权 + 窄屏/HITL 让路 | 编排 / 确定性 | 负例：用户手动退出全屏/切页签后同停留期不强拉回；`<768px` 或 HITL 挂起时不遮原生决策卡；左栏行尾「回到原始对话」直达分屏对话 | `research-sidebar.spec.mjs`、`start-card.spec.mjs`、`research-bugs-657-679.spec.mjs` + `client-load.entry.mjs` 5 视口实检 | 空间呼吸节律实机验收 |
| **A7** | S3 | 退役 `ResearchConfigTab` 零断裂 + `DefaultsButton` 条件显性化 + Hub 二段式重组 + 全量双语人话化 | 确定性 / 编排 | 负例：`defaults` 异常态强制显性化并直达 `openHubTab('methods')`；`/research-defaults` 独立可用；zh/en 键全平衡、零未译裸 key、单文件 ≤500 行、`--dsw-alias-*` 合规 | `defaults-ui.spec.mjs`、`research-hub-panel.spec.mjs`、`client-locale.spec.mjs`、`cjk-source.test.mjs`、`i18n.spec.mjs` + `pnpm verify && pnpm test && pnpm test:vendor && pnpm typecheck && pnpm lint` 全绿 | 全链路业务验收（用户） |

---

## 关闭条件

- 用户完成决策 C、决策 D 与三切片范围拍板，并按批准切片全部通过对应 `## 验收标准`（若有切片明确延后，须同步在 [triggers.md](../../triggers.md) 登记可观察重议条件）；
- 同步更新现行合同文档 [client-ui.md](../../../docs/contracts/client-ui.md)（§2.0 出厂面白名单、相关节与 §5.2 接缝登记），并在 Slice 3 退役 `ResearchConfigTab` 时按 [notes/AGENTS.md](../../../notes/AGENTS.md) 标注对 [research-config-tab](../../../notes/implemented/feature/2026-10-12-research-config-tab.md) 的部分取代边界；
- 交付同变更落盘 `notes/implemented/feature/2026-12-06-v55-zero-confusion-native-research-ux.md`（收实际决策、已否决备选与实跑证据）并完成用户业务验收；
- 同变更将本卡归档至 [_archived/settled_issues/](README.md)，并将研究目录 [zero-confusion-native-research-ux](../research/zero-confusion-native-research-ux/README.md) 整目录归档至 `_backlog/_archived/research/`。
