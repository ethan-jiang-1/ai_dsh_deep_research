---
topic: preference-entry-and-hub
intent: V7 唯一权威架构规格（已定性）：确立两对象心智、统一 6 字段方法 Meta Format 与开题 Top-3 动态推荐、协议提交快照边界、DSH 原生三栏分工、M1–M13 契约与五条长期驾驶舱 UI/UX 铁律。
---

# V7 驾驶舱 UX、方法组织与三栏协同架构定稿

> 所属课题：[preference-entry-and-hub（已定性）](README.md) ｜ 状态与容错底座：[2026-12-15-state-data-and-fault-tolerance.md](2026-12-15-state-data-and-fault-tolerance.md)
> 交互规范原型：[prototype-v7.html](prototype-v7.html) ｜ 下游执行卡：[2026-12-15-v7-final-ux-architecture-closure.md](../../settled_issues/2026-12-15-v7-final-ux-architecture-closure.md)（`已结`）

---

## 0. 定稿总览（V7 唯一架构结论）

V7 从信息架构、方法组织与底层状态机三个维度一次收口研究驾驶舱（Research Cockpit）的完整交互体系：

1. **两对象心智（顶层概念封顶 ≤ 2）**：用户心智除当前对话外，只存在 **① 我的研究**（左栏 `进行中 / 研究报告 / 其他对话` + `研究报告` 标题旁 `全部档案 ›`）与 **② 方法与档案**（左栏顶部原生 `sidebar.panellist` 进入平铺 3 单职页签：`研究档案 | 方法库 | 开题默认`）。**8 种 `分析视角` 永久退出一级导航**，回归 2B/雷达就地解释、`/lens` 草稿指令与 `方法库` 内次级只读参考弹窗。
2. **统一 6 字段方法 Meta Format 与 HITL1 Top-3 动态召回（M13）**：面向长期 10–30 条的方法规模，内置 5 条与工作区 `method-library.md` 自建条目全面统一为 **「2 字段路由头（`- 一句话:` + `- 何时用:`）+ 4 字段执行体（`- 找来源:` / `- 怎么核实:` / `- 报告怎么写:` / `- 不承诺:`）」** 同构格式（100% 向后兼容老 4 字段条目）；协议未锁前注入紧凑 Tier 1 轻索引，HITL1 Q1 在 `QuestionComposer` 动态只呈最匹配 **Top-3** + 底部自由补充框，选中后 Tier 2 按需精读执行体；`〔默认偏好〕` 收紧为同题优先排序加权（UI 称 **`同题默认偏好`**），并**直接移除 `开题默认` 面板里的只读「方法」行**，让 `defaultsButtonState` 退役 `kind: 'method'`。
3. **协议提交快照边界 + 轻弹窗 + 全链路 `fail-loud`（M2 / M6）**：永久撤除首屏右上角 `HeroResearchOptions`；以**协议提交点（Protocol Commit）**切割生命周期——未锁协议前且输入栏活跃时（`writeSlug === null && !hitl.pending`），`DefaultsButton` 条件显性直读值摘要（`开题默认：<前2项>[ +N]`）或告警（`开题默认需检查`），点击打开原生 DSH `Modal`（`shell.overlay`，不换页、不丢草稿、跳方法库前对齐工作区守 D7）；一旦协议锁定进入推进/交付态，`DefaultsButton` 返回 `null` 且 Host `defaults/index.ts` 停注动态工作区默认，彻底隔离本场 Steer 与下场 `开题默认`。同时修补 `defaults/context.ts` 损坏配置静默返回空串的漏洞。
4. **严格对齐 DSH 0.2.2 三栏真实机制 + 全周期断续容错（M1 / M3 / M7–M12）**：在只读 `vendor/dsh/` 下尊重 `QuestionComposer` 以 `overlay: true` 隐藏 `InputBar`（无 `/` 弹窗、无通用子槽）的硬约束，HITL1 扩展信息交由自动展开的右栏（2A `InheritedBaselineCard` 承接告警/改默认/索引条数提示；2B `ProtocolCard` 表层直出方法与 `resolveRunLenses` 折算出的视角）。打通 `hitl1_plan` 识别与控制文件写盘即时防抖补扫、推进期停机/8 连败熔断熄灭假绿灯、`orphan` 半截档案一键预填续跑与控制 JSON 写后自修。
5. **用户面词表机械锁定 + 全入口同步**：全量统一「`方法与档案` / `开题默认` / `同题默认偏好` / `方法库` / `研究方法` / `分析视角` / `研究报告` / `研究档案`」，修复 `/research-defaults` 等 4 处漏盘入口，并用 L0 机械门禁永久封杀旧词回流。

---

## 1. `0.4.17` 现状证据与五条结构性根因

### 1.1 `0.4.17` 现场事实与入口-落点错位台账

![0.4.17 绿框现场截图：首屏右上偏好菜单与输入框旁胶囊](assets/2026-12-15-green-box-screenshot.png)

基于 `0.4.17` 现场截图与源码实查，旧版存在两类典型表层症状与一处词表分裂：

1. **入口-落点错位清单（8 条旧链）**：

