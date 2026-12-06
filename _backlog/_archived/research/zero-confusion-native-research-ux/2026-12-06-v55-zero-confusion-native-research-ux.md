---
topic: V5.5 零困惑原生研究 UX：四幕式决策可信度工作室、空间韵律重构与 DSH 零误伤底座收口
intent: 回归深度研究第一性原理，完成 70% 四幕式核心体验与可信度建筑重构 + 30% DSH 引擎护栏与底座卫生盘点（含第三轮源码级诚实纠偏、逆境自愈美学、自动化编排主权边界与三切片落地路线）
---

# V5.5 零困惑原生研究 UX：从「干净的聊天工具」升维为「决策可信度工作室」

> **目标边界**：本轮仅做源码级实证推敲、第三轮反脆弱自审、UX/UI 拍板、门禁核验与交互式高保真 HTML 原型沉淀（见同目录 [prototype-target-ui.html](prototype-target-ui.html)），**不改动任何产品源码（`packages/`）、文档合同（`docs/`）、`notes/` 或 `vendor/dsh/`**。结论已显性化至活跃推进卡 [2026-12-06-v55-zero-confusion-native-research-ux.md](../../settled_issues/2026-12-06-v55-zero-confusion-native-research-ux.md)，待人类拍板后按切片落地。

---

## 一、第一性原理：深度研究不是「干净的聊天工具」，而是「决策可信度工作室」

### 1.1 为什么照搬私人助理的「隐藏清单」远远不够

清除 DSH 的工程按钮（权限开关、内部 SOP skill、开发者设置）只是**把地扫干净**。哪怕把 18 个工程开关全删光，只要还沿用「左边聊几句、右边塞着 6 个拥挤页签、报告被关在 390px 窄栏」的聊天软件默认骨架，Orca 深度研究就依然只是**一个干净一点的聊天机器人**，离真正卓越相去甚远。

**本质分界在于主角对象不同**：
- **私人助理**的对象是「持续流转的杂事对话流」——用户问一句、幕僚办一件，对话框本身就是主角；
- **Orca 深度研究**的对象是 **「高 stakes 决策的认知生产与可信度建构」**——**对话只是立项与纠偏的脚手架，活研究对象（立项蓝图 → 实时证据版图 → 可溯源决策简报）才是真正的主角**。

| 第一性原理维度 | 私人助理（杂事协理） | Orca 深度研究（认知生产工作室） | 对 V5.5 交互设计的决定性要求 |
|---|---|---|---|
| **1. 核心主角** | 连续的聊天对话流 | **活研究对象**：蓝图 → 证据矩阵 → 简报与核查清单 | 空间权重随四幕流向**研究产物**，而非恒定 60% 屏幕留给对话气泡 |
| **2. 时间形态** | 短平快秒回（数秒 ~ 1 分钟） | **四幕式脉冲节律**：对齐拍板 → **静默自主区(5–20 分钟)** → 审阅裁决 → 精读追问 | 静默自主区既要中栏不刷屏，更要右栏对正常推进与内部返工自愈都保持零恐慌预期 |
| **3. 核心焦虑** | 怕误点写坏电脑、怕幕僚工具外溢 | ① 黑箱与断流焦虑（跑到哪了？Critic 退回是不是崩了？）；② **结论可信度焦虑** | 将 `P:5 S:3` / `UNVERIFIED` / `reviewFailed` 转化为**可信度建筑、变焦穿透与自愈信任感** |
| **4. 底座与边界** | 单一封闭无菌桌；不用 `goal`；无强制回退检索 | **合法多项目研究目录**；**Host `tool-goal` 驱动续轮**；**D31 钉死 `deepseek-fallback-fetch`** | 保 `WorkspaceChip`、**保 Host `tool-goal` 禁前端 `GoalBar`**、禁会毁 D31 的网页搜索开关 |

### 1.2 真实历史演进脉络（V1 → V5.1 → V5.5）

经核查全仓 `git log`、[client-ui.md](../../../../docs/contracts/client-ui.md)（§7）与 [`notes/implemented/feature/`](../../../../notes/implemented/feature/2026-12-06-single-entry-preset-surface.md)（注：包 semver 为 `0.3.10`，[`ui-ux-invariant-defense-v3.md`](../../../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md) 中的 `v3` 指测试防线代际）：

