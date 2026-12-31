---
topic: non-dsh-ux-polish
intent: 梳理不熟悉 DSH 的用户在实机体验 Sousa 深度研究时的 UX 困惑点（右栏开始引导页、会话面板及上游残留 UI 噪音），给出源码依据、备选方案与待拍板决策清单
---

# 面向非 DSH 用户的 UX 细节打磨推敲（2026-12-31）

## 1. 背景与观察起点

随着 Sousa 深度研究整体主流程、侧栏与工作台信息架构成型（参见 [docs/contracts/client-ui.md](../../../../docs/contracts/client-ui.md)），走查重心从“功能跑通与大架构腾挪”进入**面向不熟悉 DSH 用户的 UX 细节打磨**阶段。

2026-12-31 实机运行走查直接暴露出两处高频困惑点，并顺藤摸瓜排查出若干 DSH 0.3.0 上游默认开启、但对纯研究用户属于工程噪音的 UI 入口。

---

## 2. 议题一：右栏 `🧭 开始` 引导页（`ResearchGuideTab`）如何变得更聪明？

### 2.1 现象与源码根因

用户打开右栏时，经常看到顶部标签为 `🧭 开始`、正文为一张静态三步教学卡（「研究导航 · 一场深度研究的三步节奏：直接在左侧对话提出研究问题即可……」+「查看当前研究进度」按钮 +「查看底层研究文件（原始档案）」链接）。

对照真实源码，根因有两层：

1. **为什么会自动落进 `🧭 开始`**：
   - 上游 `vendor/dsh/packages/client/ui-sidebar-right/src/client/contract/seed.ts` 的 `defaultSeed(tabs)` 规定：只有当 `tabs.guide().length === 1` 时，空白右栏才直接 seed 为该唯一页签；**当 guide 入口 ≥ 2 时，一律 seed 为 `GUIDE_KIND`（`🧭 开始`）**。
   - 当前 profile 注册了 **2 个** guide 入口：本包的 `research-status`（[apply.ts](../../../../packages/deep-research-pack/src/client/apply.ts)）与上游的 `ui-sidebar-files`（`vendor/dsh/packages/client/ui-sidebar-files/src/client/definition.tsx`）。因此空白右栏、关闭最后一个页签、或点击 `+` 时，都会先掉进 `🧭 开始`。
2. **为什么现有卡片令人困惑**：
   - [ResearchGuideTab.tsx](../../../../packages/deep-research-pack/src/client/research-status/internal/ResearchGuideTab.tsx) 目前是**完全静态、无上下文感知**的：它只读 `useTabInfo()` 与 `t`，不看当前会话的 `researchRun` 态势或终稿可用性。
   - 导致三种出戏场景：
     - **已交付报告的会话**：右栏仍教用户“去左侧提问，立项后这里会展示简报”；
     - **正在研究 / 等待 HITL 拍板的会话**：必须先手动点一次「查看当前研究进度」才能看到真实状态；
     - **全新空白会话**：左侧 `StartCard` 已经承接了起题引导，右栏再背一遍“三步节奏”显得重复且机械。

### 2.2 可选方案对比（待推敲）