| 旧入口 | `0.4.17` 代码动作 | 实际落点 | 结构问题 |
|---|---|---|---|
| 首屏右上 `自动托管 · 偏好 › 研究方法` | `openHubTab('methods')`（原 `HeroResearchOptions.tsx`） | 整页切入「研究工作台 › 研究打法与偏好」 | 用户带着问题来却在起跑线被要求懂「方法/偏好」，点击后首先见到「项目默认」+「方法库」+「8 视角抽屉」 |
| 首屏右上 `自动托管 · 偏好 › 分析视角` | `openHubTab('lenses')`（仅置 `lensesOpen=true`） | 同一页签，抽屉在最底且不滚动定位（[ResearchHubPanel.tsx](../../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx)） | 不可编辑的引擎内部视角被包装成首屏独立选项，且跳过去看不见 |
| 首屏右上 `自动托管 · 偏好 › 方法与归档` | `openHubTab('runs')` | 整页切入「研究工作台 › 全部研究智库」 | 标题叫方法与归档，点进去却只有档案没有方法 |
| 输入框左 `研究默认：已设 N 项` 胶囊 | `openConfig: () => openHubTab('methods')`（[apply.ts](../../../../packages/deep-research-pack/src/client/apply.ts)） | 整页替换对话进入「研究打法与偏好」 | 把轻量状态当整页路由器，改一个默认深度要离开对话、再点返回；且运行中会话仍挂着该胶囊，造成「改这次还是改下次」歧义 |
| `/research-defaults` `action:open-config` | `openHubTab('methods')`（[research-commands.ts](../../../../packages/deep-research-pack/src/client/start-and-chrome/research-commands.ts)） | 跳进「研究打法与偏好」 | 配置命令异常恢复仍跳进混合大页且找不到默认行头 |
| `StartCard` 历史提示 / 右栏菜单 / `Primary+Shift+D` | 调用 `openHub()` / `openHubTab('runs')`（[StartCard.tsx](../../../../packages/deep-research-pack/src/client/start-and-chrome/StartCard.tsx)、[ResearchTabMenuItem.tsx](../../../../packages/deep-research-pack/src/client/sidebar/ResearchTabMenuItem.tsx)、[research-shortcuts.ts](../../../../packages/deep-research-pack/src/client/start-and-chrome/research-shortcuts.ts)） | 打开 `研究工作台 › 全部研究智库` | 入口、菜单与快捷键文案残留旧命名，与左栏新模型未对齐 |
| 左栏 `方法与归档`（`sidebar.panellist`） | `selectPanel`（[ResearchSidebarShell.tsx](../../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarShell.tsx) L394–L439） | 位于顶部「新研究」正下方，默认进档案页签 | 把报告归档与方法默认混合命名，而左栏「研究报告」分组旁反而缺少直达全量档案的出口 |
| `DefaultsPanel` 第一行「方法」 | 只读文案 + `去方法库修改 ›`（[DefaultsPanel.tsx](../../../../packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx)） | 在默认表单顶部强制显示只读方法行 | 「方法」不能在这里改却占据首行，被迫让用户再跨页去找 `〔默认偏好〕` |

2. **一物多名的词表漂移（`0.4.17` 实查）**：
   - 下一场基线：同时被称为 `研究默认`、`项目默认`、`默认偏好`、`自动托管 · 偏好`；
   - 方法资产：同时被称为 `研究方法`、`研究打法与偏好`、`方法库`、`内置打法`（[zh-cockpit.ts](../../../../packages/deep-research-pack/src/client/locales/zh-cockpit.ts) `/method` 仍写 `内置打法`）；
   - 证据面：同时被称为 `分析视角`、`研究透镜`、`透镜`（`zh-cockpit.ts` `/lens`、`LensesView.tsx`、`QualityRadar` 仍写 `透镜`）；
   - 档案与工作台：同时被称为 `方法与归档`、`研究工作台`、`全部研究智库`、`研究档案`、`研究报告`。

### 1.2 为什么历史上容易反复返工（五条结构性根因）

| # | 根因 | `0.4.17` 代码表征 | V7 根治手段 |
|---|---|---|---|
| 1 | **康威定律泄漏** | 3 份内部载体（`research-defaults.json`、`method-library.md`、`content/lenses/`）直接映射为顶层 UI 入口；`DefaultsPanel` 保留只读「方法」行；不可编辑的 8 视角占一级门面 | 顶层对象封顶 ≤ 2（`我的研究` / `方法与档案`）；`分析视角` 永久退居次级参考；从 `开题默认` 直接移除只读方法行 |
| 2 | **内置与自建方法不同构** | 内置 5 条在 [config-tables.ts](../../../../packages/deep-research-pack/src/lib/shared/config-tables.ts) 与 `question-patterns` 中有适用条件，而自建 `method-library.md` 在 [library-fold.ts](../../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts) 只有 4 字段执行体 + 全局布尔 `〔默认偏好〕`，规模增至 10–30 条后既无法按题推荐 Top-3 又易上下文膨胀 | 统一为「2 字段路由头 + 4 字段执行体」Meta Format + Tier 1 轻索引 + HITL1 Q1 按题召回 Top-3 + Tier 2 按需精读 |
| 3 | **单栏聊天心智忽略 DSH 三栏约束** | 未把 `QuestionComposer` `overlay: true` 隐藏 `InputBar`（无 `/` 弹窗、无通用子槽）与右栏自动展开纳入首要约束，极易在原型里画出真 DSH 做不到的卡片按钮或全屏重弹窗 | 在架构规则层固化 DSH 0.2.2 三栏真实边界：左栏守原生问卡，右栏自动展开承接 2A/2B 扩展信息 |
| 4 | **一维快乐路径状态假设** | 界面只认 `blank` 与 `focusPhase === 'running'`，导致 2B 计划卡误入 `hitl_other`、Stop/8 连败熔断后假绿灯 30 分钟、动态默认在压缩后串扰已锁旧场、半截 `orphan` 无续跑入口 | 建立 `Stage × Liveness × Health` 三维正交状态模型（[底座设计 §3](2026-12-15-state-data-and-fault-tolerance.md)）与协议提交快照隔离 |
| 5 | **无词表与概念门禁** | 同义旧词持续残留在 `/method` `/lens` `/hub` 描述、草稿模板与中英字典中 | 建立锁定双语词表与 L0 用户面禁词门禁，彻底阻断回流 |