- **V1（09-24 ~ 10-30）**：观察面四件套（状态/配置/图谱/终稿）+ 方法库三栏共创台；否决独立品牌皮肤层（[observability-gui](../../../../notes/implemented/feature/2026-09-24-observability-gui.md) · [ui-skin（已否决）](../../../../notes/rejected/feature/2026-09-24-ui-skin.md)）；
- **V2（11-01 ~ 11-24）**：产品化首屏、首次关面（`ui-trajectory`/`ui-sidebar-terminal`）、全量双语与默认中文、项目默认与五态真值化（[run-form-contract](../../../../notes/implemented/architecture/2026-10-25-run-form-contract.md) · [project-research-defaults](../../../../notes/implemented/feature/2026-11-12-project-research-defaults.md)）；
- **V3（11-26 ~ 11-27，UX 一期 `M1–M7`）**：`ResearchHubPanel`、顶栏胶囊、回合里程碑、证据卡、`ProtocolCard`、`QualityRadar`、`/` `@` 指令流（[cockpit-ux-ui-native-upgrade](../../../../notes/implemented/feature/2026-11-26-cockpit-ux-ui-native-upgrade.md)）；
- **V4（11-28 ~ 12-03，UX 二期 `R0–R4`）**：3 层焦点卡、全屏三栏精读 + 150ms 悬停溯源、Visual Brief / 16:9 演示与 HTML 导出、`OrcaHeroBrand`、再关 3 面（[cockpit-ux-v2-and-dsh-showcase](../../../../notes/implemented/feature/2026-11-28-cockpit-ux-v2-and-dsh-showcase.md)）；
- **V5（12-04 ~ 12-05，UX 三期）**：替换 `ui-sidebar` 建研究薄壳参谋台、三段式列表、报告直达简报、`StartCard` 收敛 4 卡（[manager-research-sidebar-ux](../../../../notes/implemented/feature/2026-12-04-manager-research-sidebar-ux.md)）；
- **V5.1（12-06）**：禁用 `ui-agent-preset` 落地单入口零选择器架构（[single-entry-preset-surface](../../../../notes/implemented/feature/2026-12-06-single-entry-preset-surface.md)）；
- **V5.5（本次）**：**四幕式决策可信度工作室重构 + 逆境自愈美学 + 零误伤 DSH 底座收口**。

### 1.3 V5.5 三条卓越北极星

1. **真实机制之上的空间呼吸（Honest 4-Act Spatial Choreography）**：屏幕布局随研究阶段流动，且每一个联动动作都 100% 匹配 DSH 真实数据时机与全屏几何（绝不造假交互）；
2. **可信度建筑与逆境自愈美学（Trust & Graceful Unhappy Paths）**：10 秒决策印章 → 3 分钟带分级溯源正文 → 10 秒风险前置挑刺 → 审计底稿，同时把 Critic `FAIL` 自动返工与断流停摆做成年轮级别的冷静信任感；
3. **零冗余信息架构 + 尊重主权的底座地基**：终结 6 页签混战与 4 处偏好套娃，堵死 `goal` / `sandbox` / `D31` 工程暗门，并在「自动编排」与「用户主权」之间划出清晰边界。

---

## 二、四幕式深度研究体验重构（V5.5 的 70% 核心灵魂）

### 2.1 Act 1 · 首屏专注起题与克制引导

- **现行源码实证**：[StartCard.tsx](../../../../packages/deep-research-pack/src/client/StartCard.tsx) 提供 4 张模板卡，点击仅填充文本框；空白会话右栏容易与主区争抢注意力。
- **V5.5 卓越重构**：
  - 空白新会话右栏**默认收起**，中央聚焦 Orca 品牌、克制项目目录切换（`research-workspace ▾`）与 4 张带**预期交付物微标**（全景图 + 阵营表 / 反证清单 + 边界 / 口径对齐矩阵 / 逐条核查表）的起题卡；
  - 需要速览时通过官方 `sidebar.right.tab.guide` chain 槽展开极简「3 步研究节律」；
  - 诚实声明上游边界：`placeholder.hero`（`vendor/dsh/packages/client/ui-conversation/src/client/locales.ts`）文案归属上游，不强行 DOM 篡改。

### 2.2 Act 2（2A → 2B）· 从「三问立项对齐」到「真实读盘顾问蓝图拍板」

- **第三轮源码实证与诚实纠偏（修正 v2 伪交互陷阱）**：
  - 核查 `vendor/dsh/packages/client/ui-user-questions/src/client/QuestionComposer.tsx` 与 `draft-store.ts` 确认：**用户提交 HITL1 三问前，单选草稿严密封存在 `ui-user-questions` 私有 store 中**，既不对外暴露事件也不写盘；且 `question.md`、`topics.md`、`plan.md`、`protocol.json` 要在用户**提交三问后**才由主理研究员生成并落盘（随后弹出「确认研究方案」卡）；
  - 核查现行 [ProtocolCard.tsx](../../../../packages/deep-research-pack/src/client/research-status/ProtocolCard.tsx)（`L86-189`），其把落盘后的 `protocol.json` 照搬成工程师参数表（`研究契约（protocol.json）` / `≤N 节点` / `质量门` / `允许偏离`）。