| 方案 | 做法 | 优点 | 权衡 / 注意事项 |
|---|---|---|---|
| **方案 A（推荐）：上下文自动直达 + 聪明 `+` 入口卡** | 在 `ResearchGuideTab` 注入当前会话的 `researchRun` 投影、`finalAvailability` 与 `openTabs`：<br>1. **仅当它是窗格自动 seed 出的唯一页签时**自动 `replaceTab`：<br>   - 已交付且终稿可用 → 直达 **终稿简报/正文**；<br>   - 进行中 / 待确认（HITL）/ 空白会话 → 直达 **研究状态**。<br>2. **用户显式点 `+` 新开页签时**（窗格已有其他页签），不再展示静态三步说明书，而是按当前会话实际资产渲染简洁的**上下文快捷入口**（打开研究报告 / 查看研究进度 / 推理脉络 / 底层研究文件）。 | 保留 `ui-sidebar-files` 不破坏上游只读与文件查看能力；日常 99% 场景根本不再撞见 `🧭 开始` 中转页；点 `+` 时也有真价值 | 需注意与现有浏览器探针/测试（`guide-open-status`、`cdp-probe.ts`、`client-load.entry.ts`）的断言兼容；避免反复自动替换形成循环（单次 guard + 仅 sole tab 触发） |
| **方案 B：仅升级卡片为上下文感知，不自动跳转** | 保留 `🧭 开始` 停留，但按会话状态切换卡片内容（已交付直接给大号「打开研究报告」+ 简报摘要；进行中给实时阶段；空白给极简引导） | 行为 100% 可预期，不抢跳 | 仍比方案 A 多一次点击，且标签名仍由上游显示为 `🧭 开始` |
| **方案 C：仅对“已启动/已交付”自动直达，全新空白会话保留精简引导** | 结合 A 与 B：有 run 数据时自动直达终稿/状态；全新空白会话留在右栏但大幅精简文案（避免和左侧 `StartCard` 撞车） | 兼顾首次打开空白页的留白与老会话的零中转 | 空白会话仍会看到 `🧭 开始` 页签 |

### 2.3 待进一步琢磨的细节

- 空白会话下，右栏的理想初始态是**默认收起**、还是展开显示**「研究状态（未开始）」**，还是保留一张极简的**「本场将怎么展开 / 本工作区默认基线」**卡片？
- 当用户手动关闭了「研究状态」页签（右栏只剩最后一个页签被关闭 → 上游 settle 会重新 seed 一个 `guide`），自动直达不能把刚被用户关掉的页签又立刻弹回来（否则会出现“关不掉”的死循环——需要区分“首次进入/展开 seed”与“用户显式关闭”）。

---

## 3. 议题二：顶栏「隐藏会话面板」（`ui-session-panel`）能否直接禁用？

### 3.1 现象与源码核实

对话区顶栏右侧目前有一个「隐藏会话面板 / 显示会话面板」图标按钮，展开后悬浮显示：
- `环境`（`research-workspace · ~/ai_dsh_deep_research`）
- `子智能体 N`（如 `轻量审查 DSH 迁移 API 报告`、`查证 DSH 0.3.0 投影 API`）
- `任务`（`ui-agent-team` 注册的共享任务列表）

对不熟悉 DSH 的普通用户而言：
- 「环境 + 本地文件路径」是典型 IDE / coding agent 概念；
- 「子智能体」与「任务」在深研产品里已经由驾驶舱的「研究状态 › 队员动态 / 推理脉络」与工具卡承接，再多出一套顶部浮层只会增加心智负担和画面遮挡。

### 3.2 禁用可行性与零副作用证明

已核对上游 `vendor/dsh` 与本仓全部源码：
1. **来源行**：`vendor/dsh/packages/bundle/web-app/cordis.patch.yml` 中 `- id: ui-session-panel`（`@deepseek-ai/dsh-client-ui-session-panel`）。
2. **下游全是可选软注入**：
   - `vendor/dsh/packages/client/ui-subagent/src/client/index.ts` 顶层 `inject` 不包含 `sessionPanelActivities`，仅在 `ctx.inject(['sessionPanelActivities'], ...)` 内可选注册活动源；禁用 `ui-session-panel` 后，面包屑返回（`SubagentHeaderLineage`）、子会话只读输入栏与队员会话跳转**全部不受影响**。
   - `vendor/dsh/packages/client/ui-agent-team/src/client/mount.ts` 同样仅以 `ctx.inject(['sessions', 'sessionPanelActivities'], ...)` 软注入。
   - `ui-jobs` 在本包 `cordis.patch.yml` 中本就已禁用。