---

## 2. 两对象信息架构与 DSH 原生三栏交互分工（M1–M5）

### 2.1 顶层概念收口：只留「我的研究」与「方法与档案」

```text
用户可见层（当前对话之外，仅 2 个顶层对象）
├── ① 我的研究（左栏 ResearchSidebarBrowser）
│     ├── 进行中（hitl_pending 琥珀点置顶 / running 蓝点 / paused 红点）
│     ├── 研究报告（已交付报告书架 · 标题右侧增设「全部档案 ›」直达方法与档案 › 研究档案）
│     └── 其他对话（未升格研究的普通讨论 / 终稿缺失安全降级回退）
│
└── ② 方法与档案（左栏顶部 sidebar.panellist 原生入口 / `/hub` / `Primary+Shift+D`）
      ├── 页头：Orca 方法与档案 · 工作区：<path> · [切换工作区] · [← 返回对话] · [发起新研究]
      └── 平铺三单职 SegmentedTabs（取消目录中转页，一次点击切换）：
            ├── Tab 1：研究档案（全量 drt_*：进行中 / 已交付 / 已归档 / 停放 / orphan 一键续跑）
            ├── Tab 2：方法库（两列共创台 + Method Editor 写锁 + `canLeaveMethods` 离场守卫 + 右上次级入口「8 种内置分析视角参考」）
            └── Tab 3：开题默认（纯正交 3 轴基线：深度 / 输出与读者 / 来源范围；零只读方法行；顶部温和提示「管理方法库 ›」）
```

- **彻底取消首屏目录中转页，也不设第 4 个平铺顶层页签**：打开「方法与档案」直接进入单职平铺 `SegmentedTabs`（默认或按入口参数直达对应页签），避免多余点击税。
- **8 种 `分析视角` 永久降级（不占一级导航）**：它由引擎/Lead 按题型组合且不可自定义编辑，只保留三处入口：① 2B 右栏 `ProtocolCard` 与运行/审阅期 `QualityRadar` 的就地可点击/展开口径说明；② 发题前 `/lens` A2 草稿指令；③ `方法库` 页头右上角次级只读弹窗「`8 种内置分析视角参考`」（仅提供搜索、折叠口径与非破坏性的「`复制使用提示`」，禁止再放「以此视角发起研究」覆盖或新开会话）。

### 2.2 空白首屏与协议未锁期的轻量闭环（M2 / M4 / M6）

1. **永久移除 `HeroResearchOptions`**：注销并删除 `conversation.hero.options` 槽位插件（[apply.ts](../../../../packages/deep-research-pack/src/client/apply.ts)）；空白首屏右上角完全干净，只保留工作区选择器与直接提问流。
2. **协议未锁前 `DefaultsButton` 条件门控（`writeSlug === null && !hitl.pending`）**：
   - 在空白首屏（`S0`）以及“首问发出后因断网/Stop/Key 错尚未建成 `drt_*` 且无挂起问卡”的期间，只要输入栏处于活跃可见状态，`DefaultsButton` 遵循三态可见规则：
     - **纯自动且无异常（90% 场景）**：返回 `null`，彻底隐身，起跑线上零配置噪音；
     - **已设有效开题默认（仅 3 轴）**：显示直读值摘要胶囊 `开题默认：<前2项>[ +N]`（例如 `开题默认：标准档 · 对比表`，Tooltip 展示全量），杜绝黑盒计数 `已设 N 项`；
     - **配置损坏 / 未知键 / 多默认冲突**：亮出 fail-loud 告警胶囊 `开题默认需检查`。
   - **一旦协议锁定进入运行/交付期（`S2–S6`）**：`DefaultsButton` 返回 `null` 永久退场，输入框旁绝不再出现任何下一场配置控件。
3. **原生 DSH `DefaultsModal` 换面不换页 + 跨工作区对齐（D7）**：
   - 点击首屏 `DefaultsButton`、HITL1 2A 右栏 `修改下场默认 / 就地检查` 按钮、或 `/research-defaults` 异常恢复项 `action:open-config`，统一打开挂载在 `shell.overlay` 的原生 `DefaultsModal`（通过 `contract/` 轻量状态触发，严格遵守 `client-domain-graph` 零兄弟域直调），底层与 `方法与档案 › 开题默认` 共用同一份 `DefaultsPanel` + `DefaultsStore`。
   - **D7 作用域防串台规则**：`DefaultsModal` 绑定当前会话 `sessionId` 所属工作区；弹窗内的 `管理方法库 ›` 链接跳转至 `方法与档案 › 方法库` 前，必须先同步将 `selectedWorkspacePath` 对齐为当前会话工作区。