- **V5.5 诚实双子幕设计**：
  1. **Act 2A · 三问对齐（Pre-Blueprint）**：中栏原生 `QuestionComposer` 一次性问清方向、深度形态与时效核验口径；此时右栏**绝不假装实时偷窥未提交选项**——若未设项目默认则右栏安静收起，若存在生效的项目默认或方法打法，仅淡雅展示「本次将继承的研究基线」。
  2. **Act 2B · 蓝图拍板（Plan Confirmation — 真实读盘时机！）**：三问提交后，主理研究员落盘 `question.md`、`topics.md`、`plan.md`、`protocol.json` 并发起 **计划确认卡（`按计划开跑 / 修订计划 / 放弃`）**。**就在这一刻，右栏自动打开重构后的「顾问立项蓝图」**，真实读取已落盘文件渲染：
     - **3 句高管立项承诺书**：① 我们要查清什么（`question.md` 人话重述与排除范围）；② 我们怎么防偏与核验（如「正反两路并行检索 + 独立反例交叉核查」，彻底删掉 `≤24 节点 / protocol.json`）；③ 最终交付给你什么与预计耗时；
     - **可视化调研支线预览**：直接从 `plan.md` 解析将并行启动的中文子调研支线（2–4 条），让用户点击 `按计划开跑` 时拥有真正对称的知情拍板权。

### 2.3 Act 3 · 静默自主研究（5–20 分钟）与逆境自愈美学

- **现行源码实证**：
  - **中栏过噪**：`ui-chat` 未在 [cordis.patch.yml](../../../../packages/deep-research-pack/cordis.patch.yml) 覆写默认，跑在 `vendor/dsh/packages/client/ui-chat/src/chat-settings.ts` 的 `transcriptView: detailed` + `performanceUsage: detailed`，静默期刷出 40+ 行工具瀑布；
  - **右栏 6 层堆砌 + 工程密码**：[ResearchStatusTab.tsx](../../../../packages/deep-research-pack/src/client/ResearchStatusTab.tsx) 叠了 6 层卡片；[QualityRadar.tsx](../../../../packages/deep-research-pack/src/client/research-status/QualityRadar.tsx) 使用 **`P:5 S:3`**、**`A:4 B:6`** 与裸 **`T1` / `T2`** 行标题；[ResearchGraphTab.tsx](../../../../packages/deep-research-pack/src/client/ResearchGraphTab.tsx) 与状态页签平起平坐；
  - **逆境提示粗暴**：[ResearchStatusTab.tsx](../../../../packages/deep-research-pack/src/client/ResearchStatusTab.tsx) 与 [FinalToolbar.tsx](../../../../packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx) 一遇 `reviewVerdict === 'fail'` 就标 `reviewFailed` 警戒态，容易把正常的「Critic 打回重查」演成系统崩溃。
- **V5.5 卓越重构**：
  1. **中栏「静默呼吸流」**：`cordis.patch.yml` 将 `ui-chat` 声明式设为 `transcriptView: compact` + `performanceUsage: compact`，5–20 分钟只呈极简可展开过程胶囊 + 人话里程碑。
  2. **右栏降维为「一眼三看」高管态势台**（6 层压成 3 块）：
     - **第一看 · 免打扰安心条与 7 阶微轨**：置顶柔和脉冲条（预计余时 + 人话分工胶囊），明确告知「需要拍板或交付完成时自动提醒」；
     - **第二看 · 信源含金量比例条 + 真议题覆盖矩阵**：用直觉的绿/蓝/橙比例条（例：`一手官方与实测占比 72%`）替代 `P:5 S:3 A:4 B:6`；矩阵左侧直接显示**中文议题短名**，点击数字就地展开摘录，悬停 `0` 格用人话指出盲区；
     - **第三看 · 内置「进度与覆盖 ↔ 推理脉络」切换**：把原独立 `ResearchGraphTab` 收拢为态势台内切换，点击任一逻辑分支即可一键 **`针对此路追问 / 纠偏`**（`inputActions.insertText` 预填至真实输入框）。
  3. **逆境与自愈美学（Unhappy Paths）**：
     - **Critic `FAIL` 严谨自愈态**：自主推进期内若 `reviewVerdict === 'fail'` 且未挂起 HITL2，态势台绝不亮红字报错，而是转为**琥珀色「严谨自愈中」安心卡**——*「独立反例核查发现 2 处证据缺口，团队正在自动补搜一手源并复验，完成后将交付更高可信度版本，无需你介入」*，把内部质量回环直接转化为可信度资产；
     - **记录流暂默 / 停摆冷静自救态**：当命中 `streamFailure.dead` 或 `stalledBanner` 时，首句先稳住预期（*「中断前已落盘的所有证据与草稿全部安全」*），只给两个确定性动作：**`重新同步进度`**（复用 `retry`）+ **`向主理研究员询问进展 →`**（预填状态核对指令至真实输入框）。