3. **本仓零依赖**：`packages/deep-research-pack/`、`tests/`、`checks/`、`probes/` 对 `ui-session-panel` 均无任何引用。
4. **布局无残留**：`ui-conversation` 样式仅在存在 `.dockProbe[data-session-panel-reserve]` 时预留右侧空间，禁用后对话列自动保持干净居中。

### 3.3 落地所需同步面（若拍板禁用）

按本仓 `surface-disabled-sync` 门禁（[pack-surface.ts](../../../../checks/lib/repo/pack-surface.ts)），新增 `disabled: true` 需四方同步：
- [packages/deep-research-pack/cordis.patch.yml](../../../../packages/deep-research-pack/cordis.patch.yml)
- [tests/vendor/bundle-composition.vendor.spec.ts](../../../../tests/vendor/bundle-composition.vendor.spec.ts)（`SURFACE_HIDDEN`）
- [docs/contracts/client-ui.md](../../../../docs/contracts/client-ui.md) §2.0
- [packages/deep-research-pack/README.md](../../../../packages/deep-research-pack/README.md) & [README.zh.md](../../../../packages/deep-research-pack/README.zh.md)

---

## 4. 议题三：顺手清查出的其他“非 DSH 用户”UI 噪音候选

对照 `vendor/dsh/packages/bundle/web-app/cordis.patch.yml` 与本包 [cordis.patch.yml](../../../../packages/deep-research-pack/cordis.patch.yml) 差集，以及 2026-12-31 实机 `live-incident` 黑匣子日志，整理出 4 类值得一起评估的残留面：

### 4.1 DSH 0.3.0 新增「个性化推荐」全家桶（强烈建议禁用）

- **涉及 6 行**：`action-cards`、`client-ui-action-cards`、`creation-recommendations`、`client-ui-creation-recommendations`、`plugin-recommendations`、`client-ui-plugin-recommendations`。
- **当前现象**（实证见 `vendor/dsh/packages/client/ui-action-cards/src/client/locales.ts`）：
  - 在通用设置中直接渲染一行：**「个性化推荐：针对你对 DSH 的个性化需求，在回答下方展示推荐卡片」**（详情直接提及“DSH”“个性化页面”“内置插件”）。
  - 在回答下方可能推荐“创建个性化页面”或“启用内置插件”——但本产品已禁用 `ui-plugin-manager` 和 `ui-cordis`，既暴露底层宿主品牌，又与深研产品形态冲突。

### 4.2 Git 工作区变更追踪（`workspace-changes`）（建议禁用）

- **当前现象**：
  - `workspace-changes` 用于代码开发场景的每轮 git working-tree diff 摘要。
  - 普通研究工作区并非 git 仓库：不仅在界面引入开发向的“变更文件 / diff”心智，实机 `live-incident` 日志还记录到前端连续发出 `GET api/changes.summary?... -> 404`（对应 [client-ui.md §6.1](../../../../docs/contracts/client-ui.md) 已留档的 `UI-12`）。
- **验证要点**：需确认禁用 `workspace-changes` 同时保留 `ui-deliverables` 时，最终交付报告卡（`deliverables/presented`）与 `present` 工具视图 100% 不受影响（初步读 `vendor/dsh/packages/client/ui-deliverables/src/client/index.ts` 显示两者解耦，落地前跑 `bundle-composition` 与 `client-load.entry` 实证）。

### 4.3 设置弹窗里的「远程连接 / 跨设备登录」（`remote-connection`）（按定位取舍）

- **当前现象**：
  - 2026-12-31 02:11 实机黑匣子捕获到用户点击后弹出的红字报错：
    `当前地址无法用于跨设备登录。请用另一台设备能访问的地址重新启动服务。两台设备在同一局域网时，可用局域网 IP。通过 VPN 或公网访问时，可用已开通访问的 VPN 地址或公网 IP。`
  - 现行 [client-ui.md §2.0](../../../../docs/contracts/client-ui.md) 因 D1=A 决策在 Web profile 中保留了该入口。