4. **修补 Host 与 2A 异常静默漏洞（M2）**：
   - 修复 [defaults/context.ts](../../../../packages/deep-research-pack/src/defaults/context.ts)：遇到 `fatal` 损坏、`libraryReadError` 或 `parsed.warnings`（未知字段锁定写入）时，绝不返回空串 `''`，而是注入 1 行可读诊断提示给 Lead；
   - 修复 2A [InheritedBaselineCard.tsx](../../../../packages/deep-research-pack/src/client/research-status/InheritedBaselineCard.tsx)：当配置处于 `invalid` / 读取异常 / 多默认冲突态时，在自动展开的右栏渲染显性告警卡与就地拉起 `DefaultsModal` 的修复按钮。

### 2.3 DSH 0.2.2 `QuestionComposer` × 自动展开右栏真实分工（M1 / M3 / M7 / M8）

依据只读 `vendor/dsh/` 源码真实约束：
- `vendor/dsh/packages/client/ui-user-questions/src/client/index.ts` 与 `ConversationContent.tsx` 决定：**只要 `ask_user_question` 挂起，`QuestionComposer` 以 `overlay: true` 接管输入位并将正常 `InputBar` 置为 `display: none`**；
- `QuestionComposer.tsx` 每次只呈现 1 题（`1/3 → 2/3 → 3/3`），底部自由输入框为纯 `<textarea>`（**不支持 `/` 斜杠菜单**），且通用 3 选项问卡不暴露插件自定义按钮子槽；
- `presets/lead/skills/research-brief/SKILL.md` 规定 2B 计划确认卡 `question` 字段硬上限 `≤200` 字，修订走 `protocol-guide.md` 一轮制。

因此 HITL1 交互必须严格遵守以下三栏分工，绝不虚构卡内按钮或假设底部 `/` 可用：

| 阶段 | 左/中栏（DSH 原生 `QuestionComposer`） | 右栏（自动展开 `ResearchStatusTab`，零 30s 盲窗） | `/method` 与 `/lens` 合法舞台 |
|---|---|---|---|
| **发题前（`S0`）** | 正常 `InputBar` 在场，点击左下角 `+` 或输入 `/` 触发原生命令菜单 | —（空白会话未展开） | `/method`、`/lens` 模糊速选并追加指令进当前草稿（A2 语义）；`/research-defaults` 直接修改或拉起 `DefaultsModal`；`/hub` 打开「方法与档案」 |
| **开题三问 2A（`S1`）** | 一题一页呈现 Q1（Top-3 推荐研究方法）/ Q2（深度与输出）/ Q3（口径与来源）；用户点选或在底部纯文本栏微调/自然语言点名其余方法 | `InheritedBaselineCard` 承接：① 本次将继承的 `开题默认` 摘要或坏配置告警 + 就地 `DefaultsModal`；② `统一方法索引已就绪（共 N 条 · 已按本题在左卡推荐前 3 项）` | 问卡在场时 `InputBar` 已隐藏；用户在 Q1 自由文本框用自然语言点名任意库条目或补规矩 |
| **计划确认 2B（`S1`）** | Lead 同轮正文输出 `≤6` 行方法骨架回读 + `QuestionComposer`（结构化 `id: "hitl1_plan"`）呈现 `≤200` 字瘦卡，选项固定为「按计划开跑 / 修订计划 / 放弃」（一轮制修订） | M7 防抖即时补扫写盘控制文件后，`ProtocolCard` 立即在表层直出「研究方法（含库条目/内置标记）」与由 `resolveRunLenses` 从 `topics.md`/`question.md` 安全折算的「分析视角（可点/悬停就地看核实口径与盲区）」及调研支线 | 在问卡底部补充框用自然语言一轮制修订方法、视角或范围后直接开工（绝不增加第三道 HITL） |

---

## 3. 统一 6 字段方法 Meta Format 与两级渐进披露 Top-3 推荐（M13，面向 10–30 条规模）

### 3.1 问题定位：为什么必须在 V7 统一内置与自建方法

在用户“长期十来条、顶多几十条（约 10–30 条）”的方法规模下，`0.4.17` 把方法拆成两套不同构模型会带来两个硬伤：
1. **召回断裂**：包内 5 条内置方法有 `config-tables.ts` + `question-patterns` 判型规则，而工作区 `method-library.md` 只有四字段执行体 + 全局唯一布尔标记 `〔默认偏好〕`。条目增长后，既不可能每场把 30 条千字规范塞进开题上下文，也不能靠 `〔默认偏好〕` 无视题型硬推同一条；
2. **面板割裂**：`DefaultsPanel` 顶部留着只读的「方法」行却不能切换，因为方法默认寄居在 `method-library.md` 而非 `research-defaults.json`。

### 3.2 统一 6 字段 Meta Format（2 字段路由头 + 4 字段执行体，零破坏兼容老条目）

无论内置 5 条还是工作区 `method-library.md` 长出来的自建方法，在逻辑模型与写盘格式上统一为 **6 字段同构结构**：

```markdown
## 竞品定价口径（2026-12-10，源自 对话）〔默认偏好〕
- 一句话: 把多款竞品的公开价格、档位权益与隐性加价放到同一口径下横向比对。
- 何时用: 当题面涉及 2 个以上产品/供应商的定价对比、选型性价比或隐性费用排查时；不用于纯技术原理对比或单一主体财报尽调。
- 找来源: 官方价目页、发布公告与渠道报价优先；评测与媒体只当线索。
- 怎么核实: 同档位、同币种、同日期对齐；关键数字至少三源互证，写清抓取时间。
- 报告怎么写: 对比表 + 口径列 + 当前截点；不可通约的档位直接留空。
- 不承诺: 不替用户选供应商；不把促销价当常驻价。
```