### 2.4 Act 4（4A → 4B）· 同屏审阅裁决（HITL2）与宽幕精读闭环

- **第三轮源码实证与诚实纠偏（修正 v2 全屏假输入框陷阱）**：
  - 核查 `vendor/dsh/packages/client/ui-layout` 与 `vendor/dsh/packages/client/ui-sidebar-right` 确认：右栏进入 `fullscreen` 时**整体覆罩主对话列**，DSH 原生 `InputBar` 位于底层并不可见；且 [client-ui.md](../../../../docs/contracts/client-ui.md) D18 铁律规定观察面严格只读——[ResearchFinalTab.tsx](../../../../packages/deep-research-pack/src/client/ResearchFinalTab.tsx) 通过 `useDraftPrefill` + `BUG-654` 退出全屏守卫，先把报告切回分屏让左侧真实原生输入框现身，再追加预填草稿并交由用户确认发送。
  - 同步核查 [ClaimsAuditView.tsx](../../../../packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx)：当前 `useState('all')` 默认铺出全部已支持条目，卡片首行裸露 `row.claimId`（如 `C01`）与原始路径 `evidence/ev_03...md`，且缺乏单条风险直连追问入口。
- **V5.5 卓越重构**：
  1. **4A · HITL2 审阅即决策同屏闭环**：HITL2 待审阅且终稿就绪时，右栏自动直达终稿预审并附顶部**「独立核查背书带」**（例：`17/18 条核心结论已多源证实 · 1 项待核已前置`），中栏同步收拢为清晰的 3 选 1 裁决卡（`定稿交付` / `针对缺口补研究` / `只改表述`），一屏零跳转完成拍板。
  2. **4B · 宽幕精读与诚实回填闭环**：
     - **两种诚实阅读几何**：由左栏「研究报告」或 Hub 点开已交付报告时，宽视口下默认自动 `toggleFullscreen` 进入 **3 栏宽幕精读（左 Sticky 目录 | 中 66ch 精读正文 | 右 证据/核查对照栏）**；顶部常驻轻巧 **`← 返回对话分屏`**，分屏态时左侧真实原生对话与真实输入框自然伴随（**全屏态绝不伪造第二套原生输入框**）；
     - **四层可信度变焦 + `v1 → v2` 版本演进**：`10 秒决策简报`（顶部可信度印章 + 常识迷思 vs 实证真相 + 翻转开关 + 16:9 演示）→ `3 分钟深度正文`（分级溯源胶囊 + 150ms 悬停浮卡 + 点击固定右对照栏）→ `10 秒挑刺（风险与核查）` → `审计底稿`。当 `versions >= 2` 时，工具栏亮出 **`v2 · 已针对缺口补查更新`** 版本胶囊，支持一键对照 `v1`；
     - **`ClaimsAuditView` 三项直觉打磨**：① 当 `riskCount > 0` 时默认激活 `risk` 筛选（风险前置）；② 卡片表层隐去裸 `C01` 与文件路径，改为人话结论短题，真实 ID/路径保留在悬停提示与审计底稿；③ 每条风险卡配 **`针对此缺口发起 v2 补查 →`**，点击即真实触发 **`BUG-654` 退出全屏 → 回填真实原生输入框 → 自动聚焦**，等待用户拍板发出。

---

## 三、全局信息架构重塑与编排主权边界

### 3.1 右栏页签大减法（6 页签 → 1 个当下主角 + 按需钻取）

| 现行右栏页签（[src/client/index.ts](../../../../packages/deep-research-pack/src/client/index.ts)） | V5.5 归宿与理由 |
|---|---|
| `研究配置`（`ResearchConfigTab.tsx`） | **彻底退役**：全局偏好不占单场研究右栏，终结四重偏好套娃 |
| `研究图谱`（`ResearchGraphTab.tsx`） | **合并收拢**：并入「研究进度」态势台内的「进度与覆盖 ↔ 推理脉络」视图切换 |
| `空态指南针`（`GuideBody.tsx`） | **官方槽接管**：通过 DSH 官方 `sidebar.right.tab.guide` 接管新会话速览 |
| `文件树`（`ui-sidebar-files`） | **降级兜底**：保留注册满足 `SURFACE_REQUIRED`，作为空态底部的原始档案只读出口 |
| `研究进度` / `终稿` / `证据卡` | **阶段唯一主角**：2B/推进期突出「研究进度」，审阅/交付期直达「终稿」，点依据才按需打开「证据卡」 |