- **取舍问题**：如果本阶段目标用户主要在本机浏览器中使用 Sousa 深度研究，保留它反而会制造一个“点了就报网络运维错误”的陷阱；如暂不需要手机扫码/跨设备配对，可评估是否收回 D1=A 并禁用 `remote-connection`（或待未来需要时再开启）。

### 4.4 设置弹窗中的其余边缘项（按需精简）

- **`deepseek-chat-import`**（通用设置中的「导入 DeepSeek 对话」）：与深度研究主工作流关系较弱，可决定留或关。
- **`ui-device-info` / `ui-connector-account`**：需在实机打开「设置」弹窗逐项走查可见条目，确认设置页是否仍足够纯净（目标：消费级「通用设置 + 模型 + 账号」，无工程/宿主漏出）。

---

## 5. 全屏实机巡检新增细节（#04 / #06–#10 / #12）

在最初两处痛点（`ResearchGuideTab` 与 `ui-session-panel`）之外，通过无头浏览器对活通道全量 7 个界面（空白首屏、左侧栏、方法库、开题默认弹窗、已交付报告双栏、研究状态与推理脉络、设置弹窗与菜单）逐屏抓拍与文案扫描，新补齐 7 项面向非 DSH 用户的细节打磨提议（可视化改前/改后对照与交互式拍板清单统一收在 [ux-polish-proposals.html](ux-polish-proposals.html)）：

| 编号 | 级别 | 位置 | 实机发现 | 提议方向 |
|---|---|---|---|---|
| **#04** | **P0** | 方法库顶栏（[hub.module.css](../../../../packages/deep-research-pack/src/client/research-hub/hub.module.css)） | 「切换工作区」按钮被长绝对路径挤成两行折行（`切换工作 / 区`）；「方法库」双标题上下重复；卡片露出 `源自 drt_*` 与 `旧四字段条目暂缺何时用路由头（仍可按名称或摘要召回）` | 工作区胶囊只显目录名（悬停看全路径）+ 按钮 `white-space: nowrap; flex-shrink: 0`；合并单层顶栏；文案人话化 |
| **#06** | **P1** | 空白首屏（[StartCard.tsx](../../../../packages/deep-research-pack/src/client/start-and-chrome/internal/StartCard.tsx) + [ResearchInboxCard.tsx](../../../../packages/deep-research-pack/src/client/start-and-chrome/internal/ResearchInboxCard.tsx)） | 同一屏出现 **3 份重复报告列表**（左栏 `研究报告 5` + 顶部「你不在的这几天」+ 底部「继续最近研究」），把输入框压至底端 | 当收件台在场或左栏展开且已有报告时收起底部「继续最近研究」；收件台增加「全部已看」轻关闭入口 |
| **#07** | **P1** | 左侧栏与研究档案（[SidebarArchiveSection.tsx](../../../../packages/deep-research-pack/src/client/sidebar/internal/SidebarArchiveSection.tsx)） | 「研究档案」切换按钮写内部设计词 `补位 / 全部`；搜索框提示含 `会话 ID`；过渡提示写 `正在等待 Host 的 researchRun 投影`；孤儿档案直称 `孤儿` | 改为 `未归类（或 其余）/ 全部`、`搜索研究报告或对话…`、`正在同步研究状态…`、`本地档案` |
| **#08** | **P1** | 开题默认弹窗（[DefaultsPanel.tsx](../../../../packages/deep-research-pack/src/client/defaults/internal/DefaultsPanel.tsx)） | 一屏出现 3 处英文角色 `Lead`、1 处 JSON 术语 `自动 = 字段省略`、2 遍重复的 `Top-3` 说明与生硬的 `没有「保存」` | 统一为「自动（随题型推荐）」「主理研究员」「修改即刻生效，应用于后续新研究」，删除重复行 |
| **#09** | **P1** | 研究状态 & 推理脉络 | 已交付态显示 `v1 已交付 · 当前工作稿` 易引起疑虑；篇幅写英文 `5000–9000 chars`；推理脉络顶行堆满 `drt_* / plan v1 / 11 顶层 / Team 11 任务 / 已映射 11 / 未映射 0 / plan deps / Team blocked_by` 与英文代号 `scout-1 / analyst-a / critic-1` | 已交付不标“工作稿”；`chars → 字`；推理脉络顶行收口为「共 N 步调研任务 · 已完成 M 步 · 方案 vN」，技术对账折叠进「技术详情」，角色显示中文称谓（悬停保留原始 ID） |
| **#10** | **P1** | 终稿精读台（[FinalToolbar.tsx](../../../../packages/deep-research-pack/src/client/research-final/internal/FinalToolbar.tsx)） | 读者版首行与交付卡露出 `canonical: final/v1.md` / `审计源（canonical）`；工具栏已选中 `读者` 旁又重复写 `读者版 · v1` | 统一替换为「完整审计版」；工具栏版本标精简为 `v1` |
| **#12** | **P2** | 会话顶栏 `⋯` 菜单 | 实机点击只剩孤零零 1 项 `复制 Session ID` | 核查上游是否存在公开扩展槽以补入研究常用项；无公开槽则保持现状，不引入高危 DOM hack |