- **代码契约劈分（零破坏保护 `protocol.json` 与 `protocol-audit`）**：
  - 在 [library-fold.ts](../../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts) 中，`LibraryEntry.sections` **继续保持为纯 4 字段执行体**（`source` / `verify` / `report` / `limit`），从而确保 `protocol.json`（`method.fields`）与 [protocol-audit-core.ts](../../../../checks/lib/gates/protocol-audit-core.ts) 的 `library_fields_sha256` 校验保持 100% 不变；
  - 新增 `LibraryEntry.meta: { readonly summary: string | null; readonly whenToUse: string | null }` 承载 2 字段路由头（`- 一句话:` 限 `≤ 36` 字定位用途；`- 何时用:` 声明触发条件与排除边界）；
  - **100% 向后兼容存量 4 字段老条目**：老条目缺省 `- 一句话:` 时 `summary` 回退既有 `summaryOfEntry(entry)`，缺省 `- 何时用:` 时 `whenToUse` 为 `null`（标注缺失路由头但仍合法、可按名/关键词召回、不触发损坏报错）。
- **双路径写库与 Method Editor 同步演进**：
  - Host `lead_method_library_save` 与 `method_library_upsert`（[method-library-tool.ts](../../../../packages/deep-research-pack/src/method-library-tool.ts)）、`method-draft.ts` 解析/渲染、方法库两列 UI（`MethodLibraryView.tsx` / `useDraftState.ts` / `views.tsx` / `coach-prompts.ts`）以及 `presets/method-editor/skills/method-interview/SKILL.md`、`method-from-run/SKILL.md` 同步支持「2 字段路由头 + 4 字段执行体」生成与编辑（`MethodLibraryToolCard` 详情页在 4 字段方格上方独立展示 `Tier 1 · 开题路由头` 卡片）。

### 3.3 两级渐进披露、Top-3 召回与移除 `开题默认` 只读方法行

面向 10–30 条规模，无需引入向量检索，采用确定性的 **两级渐进披露**：

1. **Tier 1 · 开题统一轻索引（Pre-Commit 注入）**：
   - 将「5 条内置方法 + 工作区 `method-library.md` 自建方法」合并折算为紧凑统一索引，每条只含 `{ name, kind, summary, whenToUse, isDefault }`；按 30 条估算总长仅约 1,200–1,500 字（`< 1,000 tokens`），开题阶段全量可见、绝不漏条。
2. **HITL1 Q1 动态召回 Top-3（内置与自建同台竞争）**：
   - Lead 收到用户问题后，结合 `question-patterns` 判型对照统一索引的 `whenToUse`，只挑选最匹配的 **Top-3** 放入 HITL1 Q1 `QuestionComposer` 选项（每条直接带 `一句定位` 与来源标识 `同题默认偏好 / 本工作区 / 内置通用`）；
   - 用户直接点选或补充；若在底部纯文本栏点名 Top-3 之外的库条目或自定新规则，Lead 按 [method-library-guide.md](../../../../packages/deep-research-pack/presets/lead/skills/research-brief/references/method-library-guide.md) 诚实复核或提示库中差异，绝不假装命中。
3. **Tier 2 · 拍板后按需读体**：
   - Q1 确认选定方法后，Lead 再按需精读该条目的 4 字段执行体写入 `protocol.json`（`method.fields`）与 `question.md §研究方法`，随后锁定协议并派工。
4. **`〔默认偏好〕` 收紧与移除只读「方法」行**：
   - **`〔默认偏好〕` 降为同题排序加权**：仅当某条工作区自建方法命中当前题型且适配度相当时，凭借 `〔默认偏好〕` 优先排到 Top-3 第 1 位（UI 标签 `同题默认偏好`）；题型不匹配时绝不跨题硬塞；
   - **`开题默认`（`DefaultsPanel` / `DefaultsModal`）彻底移除只读「方法」行**：表单专注 3 条真正跨题型正交基线（`深度 / 输出形态与读者 / 信源范围`），顶部给温和引导条：`研究方法按每次问题从统一方法库自动推荐 Top-3 · 管理方法库 ›`；
   - **`defaultsButtonState` 退役 `kind: 'method'`**：[research-defaults.ts](../../../../packages/deep-research-pack/src/lib/workspace/research-defaults.ts) 中，健康的 `〔默认偏好〕` 不再在 3 轴全为 `auto` 时点亮 `开题默认` 胶囊；但 `method-library.md` 的读取错误与多 `〔默认偏好〕` 冲突仍进入 `problems` 并点亮 `kind: 'invalid'`（`开题默认需检查`）告警；
   - **2A 右栏 `InheritedBaselineCard` 克制计数**：只显示 `统一方法索引：已就绪（共 N 条 · 已按本题在左卡推荐前 3 项）`，不尝试在 30 条规模下穷举长名单。

---

## 4. 十三项核心契约总表（M1–M13）

> `M6–M12` 的底层四层数据平面、三维正交状态机（`Stage × Liveness × Health`）及 20 条三类逆境恢复走查全量定义在 [底座设计](2026-12-15-state-data-and-fault-tolerance.md)，下表与下游 Issue 保持 1:1 编号对齐。