### 3.2 左栏（研究书房）与全局智库（`ResearchHubPanel`）正交重组

1. **左栏 = 每日研究书房**：只留进行中课题 + 研究报告书架 + 折叠「其他对话」；
2. **全局中心 = 「智库与打法」二段式**：`全部研究智库`（跨工作区搜索、`v1→v2` 演化、归档）与 `研究打法与偏好`（顶部 3 行轻量偏好 + 开箱即用打法卡片；重型三栏共创台默认折叠，仅在点击「＋ 新建 / 从好报告沉淀模板」时展开；8 条分析视角退居折叠参考抽屉）；
3. **`DefaultsButton` 条件显性化**：遵循 [2026-12-04 侧栏 Note](../../../../notes/implemented/feature/2026-12-04-manager-research-sidebar-ux.md) 决定——纯自动无异常时静默隐身，设过项目默认或遇到异常时立即亮出胶囊直达偏好。

### 3.3 「自动化编排 vs 用户主权」4 条铁律与退役路由闭环

1. **铁律 1 · 单次跨幕跃迁，不抢用户手动操控**：自动切页签（2B 打开蓝图、HITL2 直达预审终稿）或自动全屏（左栏点开已交付报告）仅在「跨幕事件触发当次」生效；只要用户手动切换过页签、退出全屏或拖拽栏宽，同一停留期内绝不强制拉回。
2. **铁律 2 · 窄屏与决策卡让路（复用 `BUG-673`）**：当 HITL1 或 HITL2 人工决策卡处于挂起状态且视口无法安全同屏时，自动退出右栏全屏或在中/右顶部挂出直达按钮，绝不遮挡原生决策卡。
3. **铁律 3 · 左栏「研究报告」双意图分流**：行主点击默认直达宽幕精读；行尾菜单保留「回到原始对话」，兼顾纯阅读派与长程多轮对比派。
4. **铁律 4 · 退役 `ResearchConfigTab` 零断裂路由**：实证 [research-commands.ts](../../../../packages/deep-research-pack/src/client/research-commands.ts) 确认 `/research-defaults` 为独立 `popupSelect` 指令，与 `ResearchConfigTab` 无耦合；[DefaultsButton.tsx](../../../../packages/deep-research-pack/src/client/defaults/DefaultsButton.tsx) 的 `openConfig` 回调改为直接调用既有 `openHubTab('methods')`，100% 保证异常配置告警点击直达可修面板。

---

## 四、必要地基：DSH 原生底座净化、引擎护栏与诚实边界（30%）

为支撑上述四幕体验安全落地，经逐行核对 [cordis.patch.yml](../../../../packages/deep-research-pack/cordis.patch.yml) 与 `vendor/dsh/packages/bundle/web-app/cordis.patch.yml`，必须同步落地以下 DSH 底座护栏（均零改动 `vendor/dsh/`）：

### 4.1 三条 P0 引擎/底座护栏

| # | 暴露面 | 致命后果 | 一手源码精确锚点 | V5.5 处置 |
|---|---|---|---|---|
| **G1** | **输入框上方 `GoalBar`（`ui-goal`）** | Lead 依赖 Host `tool-goal` 续轮，但 [lead.patch.yml](../../../../packages/deep-research-pack/presets/lead.patch.yml) 禁止无人工回合 `pause/resume`。点 `GoalBar` 暂停/清除直接触发 `GOAL_TOOL_RESUME_PAUSED` 破坏状态机 | `vendor/dsh/packages/client/ui-goal/src/client/GoalBar.tsx` · `vendor/dsh/packages/client/ui-goal/src/client/index.ts` | **保 Host `tool-goal`，Loader 禁用 `ui-goal`** |
| **G2** | **设置 → 内置插件 → `网页搜索`**（`ui-settings-web-search`） | 本包 D31 钉死 `fetchProvider: deepseek-fallback-fetch`；而该开关硬编码只写 `deepseek-fetch-api` 或 `http`，保存即静默永久摧毁 D31 回退链 | `vendor/dsh/packages/client/ui-settings-web-search/src/client/web-search-card-controller.ts` · [cordis.patch.yml](../../../../packages/deep-research-pack/cordis.patch.yml) | **Loader 禁用 `ui-settings-web-search`** |
| **G3** | **输入框 `工作区内修改 ▾`**（`ui-permission`） | 研究产物需持续写盘至 `drt_<slug>/`；用户误选 `仅可查看` 即瘫痪写盘 | `vendor/dsh/packages/client/ui-permission-presets/src/client/index.ts` · [cordis.patch.yml](../../../../packages/deep-research-pack/cordis.patch.yml) | **保 Host `workspace-write`，禁用 `ui-permission`** |

### 4.2 Loader 声明式补关清单（18–19 项）与设置弹窗收口