### 上游 DSH 0.3.0 只读边界（诚实标注，不在本轮改造范围）

1. 输入框下方 `346 tok/s · 缓存命中 99%`（`ui-chat` `performanceUsage` schema 仅含 `compact | detailed`，无隐藏档）；
2. 模型按钮内 `1214` 徽章与设置内「排队发送」；
3. 通用设置底部空「版本与更新」标题与「启用新版文件预览」；
4. 对话折叠摘要中的「已搜索代码」字样（上游通用 agent 词表）。

---

## 6. 红蓝对抗终审裁决（2026-12-31，12 项收敛为 3 项 Wave 1）

为防止一次消化 12 项过重、同时排雷潜在契约/依赖坑，2026-12-31 派出独立红队（挑刺与防过度工程）与蓝队（非 DSH 用户代言与最小落地架构）双轨对照真实源码审查，抓出 **4 处重大隐藏雷区**，并将 12 项收敛为极简 3 项 Wave 1 + 2 项可选 Wave 2 + 5 项直接砍掉：

### 6.1 红蓝抓出的 4 处硬雷区（幸亏没直接动手）

1. **#05 禁用 `workspace-changes`（硬技术否决 · 直接砍掉）**：
   - 蓝队实查 `vendor/dsh/packages/client/ui-deliverables/src/index.ts:12`：`export const inject = [..., 'workspaceChanges']`——禁用后 `ui-deliverables` 后端路由无法挂载，会导致聊天区**每张终稿交付卡上方弹出红字报错**；
   - 红队进一步证明根因判断有误：`Deliverables.tsx:101` 仅在 `developerTools.enabled === true` 时才发 `api/changes.summary`（普通用户默认为 `false` 且开关已被本包隐藏，实机 404 仅因开发机打开了 `developerTools`）；且禁用会弄瞎 `checks/lib/probes/collateral-check.ts:124`。
2. **#10 修改 `reader-final/SKILL.md` 去 `canonical`（核弹雷区 · 禁改协议）**：
   - 红队实查 `readable-schema.ts:231-241`、`freeze-tool.ts:24`、`domain-projection.ts:433` 与 Gate C 均硬解析 `对应 canonical:` 与 `以 canonical 为准`；修改 Skill 会直接击穿原子交付冻结与 Gate C。若要优化观感，**只许在客户端渲染层做展示转译**，绝不碰盘上协议。