| 编号 | 领域 | 现态缺口与实查锚点 | V7 定稿契约 |
|---|---|---|---|
| **M1** | DSH 三栏 HITL1 | 不可在通用 `QuestionComposer` 画卡内注入按钮或假设 `InputBar`/`/` 在场（`ui-user-questions` `overlay: true`，`vendor/dsh/packages/client/ui-user-questions/src/client/QuestionComposer.tsx`） | 左栏守原生 Q1–Q3（Q1 呈 Top-3 方法）+ ≤200 字计划瘦卡 + 一轮制纯文本修订；右栏 2A/2B 承接基线、索引条数与视角解释；`/method` `/lens` 归位发题前 `+` 菜单 |
| **M2** | 默认显性 + `fail-loud` | `defaults/context.ts` `fatal` 且无库默认时返 `''`；`InheritedBaselineCard` 异常返 `null`；缺无噪声的轻编辑入口 | `DefaultsButton` 仅协议未锁且非 `hitl.pending` 时条件显性（摘要或 `开题默认需检查`）→ 拉起 `shell.overlay` `DefaultsModal`；修复 `defaults/context.ts` 与 2A 右栏异常告警 |
| **M3** | 两对象 IA 与单职页签 | 首屏三项目混合菜单、混合大页（默认+方法+页底视角抽屉）、左栏报告缺全量直达链（[ResearchSidebarShell.tsx](../../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarShell.tsx)） | 删 `HeroResearchOptions`；左栏顶部保留 `sidebar.panellist`「方法与档案」→ 平铺 3 单职 `SegmentedTabs`（`研究档案 \| 方法库 \| 开题默认`）；左栏「研究报告」旁补 `全部档案 ›`；8 视角退为方法库次级弹窗 |
| **M4** | 多工作区防串台（D7） | [ResearchHubPanel.tsx](../../../../packages/deep-research-pack/src/client/research-hub/ResearchHubPanel.tsx) 依赖 `selectedWorkspacePath` 与 `activeSessionId`，对话与管理工作区可不一致 | `DefaultsModal` 严格绑定当前 `sessionId` 工作区；从弹窗跳 `方法库` 前强制对齐 `selectedWorkspacePath`；Hub 页头常驻工作区路径、切换与 `← 返回对话` |
| **M5** | 入口路由、词表与 L0 门禁 | `/research-defaults` `action:open-config` 仍调 `openHubTab('methods')`；`StartCard` / `ResearchTabMenuItem` / `research-shortcuts` / `zh-cockpit.ts` / `en-cockpit.ts` 残留旧词 | 修正 4 处漏盘调用路由；全量清扫双语词表；新增 L0 用户面禁词门禁（先红后绿）防回归；同步 19 处测试/合同锚点 |
| **M6** | 协议快照隔离 | `defaults/index.ts` 每回合按 `cwd` 动态读盘重注 `research:defaults`，运行中（尤其 0.6 压缩后）修改下场默认会串扰旧场 | 以协议提交点切分：未锁前 `DefaultsButton`（非挂起期）与 Host 注入生效；协议锁定后（`writeSlug !== null` 离开 `intake/hitl1`）客户端隐身且 Host 停注动态默认 |
| **M7** | 2B 归属与即时补扫 | [hitl-fold.ts](../../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts) 与 [research-projection.ts](../../../../packages/deep-research-pack/src/lib/events/research-projection.ts) 把 2B 计划卡误判 `hitl_other`；[useStatusFeed.ts](../../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts) 最长干等 30s 扫出 `protocol.json` | 约定结构化 `id: "hitl1_plan"`（兼容文案识别）归入 `'hitl1'`；`hitl.pending` 翻转或控制文件写 `tool/result` 完成时立即防抖补扫 |
| **M8** | 2B 视角安全折算 | [protocol.json](../../../../packages/deep-research-pack/content/templates/run/protocol.json) 无 `lenses` 字段；视角实际在 `topics.md` / `question.md` | 新增纯折算 `resolveRunLenses`（优先 `topics.md`，回退 `question.md`，`unreadable` 显性报障），驱动 2B `ProtocolCard` 表面展示与就地解释 |
| **M9** | 停机/熔断熄灭假绿灯 | [ResearchStatusTab.tsx](../../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx) `activityRunning` 未检查 `useSessionStatus` 运行布尔；[health.ts](../../../../packages/deep-research-pack/src/lib/run/health.ts) 正常 `turn/end` 擦除 `TOOL_FAILURE_CIRCUIT_OPEN` | `activityRunning` 硬绑定 `sessionRunning \|\| activeMembers.length > 0`；停机立即切「已暂停/工具熔断」自救卡 + 一键预填续接/解锁；`health.ts` 保留熔断记忆 |
| **M10** | 孤儿半截档案跨会话续跑 | [RunsView.tsx](../../../../packages/deep-research-pack/src/client/research-hub/RunsView.tsx) 对 `orphan + in_progress` 只给「复制路径」；[binding-trust.ts](../../../../packages/deep-research-pack/src/lib/run/binding-trust.ts) 挂起期无差别抑制 `read` 绑定 | `RunsView` 为未完结孤儿档案提供 **`在新会话中续跑 →`**（预填不代发）；`bindingTrust` 仅在 `kickoffSeen === true` 时抑制挂起期 `read` 绑定 |
| **M11** | 控制工件写后自修 | [guards/policy.ts](../../../../packages/deep-research-pack/src/guards/policy.ts) `inspectWrittenArtifact` 漏检 `protocol.json` 与 `review/readiness.json` | 复用同源 `decodeProtocol` 与 `parseReadinessDeclaration`，写坏控制 JSON 当步触发 `additionalContexts` 模型自修 |
| **M12** | 误操作与交付后逃生闭环 | 本场 Steer、下场默认、误删终稿、误归档与重跑之间界线与恢复提示不够显性 | 锁后 Steer 走对话与图谱节点预填，管理面专管下场；联动 `FinalAvailabilityStore` 降级、已归档恢复、重跑分诊与 `canLeaveMethods` |
| **M13** | 统一方法 Meta 与 Top-3 | 内置与自建方法不同构、缺路由头致长到 10–30 条无法按题选 Top-3；`DefaultsPanel` 首行「方法」只读 | 统一 `meta (一句话/何时用) + sections (4 字段)`；Tier 1 轻索引 → HITL1 Q1 Top-3 → Tier 2 按需读体；`〔默认偏好〕` 降为同题优先；移除只读方法行与 `defaultsButtonState` `kind: 'method'` |