实查全部候选包 `export const inject` 与 `ctx.provide(...)` 后，确认以下插件均**零下游 client service 强依赖**：
- **主画布与命令净化（10–11 项）**：`ui-permission`、`ui-goal`、`ui-skill`（隐藏 `/` 中 8 个 Lead 内部英文 SOP skill，Host `tool-skill` 照常运行）、`ui-plan`、`ui-cordis`、`ui-jobs`、`ui-workflow-run`、`session-log-download`（去 `/export`）、`command-feedback` + `ui-message-feedback`（实查全仓无其他包注入 `feedbackUi`，去 `/feedback`）；`+` / `/` 仅留 **`添加文件(/file)`、`研究方法(/method)`、`分析视角(/lens)`、`研究默认值(/research-defaults)`、`切换模型(/model)`**。
- **开发者设置全家桶（8 项）**：`ui-settings-plugins`、`ui-settings-plugin-inventory`、`ui-settings-shell`、`ui-settings-agent-loop`、`ui-settings-subagent`、`ui-settings-web-search`、`ui-shortcuts`（**保留底层 `shortcuts` 服务**）、`ui-settings-session-log`。
- **通用设置残余两项语义隐藏（[styles.ts](../../../../packages/deep-research-pack/src/client/styles.ts)）**：用 `[data-slot="settings.action"]` 隐藏 `打开配置文件`，用 `:has([aria-label="显示代码工作视图"], [aria-label="Show coding view"])` 隐藏名不副实且会把 30 份证据文件当代码 Diff 展出的 `显示代码工作视图`（`vendor/dsh/packages/client/ui-settings-general/src/client/SettingsRoot.tsx` · `locales.ts`），并纳入 `COCKPIT_HOST_OVERRIDE_SELECTORS` 活 DOM 守卫。设置弹窗最终收口为纯净 **「通用设置 + 模型」** 双栏。

### 4.3 表层人话化分层对照表（表层零工程词，审计层完整留存）

| 原表层工程词（[zh.ts](../../../../packages/deep-research-pack/src/client/locales/zh.ts) / [zh-cockpit.ts](../../../../packages/deep-research-pack/src/client/locales/zh-cockpit.ts) / [zh-fold.ts](../../../../packages/deep-research-pack/src/client/locales/zh-fold.ts)） | V5.5 表层人话（中栏 / 蓝图 / 态势台 / 简报 / 智库） | 保留原词的深层审计位置 |
|---|---|---|
| `Lead` / `worker` / `子代理` | **主理研究员 / 分路调研员** | `presets/*.patch.yml` & 调试日志 |
| `HITL1` / `HITL2` / `立项确认` / `交付审阅` | **确认研究方案** / **终稿等你审阅** | `question.md §Decisions` |
| `研究契约（protocol.json）` / `≤24 节点` | **立项承诺与研究蓝图** | `蓝图详情展开态` |
| `P:5 S:3` / `A:4 B:6` / `Topic × Lens 雷达` / `T1` | **信源含金量比例条** + **议题覆盖矩阵（中文议题名）** | `证据卡` 元数据面板 |
| `review.md` / `claims.json` / `UNVERIFIED` / `C01` | **独立交叉核查** / **逐条核查** / **尚待核实** | `审计底稿` / `核查清单悬停提示` |
| `Run 档案` / `drt_<slug>` / `方法库` / `研究透镜` | **全部研究智库** / **研究打法与偏好** / **审视视角参考** | `审计底稿` 页眉与复制路径 |
| `审查未过`（推进期自动返工态） | **严谨自愈中（自动补搜复验）** | `review/readiness.json` |

### 4.4 上游不可改边界与 2 处人类微决策（诚实声明）

- **上游不可改边界（严守不改 `vendor/dsh/`、不篡改他包字典）**：
  1. `placeholder.hero`（`vendor/dsh/packages/client/ui-conversation/src/client/locales.ts` 的 *“描述你想要构建的内容…”*）诚实保留，登记上游开放配置需求；
  2. `ui-reference`（`vendor/dsh/packages/client/ui-reference/src/client/index.ts`）在 `@` 菜单拉出底层子代理会话属上游行为，诚实保留边界；
  3. `ModelSelect`（`vendor/dsh/packages/client/ui-model-selection/src/client/ModelSelect.tsx`）原生两级菜单保留作模型切换唯一入口，明确区分「模型思考力度」与「研究深度」。