3. **#01 方案 A 自动 `replaceTab` 抢跳（红蓝一致枪毙 → 改用方案 B）**：
   - 上游 `ui-sidebar-right/src/client/stores.ts:70-72` 在用户手动关闭最后一个页签时会以相同 `revision === 0` 重新 seed `GUIDE_KIND`，自动抢跳会造成“页签关不掉”死循环，加之 `finalAvailability` 异步闪烁并会打红 `checks/smoke/snapshot-replay.entry.ts:752` 等 7 处现有探针/冒烟。
   - **收敛为方案 B（上下文感知卡片，零自动抢跳）**：保留 `data-testid="guide-open-status"`，按已交付 / 进行中 / 空白分态展示最相关主按钮，零死循环、零测试回归。
4. **#09 强删 `当前工作稿` / #06 强藏 `StartCard` 最近条 / #11 禁用 `remote-connection`（违背既有不变量或 24h 内裁决）**：
   - `run-version.ts:259` 仅在盘上存在 `final.md` 时才附带 `当前工作稿`（`final.md ≠ final/v1.md` 防撒谎不变量）；
   - `StartCard` 已开 `excludeInboxShown: true`（`start-card.spec.ts:786`），并未重复展示同一会话；
   - `remote-connection` 是 2026-12-30 刚拍板的 `D1=A`（[client-ui.md](../../../../docs/contracts/client-ui.md) §2.0）。

### 6.2 收敛后的极简三档清单

| 档位 | 项目 | 说明与取舍 |
|---|---|---|
| **Wave 1 · 立刻必做（3 项）** | **W1-1 上游工程面清零（#03 + #02）** | 禁用 `action-cards` 全家桶 6 行（红蓝全票必做：消设置页“DSH”且阻断 `official-plugins` 死 skill 注入）+ 禁用 `ui-session-panel`（需同步知晓：同时退役原生 `TeamBoard` 浮层，由驾驶舱「研究状态 / 推理脉络」唯一承接并更新 `run-ops.md §3`）；可选顺手捎带 1 行 `deepseek-chat-import` |
| **Wave 1 · 立刻必做（3 项）** | **W1-2 方法库顶栏破版修复（#04 精简版）** | `hub.module.css` `.workspaceSwitch` 补 2 行 `white-space: nowrap; flex-shrink: 0` + 工作区胶囊显示目录名（完整路径放悬停）+ 消重复「方法库」标题；**保留** `源自 drt_*` 磁盘溯源 |
| **Wave 1 · 立刻必做（3 项）** | **W1-3 右栏 `🧭 开始` 聪明卡片（#01 方案 B）** | 不自动抢跳，按当前会话态势（已交付 / 进行中 / 空白）呈现对应快捷动作卡，保留 `guide-open-status` |
| **Wave 2 · 可选轻量包（2 项）** | **W2-1 纯文案人话净化包（#07/#08/#09/#10 安全子集）** | `补位→其余`、`sidebarPendingHint`、搜索框去 `会话 ID`；开题默认删重复 Top-3 行并去 `字段省略`（保留“不设固定约束”且统一用 `研究助手`）；`chars→字`、`未映射 0` 归零隐去；终稿仅客户端展示层去 `canonical`（不动 Skill/盘上格式） |
| **Wave 2 · 可选轻量包（2 项）** | **W2-2 首屏收件台加「全部已看」（#06 极简版）** | 不动 `StartCard` 已有 `UX-01` 合同，仅给 `ResearchInboxCard` 补 1 个一键忽略旧提醒按钮 |
| **直接砍掉（5 项）** | **#05 / #01-A / #10-Skill / #09-工作稿&改名 / #11-remote / #12** | 详见 §6.1 与 [ux-polish-proposals.html](ux-polish-proposals.html) 顶部红蓝终审面板 |

---

## 7. 下一步

请直接打开已更新红蓝终审视图的 [ux-polish-proposals.html](ux-polish-proposals.html)（默认筛选即聚焦 **Wave 1 这 3 项**），确认后即可转 issue 卡按 Wave 1 实施落地。