---

## 5. 五条长期驾驶舱 UI/UX 铁律与锁定双语词表

### 铁律 1：顶层用户对象封顶 ≤ 2（消灭内部文件泄漏）

用户心智中除当前对话外，只存在 **`① 我的研究（左栏三段 + 全部档案 ›）`** 与 **`② 方法与档案（平铺 研究档案 | 方法库 | 开题默认）`**。禁止把 `研究偏好` 放在提问前，禁止引入多级目录中转页，禁止在 `开题默认` 保留只读「方法」行，禁止将 8 种 `分析视角` 重新升格为顶层菜单或顶层页签，禁止把默认表单、方法库与视角抽屉堆在同一滚动页。

### 铁律 2：协议提交边界 × 执行活性 × 健康态可见性矩阵（零全局常驻、零静默吞错、零假绿灯）

| 阶段 × 活性 / 健康态 | 纯自动且健康 | 有显式定制（正常） | 损坏 / 冲突 / 停机 / 熔断 |
|---|---|---|---|
| **协议未锁 & 输入活跃（`S0`）** | **0 UI 隐身** | 条件直读胶囊：`开题默认：<前2项>[ +N]` → 原生 `Modal` | **`开题默认需检查`** fail-loud 胶囊 → 原生 `Modal` 就地清除/重试 |
| **协议未锁 & 问卡挂起（`S1 · HITL1`）** | Q1 呈最匹配 Top-3；右栏 2A 提示统一索引条数 | 右栏 2A 基线卡 + 改下场默认 `Modal`；2B `ProtocolCard` 表层方法与视角 | 右栏 2A 显性红/琥珀告警卡 + Host `defaults/context.ts` 诊断行；写控制件即扫 |
| **协议已锁在线推进（`S2 · L1`）** | **0 下场默认控件**；Host 停注动态默认（快照隔离） | **0 下场默认控件**；中途调整统一走对话 Steer 或图谱节点 | Critic ≤ 3 轮 FAIL 显示温和自愈卡；`post-execute` 当步纠偏写坏工件 |
| **停机 / 熔断 / 孤儿（`S2–S5 · L3/L4/L5`）** | **立即熄灭假绿灯**；显性「已暂停 · 证据安全」+ 一键预填续接 | **0 下场默认控件**；`orphan` 档案主推 `在新会话中续跑 →` | `TOOL_FAILURE_CIRCUIT_OPEN` 保留熔断告警；人类发送预填消息即清零复位 |
| **主动进入「方法与档案」（`main`）** | 页头常驻工作区 + 切换 + `← 返回对话` | 平铺 3 单职页签，自动保存带回执；跳方法库遵守 D7 对齐 | 面板顶部红/黄横幅 + 锁写；`canLeaveMethods` 拦未保存草稿误切 |

- **换面不换页**：小体量可逆基线配置走 `shell.overlay` 原生 `Modal`；只有方法库共创与全量档案占 `main` 整页。

### 铁律 3：先核 DSH 真实三栏机制，再画原型与写代码

1. `QuestionComposer` `overlay: true` 时隐藏 `InputBar`，禁止虚构问卡内按钮或假设底部 `/` 可用；
2. `sidebar.panellist` 真实位置在左栏顶部「新研究」正下方，禁止私自画到底部；
3. 严守 `vendor/dsh/` 只读铁律、两道 HITL 上限、观察面只预填不代发（D18）与 `client-ui.md` 单向域拓扑（`locales/ + contract/` ← 9 域 ← `apply.ts`）。

### 铁律 4：锁定双语词表（一物一名，L0 门禁守卫）