- **待人类最终拍板的 2 处微决策**：
  - **决策 C（输入框下方 `ContextMeter` 百分比圆环）**：**C1（推荐）** 经 `styles.ts` 语义隐藏并入 `COCKPIT_HOST_OVERRIDE_SELECTORS` 活 DOM 守卫（消除 Token 焦虑）；或 **C2** 严守最小 CSS 补丁面暂留等待上游开关。
  - **决策 D（会话顶栏 `ui-open-in-app`「在 VS Code 打开」）**：**D1（推荐）** 禁用以保持顶栏极致清爽；或 **D2** 保留方便极客直跳本地文件夹。

---

## 五、全景跃迁、门禁核验与第三轮源码自审纠偏录

### 5.1 Before（V5.1）vs After（V5.5 卓越态）全景 9 维跃迁对照

| 维度 | V5.1 现状 | V5.5 卓越目标态 |
|---|---|---|
| **1. 空间流转** | 固定「左栏 + 60% 聊天 + 390px 右栏」 | **真实机制四幕呼吸**：起题收右栏 → 2A 基线/2B 蓝图 → 推进态势台 → 审阅直达预审 → 交付宽幕精读（单次触发不抢主权） |
| **2. 立项体验** | 3 问填表 + `protocol.json` 参数表 | **2A 三问对齐（诚实基线）→ 2B 计划确认（真实读盘 3 句承诺 + 中文调研支线）** |
| **3. 静默与逆境** | 中栏 `detailed` 40+ 行瀑布；Critic 返工亮红报警 | 中栏 `compact` 呼吸流；右栏「一眼三看」态势台 + **Critic 缺口自动补搜「严谨自愈卡」** + 断流双键自救 |
| **4. 审阅与交付** | HITL2 跳 4 处；390px 窄栏；风险沉底 | 同屏审阅拍板；宽幕精读（无假全屏输入框）+ 四层变焦 + `v1→v2` 演进 + **风险前置点选退出全屏回填真输入框** |
| **5. 右栏页签** | 6 个平铺页签（含重复「研究配置」与冷指南针） | **1 个当下主角** + 官方 `sidebar.right.tab.guide` 接管 + 文件树次级兜底 |
| **6. 偏好与智库** | 4 处偏好套娃；`DefaultsButton` 常驻喧哗 | **左栏书房 × 全局二段式「智库与打法」** 正交；`DefaultsButton` 纯自动静默、设值/异常直达 `openHubTab('methods')` |
| **7. 引擎护栏** | `GoalBar` 可击穿状态机；`网页搜索` 可毁 D31；`仅可查看` 可瘫痪写盘 | 3 条 P0 暗门全部闭合，底层自主引擎 100% 完好 |
| **8. `+` / `/` 与设置** | 16+ 杂烩（8 个英文 `/skill`）；5–6 个开发者设置 Tab | **5 条纯人话研究命令**；**「通用设置 + 模型」消费级双栏** |
| **9. 术语层级** | 表层 15+ 处工程代号与缩写（`C01` / `T1` / `P:5`） | 表层 **100% 业务人话**，专业溯源完整保留在「审计底稿」与悬停提示 |

### 5.2 本仓门禁与历史 ADR 合规核验