| 概念 | 唯一中文 | 唯一英文 | 永久禁词（禁止出现于用户面） |
|---|---|---|---|
| 左栏 `sidebar.panellist`、`/hub` 与工作区管理面板 | `方法与档案`（头：`Orca 方法与档案`；菜单：`打开方法与档案`） | `Methods & Archive`（`Orca Methods & Archive` / `Open Methods & Archive`） | `研究工作台`、`全部研究智库`、`智库`、`研究资料`、`研究库`、`方法与归档` |
| 下一场开题 3 轴基线 | `开题默认`（头：`本项目开题默认`；异常：`开题默认需检查`） | `Kickoff defaults`（`Workspace kickoff defaults`） | `自动托管`、`研究偏好`、`项目默认`、`研究默认` |
| 方法库同题排序偏好标记 | UI：`同题默认偏好`（短 tag：`同题优先`）；文件：`〔默认偏好〕` | `Same-topic preferred` | 跨题强推「库默认」或回放全局「默认方法」 |
| 方法与方法集合 | `研究方法` / `方法库`（分段：`我的方法` · `内置方法`） | `Research method` / `Method library`（`My methods` · `Built-in methods`） | `研究打法`、`打法`、`内置打法` |
| 8 种内置证据面 | `分析视角`（短：`视角`；参考：`8 种内置分析视角参考`） | `Analysis lenses`（`Lenses`；`8 built-in analysis lenses`） | `研究透镜`、`透镜` |
| 已交付报告 vs 全量档案 | 左栏：`研究报告` + `全部档案 ›`；全量：`研究档案` | `Reports` + `All archives ›`；`Research archive` | 混淆同名 |

注：内部技术名（`lens`、`method-library.md`、`research-defaults.json`、`drt_`、canonical `config-tables.ts` 键）保持不变；UI 经投影词表取词，L0 禁词门禁扫描用户面中英文字典禁止旧词回归。

### 铁律 5：断续容错三条底线（停机不假绿 · 半截可续跑 · 误操作可逆）

1. **停机不假绿**：推进安心条与脉冲动效严格受真实 `sessionRunning || activeMembers.length > 0` 约束；
2. **半截可续跑**：压缩用 `research:run-anchor`，遗留 `orphan` 未完结档案在 `研究档案` 有一键预填续跑，`bindingTrust` 不误抑制非 `kickoff` 的恢复确认；
3. **误操作可逆**：协议前可一键清除默认、锁后本场 Steer 与下场默认物理隔离、交付后支持 `rerun-triage` / 终稿缺失安全降级 / 误归档恢复。

### 交互原型前置自检（5 条）与评审否决失败类（7 条）

- **做交互原型前 5 检**：① 三栏真实态（`sidebar.panellist` 顶部、`QuestionComposer` 互斥 `InputBar`、右栏自动展开）；② 开题默认三态（纯自动 / 已设默认 / 损坏冲突）；③ 运行活性与容错态（正常推进 / 暂停·熔断 / Critic 自愈 + 孤儿续跑）；④ 主面板退路与作用域（工作区 + 切换 + 返回对话）；⑤ 零虚构宿主槽位。
- **评审一票否决 7 类失败模式**：① 首屏设前置配置入口；② 协议已锁推进期仍留下一场默认控件或反向串扰在跑会话；③ 将 `分析视角` 放回一级导航或目录页；④ 默认文件/方法库异常静默降级为纯自动；⑤ 在 `QuestionComposer` 期间依赖 `InputBar`/`/` 或一次性倾倒全量方法；⑥ 3 行轻默认改整页跳转或塞 2×2 中转目录；⑦ 停机/熔断继续亮假绿灯或 `orphan` 无续跑出口。

---

## 6. 已否决备选方案与结论变更触发条件

### 6.1 明确否决的 4 条备选路线

| 被否决方案 | 为什么不选（供将来防复犯） |
|---|---|
| 首屏保留「研究偏好」菜单/侧层 + 全会话 `DefaultsButton` 胶囊 | 仍在起跑线前置配置阶段；且运行中挂着下一场默认胶囊无法消除「改这次还是下次」歧义 |
| 左栏进 2×2 目录页 / 设第 4 个「分析视角」顶层页签 / 计划卡画 `/method` 按钮 / 无条件删除 `DefaultsButton` | 2×2 目录平白多一跳点击；4 页签把不可编辑维度继续当顶层对象；真 DSH `QuestionComposer` 无通用子槽且隐藏 `InputBar`；无条件删胶囊会让 `defaults/context.ts` 坏配置彻底静默 |
| 在 `开题默认` 保留只读「方法」行，或让 `〔默认偏好〕` 跨题硬推 | 面板摆着不能改的行制造康威定律割裂；方法长到 10–30 条后必须按 `一句话 + 何时用` 动态召回 Top-3，不能靠单布尔位覆盖所有题型 |
| 修改 `vendor/dsh/` 给 `QuestionComposer` 注入自定义按钮或斜杠弹窗 | 违反 `vendor/dsh/` 绝对只读铁律；等价信息由自动展开右栏与发题前 `+` 菜单原生承接即可 |

### 6.2 什么观察会重新打开本定稿

1. **方法库规模日后突破百条**：可在 Tier 1 注入前新增确定性关键词/领域标签预过滤，6 字段 Meta Format 无需推翻；
2. **真机观察重度作者找不到 `8 种内置分析视角参考`**：增强 `方法库` 页头按钮对比度与 2B/雷达提示，绝不退回一级顶层页签；
3. **上游 `vendor/dsh/` 通过正式同步新增 `QuestionComposer` 扩展槽**：届时可按新原生槽位重评 HITL1 交互（不得私改 `vendor/dsh/`）。

---

- 交互规范原型：[prototype-v7.html](prototype-v7.html)
- 底层数据、三维状态与容错设计：[2026-12-15-state-data-and-fault-tolerance.md](2026-12-15-state-data-and-fault-tolerance.md)
- 已晋升下游执行卡：[2026-12-15-v7-final-ux-architecture-closure.md](../../settled_issues/2026-12-15-v7-final-ux-architecture-closure.md)（`已结`）