1. **只读铁律**：零修改 `vendor/dsh/` 任何文件。
2. **组合白名单守卫**：[bundle-composition.vendor.spec.mjs](../../../../tests/vendor/bundle-composition.vendor.spec.mjs) 的 `SURFACE_HIDDEN` 须同步新增本次禁用行并与 [client-ui.md](../../../../docs/contracts/client-ui.md#cockpit-surface) 对齐；`SURFACE_REQUIRED` 4 项（`ui-chat`、`ui-conversation`、`ui-sidebar-right`、`ui-sidebar-files`）完整保留。
3. **权限与令牌/双语/文件上限**：[permission-surface.spec.mjs](../../../../tests/pack/contract/permission-surface.spec.mjs) 4 条断言 100% 维持绿灯；[b-pack-tokens.mjs](../../../../checks/verify/gates/b-pack-tokens.mjs)（严格 `--dsw-alias-*`）、`client-keys`、`client-effect-wrap`、`client-file-size`（≤500 行）、`cjk-source`（zh/en 同步）全面合规；新增宿主样式隐藏规则均通过 `COCKPIT_HOST_OVERRIDE_SELECTORS` 接受 [client-load.entry.mjs](../../../../checks/smoke/client-load.entry.mjs) 活 DOM 实检。
4. **历史 ADR 核验**：严守 [ui-skin（已否决）](../../../../notes/rejected/feature/2026-09-24-ui-skin.md)（全用 DSH 原生明暗主题）、[manager-research-sidebar-ux](../../../../notes/implemented/feature/2026-12-04-manager-research-sidebar-ux.md)（保留 `DefaultsButton` 异常告警职责与可读性）、[single-entry-preset-surface](../../../../notes/implemented/feature/2026-12-06-single-entry-preset-surface.md)（零选择器架构不变）。

### 5.3 第三轮源码自审纠偏录（Honesty Audit）

| 原草案盲点 | 一手源码核查事实 | V5.5 最终纠偏方案 |
|---|---|---|
| **陷阱 A · Act 2 伪实时联动** | `vendor/dsh/packages/client/ui-user-questions/src/client/draft-store.ts` 私有隔离未提交勾选；`protocol.json`/`plan.md` 提交后才生成 | 诚实拆成 **2A（三问对齐，右栏仅示基线）→ 2B（计划确认卡，右栏真实读盘展开顾问蓝图）** |
| **陷阱 B · Act 4B 全屏内嵌假输入框** | `vendor/dsh/packages/client/ui-layout` 全屏右栏覆罩主对话列；D18 禁止观察面越权直发（见 [ResearchFinalTab.tsx](../../../../packages/deep-research-pack/src/client/ResearchFinalTab.tsx) `BUG-654`） | 全屏态移除假输入框；所有「补查/追问」按钮均**退出全屏回归分屏态 + 回填真实原生输入框 + 聚焦** |
| **陷阱 C · Critic 返工报警感** | 推进期 Critic `FAIL` 属正常自我纠偏，现行 `reviewFailed` 文案在推进期易引发误判焦虑 | 推进期 `reviewVerdict === 'fail'` 转渲染**琥珀色「严谨自愈中」安心卡**，说明团队正自动补搜复验 |
| **陷阱 D · 核查清单未前置风险且裸露 ID** | [ClaimsAuditView.tsx](../../../../packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx) 默认 `useState('all')` 并裸露 `row.claimId` 与 `evidence/...md` | 改为 `riskCount > 0` 默认先看 `risk`，隐藏表层 `C01`/裸路径并新增一键补查回调 |

---

## 六、渐进式三切片落地路线图 & 「什么会改变结论」

### 6.1 建议三切片落地节奏（已立卡推进：[2026-12-06-v55-zero-confusion-native-research-ux.md](../../settled_issues/2026-12-06-v55-zero-confusion-native-research-ux.md)）

- **Slice 1 · 底座卫生与静默期降噪地基**：
  - `cordis.patch.yml` 补全禁用白名单 + `ui-chat` 声明式设为 `compact`；
  - `styles.ts` 隐藏通用设置工程项（及决策 C1 的 `ContextMeter`）并登记 `COCKPIT_HOST_OVERRIDE_SELECTORS`；
  - 同步 `bundle-composition.vendor.spec.mjs`、`client-ui.md` 与 `client-load.entry.mjs`，跑通全量 `pnpm verify && pnpm test && pnpm test:vendor`。
- **Slice 2 · 四幕核心体验、逆境自愈与可信度闭环**：
  - `ProtocolCard` 升级为 2B 计划确认真实读盘顾问蓝图（3 句立项承诺 + 中文调研支线）；
  - `ResearchStatusTab` 降维「一眼三看」态势台 + Critic `FAIL` 严谨自愈安心卡 + 断流/停摆双键自救；
  - HITL2 自动直达预审终稿 + 独立核查背书带；`ClaimsAuditView` 默认风险前置、隐藏表层工程编号并接入 `useDraftPrefill`（`BUG-654` 退全屏回填真输入框）与 `v1→v2` 版本演进可见性。
- **Slice 3 · 空间韵律（主权护栏）、智库重组与全量人话化**：
  - 左栏/Hub 点击已交付报告自动宽幕精读（单次触发不抢主权 + `BUG-673` 窄屏/HITL 让路 + 行尾「回到原始对话」分流）；
  - 官方 `sidebar.right.tab.guide` 接管空态；退役 `ResearchConfigTab`、`DefaultsButton` 条件显性并改路由至 `openHubTab('methods')`；
  - Hub 重组为「全部研究智库 + 研究打法与偏好」二段式渐进披露；全量表层双语人话化与 5 视口验收。

### 6.2 「什么会改变结论」（重启 / 撤回条件）

| 触发事件 | 方案调整方向 |
|---|---|
| 上游 `ui-user-questions` 未来公开实时草稿事件且支持无落盘前置预览 | 可把 2B 蓝图的部分预期参数前移至 2A，仍保留 2B 真实落盘确权。 |
| 上游 `ui-conversation` 开放 `placeholder.hero` 与 `ContextMeter` 配置开关 | 移除边界登记或对应 `styles.ts` 规则，迁回官方配置。 |
| 上游 `ui-reference` 支持按 origin 过滤 `subagent` 子会话 | 配置关闭 `@` 菜单中的底层子代理会话混排。 |
| 实机发现用户高频从已交付报告切回多轮对比而非先精读 | 在「研究报告」行强化「阅读简报（默认宽幕）」与「回原始对话」并列入口。 |
