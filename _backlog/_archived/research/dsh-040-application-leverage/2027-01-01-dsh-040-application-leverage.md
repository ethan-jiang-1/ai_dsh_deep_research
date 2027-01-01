---
topic: DSH 0.4 对 deep-research-pack 的应用层轻量化借力面
intent: 区分 0.4 真正的新契约、早已成熟但仍在自建的机制与不该硬迁的能力，给下一轮架构取舍留下可复用的判断。
---

# DSH 0.4 应用层借力：该借的轮子、该守的域、该留的适配缝

## 口径与一句话判断

本文用本仓旧 pin `dsh-v0.3.0-rc.4` → `dsh-v0.4.0-rc.2` 作版本跨度。2027-01-01 本仓
`vendor/dsh` 与当前安装的 DSH 都是 `0.4.0-rc.2`；本仓已有 tag 只到该版本，官方远端另有
`0.4.1-alpha.1/.2`，但观察时没有 `0.4.0` 正式版。本文也不评估 0.4.1 alpha。
官方 [0.4.0-rc.1 release notes](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1)
明确把基线写成 `v0.3.0-rc.5`，所以从本仓旧 pin（rc.4）到 rc.2 的观测跨度混入了 rc.5
的落地项。下文说“0.4 周期”指的是**目标版本可见的契约变化**，不声称每项都首见于
0.4.0-rc.1。上一轮完整迁移证据见
[0.4.0-rc.2 迁移研究](../dsh-vendor-040rc2-migration/README.md)，
本文不重做那张破坏面清单。

**一句话：0.4 给这个插件最大的礼物不是一排新功能，而是把“应用层该自己管多少”这条线
画得更清楚了。** 真正值得继续借的是 Workspace 的身份/环境、代理式编排与子代理完成语义；
通用交互与配置通道可以尽量借原生。但客户端为研究观察台读取富事件与文件状态，是产品
体验的一部分，不能只因行数多就判成技术债。研究判断、证据链、验证门、报告阅读这些
产品本体不该为了“轻”而赶走。

还有一个会直接影响取舍的事实：**最容易还的轮子已经在上一轮迁移里还掉了**。
workflow/Ralph 整族被上游删除后，本仓的 `research-wave`、固定配方、专属守卫与
probe 已退场，同质 cell 改由 Lead 通过原生 subagent 直接并行派发本包的
`research-worker`；实验 Agent Team 层（原 `dsh-experimental-agent-team-profile`）
也早随上游原生 Team 合流退役。这里要分清：**`research-worker` 是本包的角色 preset，
不是 DSH 原生 worker 原语**；DSH 提供的是 Agent、SubagentActivation、Team 任务与
Goal 等机制。现在再找“历史自建、今天可直接删”的大块，剩下的是
比 workflow 更贴近驾驶舱的架构债，而不是几行能替换的 API。

## 先分清：0.4 到底新在哪里

本仓迁移 Note 已记录 0.3.0-rc.4 → 0.4.0-rc.2 跨度为 1,159 commits、54 篇新增
升级指南。把这个跨度按 `vendor/dsh` 的包与升级指南重新核对后，结论是：
**应用插件能直接消费的增量并不多，且集中在少数几个面；大量看似“新”的能力在 0.3.0
就已经存在。** 区分这两类很重要，否则容易把“现在才注意到的好机制”记成“0.4 新发糖”。

### 0.4 周期确实新增或改变了契约的面

| 面 | 新增/变化的实证 | 对应用层意味着什么 |
|---|---|---|
| workflow / Ralph 退场 | 官方指南 `workflow-ralph-removal` 删除引擎、工具、run card 与 Ralph bundle，建议把单件任务交给原生 subagent；本仓同样删了 `research-wave` 及固定配方 | 应用层不该再搭 JS 流程引擎；可判断的编排留在 Lead/角色协作里，确定性的验证留在脚本门禁里 |
| 子代理返回最终 assistant 输出 | 官方指南 `subagent-results` 删除 `outputSchema`、`SubagentResult.structured` 与 `structured_output` 工具；调用方检查 `stopReason` 并验证任务产物文件 | 同质 worker 的结果契约应落在“证据卡文件 + Lead 核对”，不是强求原生子代理交一份 typed receipt |
| Agent Team 默认值持久化 | 0.4 周期 `team-menu-default` 让 UI 开关同时保存 `agent-team.defaultEnabled`，新根会话继承 | 这是全局偏好；**不替代**本仓“只对 Lead 根会话自动开 Team”的产品隔离。全局默认若打开，会污染普通会话 |
| Workspace v3：身份与环境拆开 | 官方指南 `workspace-environment`：`Workspace.path` / `status()` 删除，workspace 拥有默认环境与一组目录资源；只认 `workspaceId`，同目录可挂多个 workspace。`workspace-client-environments` 又把环境与目录编辑带到客户端 | 这是本轮最有应用价值的**新契约**：研究侧栏继续拿目录当唯一身份，会一直欠一层适配。注意环境目录是**本机目录的列表**，不是远端主机资源 |
| WorkspaceFiles 显式 `hostId` | 六个文件 RPC 统一收 `(sessionId, { path, hostId? }, ...)`，路径必须绝对；读、列、搜、watch 共享会话授权 | 新做文件能力应直接用这个形状，不要新增以会话 cwd 猜绝对路径的适配器；但本仓的富阅读界面/右栏 tab 仍未接入 hostId，远端文件面不是“改个参数就支持” |
| 辅助模型与第三方任务槽 | 0.4 周期新增 `dsh-auxiliary-model`；`AuxiliaryModel.bindSlot(ctx, { id, label, defaultModel, defaultEffort })` 允许 bundle 声明自己的辅助任务，并由原生插件页提供设置行 | 若将来需要“某个非主对话研究任务用更便宜模型”，可声明成辅助任务复用原生设置/解析；它不是替代角色主模型或 Agent Team 的通用路由层 |
| 会话持久化与删除契约 | 0.4 周期新增 `SessionPersistence` 的 `capabilities`、`reserveDeletion`，并提供 `persistenceId` 与 `session-persistence/flush` 通知 | 如果以后自建冷读缓存或删除编排，缓存键/失效/删除预留应绑定这里，而不是自己猜存储代次或轮询；当前产品主要消费原生会话读面，不急着为此另建一层 |
| 原型请求结束拦截 | 0.4 新增 `agent/request-finish`，把每次请求尝试统一成一个 waterfall，替代只覆盖失败的 `agent/request-error` | 以后要做重试/截断处理应走此事件，不要包 `llm/stream`；当前研究包的守卫不处理模型请求，暂不适用 |
| 会话检索与任务 `detach` | 0.4 把内容检索移到 `ctx.sessionSearch` / `session-search-sqlite`；JobRegistry 增加 `detach()` / `'detached'` | 前者是“查会话历史”，不能替代扫描工作区研究档案；后者是进程内作业的前台转后台，不能替代本仓跨进程、持久化的 MCP job |
| 客户端槽位与只读代码查看器 | 0.4 周期新增 `sidebar.workspaces.header.action`、`conversation.hero.workspace.mark`、`conversation.hero.headline` 及 `code.viewer` 工厂 | 可按需复用只读源码查看与局部入口；但新槽位只是组合点，不等同于完整外壳替代。端到端产品 UI 仍需自己的领域组件 |

按包清单，0.4 周期新增 7 个包：`client/commands`、`client/ui-code-viewer`、
`experimental/client-ui-worktree`、`llm/auxiliary-model`、`session-search/session-search-sqlite`、
`typert/api-extractor`、`util/text-secrets`，同时删除 `workflow/workflow-ptc` 与
`experimental/tool-ralph`（包目录口径）。其中对应用插件直接的只有辅助模型、会话搜索、
只读代码查看器，以及拆包带来的客户端适配；其余多是内部重组。

### 之前就有、但 0.4 下更应该当作正路的机制

本仓 `vendor/dsh` 在 `dsh-v0.3.0-rc.4` 时已经有 `session-projection`、`action-cards`、
`skill*`、`goal*`、`jobs`、`api/gateway`、`api/workspace-files`、`ui-plugin-manager`、
`ui-settings`。所以以下能力不是 0.4 新 API，却共同构成了 0.4 时代扩展的“正路”：

- **框架驱动、插件计算**：会话投影的 `wire.view` 直接把 Host 计算结果推给客户端；
  DSH 当前插件实践明确说，客户端要的会话派生值应声明为 `wire.view`，
  “the Client does not fold session events itself”。
- **按语义挂载，不按页面猜**：工具面优先 `tools.restrict` / `tools.guard`，上下文走
  `systemPrompt.section` / `agent.inject`，挂载权归 Cordis effect；不要自己维护订阅和清理。
- **可卸载的贡献**：插件页、设置页、命令、右栏页签都通过 slot 与 effect 贡献，卸载即撤；
  轻量的扩展应当尽量是“新增一份贡献”，而不是“替换整块上游 UI”。
- **原生安装/升级生命周期**：插件管理器已有安装、卸载、带版本的更新、兼容性检查与恢复；
  本仓已选择 bundle + custom profile，没有自建 launcher/installer，这条已经对了。

这些旧机制比 0.4 新增的少数 API 更值得回答“应用层能不能更轻”。下面按用户的三类问题展开。

## 问题一：历史上费劲搭的东西，现在是否只需借力

### 已经还掉的两笔大账

1. **workflow / `research-wave` 受控内线。** 本仓历史判断其实很清醒：
   [workflow 采纳否决](../../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md)
   早已拒绝“用 workflow 替代 Agent Teams 主通道”，只曾为同质取证扇出保留一条受控内线
   （`research-wave`）。0.4 删除 workflow 后，这条内线按迁移计划退场，原生
   `subagent(agent_preset=research-worker)` 并行派发接替。它证明的不是“终于能写引擎了”，
   而是**当初没把内核押在 JS 编排上是对的**。
2. **实验 Agent Team profile。** 原生 Agent Teams 合流后，原来的实验 profile 退役，
   今天只装一个 pack 即可。这同样是把“团队运行时”还给框架，应用只留角色组合与边界。

这两笔账是历史借力的实证，也给出了后续判断：**凡是 DSH 正在收口的运行时、调度、
会话与安装能力，不要再在应用层做第二个。**

### 还在自建、但已出现明显借力面的

| 本仓现有机制 | DSH 已有可借的 | 判断 |
|---|---|---|
| 研究侧栏仍以目录作为选择单位；Host/启动虽已按 `workspaceId` 归属，客户端仍保留按路径判断、同目录多 workspace 合并的例外 | Workspace v3 的 id、环境、`sessionIds` 归属；原生客户端已能编辑工作区名与文件夹、处理环境增删 | **下一项新契约红利**。值得在下次重做研究侧栏/工作区选择时，把“身份”彻底交给 workspaceId，研究层只保留“这份研究属于哪个领域、属于哪个报告书架”。不是要求现在重写侧栏 |
| 客户端自建 `session-stream-store` 与多层 journal 合并/重试（`src/client/contract/session-stream-store.ts`、`session-follow.ts`），多处消费面再各自从事件推导状态 | 原生 `ctx.remote.$stream()` 已覆盖物理载体代际、重连；`RemoteJournalStream` 提供先 follow 后分页、断线补齐与 gap repair；`ui-session` 的 `SessionEventStream` 已封装会话 follow | **可借但非 drop-in**。本仓的 bounded snapshot、clean-end、跨多观察面共享有产品特定语义，且原生能力也早在 0.3 就有。若未来状态面重构，优先回到原生事件流/投影，别继续加第三套重试 |
| 驾驶舱客户端自行折叠 `session.follow` 的日志来画研究状态、活动流、HITL 锚点、交付态（例：`research-status/useStatusFeed.ts`、`research-status/status-scan.ts`、`contract/run-session-store.ts`） | 本仓已经在 Host 注册了 `researchRun` 投影，并有 `wire.view`；官方实践明确反对客户端自行折叠原始会话日志 | **最大的“框架化”机会，但也是对现有正确性的重构**。现有 Host 已算出一部分投影（左栏、标题、冷对账在消费），状态页/顶栏仍在客户端重折。可先补 `researchRun` view，再把“只含会话事实”的部分变成下推值；文件事实仍由 WorkspaceFiles 读面/watch 承载，不能硬塞进会话投影 |
| 驾驶舱自定义侧栏壳、整块替换原生侧栏、维护自建 CSS 补偿与 DSH 客户端组件依赖 | 0.4 增了 `sidebar.workspaces.header.action` 等插件槽，也拆出了 `client-commands`、`client-input-trigger`；主题、布局、会话、工作区都有原生服务 | **只能借增量，不能指望“原生已有等于可整块替换”**。0.4 的 header action 是给“用别的方式添加工作区”的扩展口，官方 README 明说“不是出货控件承诺”；Hero 新 `conversation.hero.headline` 也不覆盖遗留 badge（迁移 Note 已实测）。保留现有昂贵补偿，但不再新增同类 hack；每处写清移除条件 |
| 自建插件诊断器、启动期恢复、校验面 | 插件管理器已有安装、卸载、更新、版本兼容检查、失败恢复；启动配置/运行检查各归对应服务；`engines.dsh` 会被管理器判不兼容 | **职责已大致分对**：本仓的 doctor 应只保留“研究包形状/装配/数据面”诊断，不扩成第二个插件管理器。将来若要减少启动恢复代码，应先看原生 `workspaceId`/环境与服务是否已覆盖，再删自建路径探测 |
| 抓取失败后回落 DeepSeek Fetch API 的 provider | DSH `web-fetch-http` 仍只做同源重定向、限额、文本解码；`ctx.web` 仍是单 provider 语义，官方说明与 0.4 周期没有给自动 fallback | **不替换**。0.4 没解决本地失败→API 的产品需求；安全边界（私网不送、取消不重试）也不该交给通用层猜 |
| 自建 `present` 前置校验、最终版本冻结与交付回执 | 原生 `present` 仍只记文件声明、不承诺版本与审阅；同目录文件可后续变化。研究交付的“多版本、读本/审阅本、Critic readiness、回执”是领域契约 | **保留**。原生 present 是最后一步的文件声明工具，不是研究发布系统 |
| MCP 服务面的持久 job、队列、幂等、HITL 挂起 | 原生 jobs 的契约是进程内；官方 README 自己写明跨重启需要不同后端，且 owner 按 Session 隔离 | **不替换**。MCP 是给外部宿主用的跨进程、持久任务面，和 DSH 进程内工具作业不是同一对象。可借的只是“别重复写业务”原则 |

结论：**该还的已还两笔；但目前没有证据指定“下一笔”是工作区身份或状态投影。** 两者都
改成条件候选，先由真实产品问题触发，而不是从 0.4 的新能力反推工程。

## 问题二：作为应用框架，后续定制与扩展是不是更容易

0.4 让扩展变容易的地方，不是增加了一个“应用 SDK”，而是让扩展路径更有层次。对这个插件，
可以把“新需求应该落在哪”写成一个由轻到重的阶梯：

| 扩展需求 | 首选载体 | 什么时候才写应用代码 |
|---|---|---|
| 换一种研究方法、步骤、提问模板、失败处理话术 | `content/` 手册/模板、skills、方法库条目；必要时在 preset 加 skill | 只有需要新的确定性计算、权限边界或持久化结构时，才升 Host |
| 新增角色或工种 | `presets/<role>.patch.yml` + role skill + 人设/工具组合；后续有需要再用原生 subagent/team 协作 | 仅需“物理隔离工具/上下文/写入权限”时，写 `guards` 或 Host 贡献 |
| 把某个动作既给 UI 又给 Agent | 共享 Host 领域函数；UI 通过可调用 Host 入口，Agent 通过工具；若要讨论/确认权限，仍归 `ask_user_question` | 只有领域不变量、审批或越界拦截需要新代码；DSH 的“一个操作、两种调用者”实践明确要求逻辑只实现一次 |
| 新的运行参数（超时、上限、模型选择） | 插件 `Config` + 原生插件页/设置页 | 仅当它是每工作区领域数据（如研究深度默认）而不是 profile 级运行配置时，才做自定义存储与面板 |
| 会话里出现的新阶段/计数器/提醒 | 在 Host 注册投影 unit；如果客户端要读，就定义最小的 `wire.view` | 客户端若要的是“某几个事实的摘要”，不该自己拿整段历史再折叠；文件侧事实仍走 WorkspaceFiles |
| 新的展示页签、状态条、按钮 | 原生 slot + 自己的领域组件 | 领域页面本身就是产品（终稿阅读器、证据矩阵、研究图谱），可以自建；通用按钮、设置表单、导航壳尽量不自建 |
| 长期后台任务 | 原生 jobs（如果只需会话内、当前 Harness 进程内）；有持久化/跨进程/外部宿主时保留 MCP job 层 | 只有需要跨进程恢复、队列与幂等时，才另起持久化作业服务 |
| 成本优化：某类辅助任务换模型 | 原生 `auxiliary-model` 的 task slot（`AuxiliaryModel.bindSlot`），由插件页暴露设置 | 仅在任务确实是“辅助请求”（标题、翻译、自动审查、第三方 bundle 声明的非主对话任务）时可用；主对话/角色模型仍走 Agent 配置 |

这张表最重要的不是“哪层最高级”，而是**每层只解决自己的问题**。本仓之前已经把大部分
方法论放进了 `content/`、skills 和 preset；这也解释了为什么 0.4 删除 workflow 时，
产品本体（角色、方法、证据规则）没有被删掉，只是执行通道换了。

### 原生配置页能帮什么，不能帮什么

0.4 周期把辅助模型、插件设置分区等界面进一步做顺，`ctx.configForms`、`settings.section`、
`plugins.bundle.config` 等本来就在。它们真正的适用对象是 **Cordis Config / profile 设置**：
有 schema、整份验证、revision 冲突保护、可由插件卸载而撤回。它们不天然理解：

- 每个工作区一份的 `research-defaults.json`；
- 方法库的合并、默认唯一、编辑者 claim 与回读；
- 研究交付的多版本账本与回执。

这些是领域数据，不是“没有搬到设置页的配置”。所以正确借力不是“把开题默认和方法库搬进
插件设置”，而是**把真正属于 profile 的旋钮交给 ConfigForms，把工作区领域数据留在自己的
面板**。如果未来新增一个 pack 级旋钮（例如是否加某类运行时护栏），先问它是否只影响本机
profile 的装配；是，就用原生 Config/form，不再手写一个全局选项。

同理，原生 `ask_user_question` 是研究 HITL 的落点；`action-cards` 是回答下方的可选行动卡，
由各 kind 自己处理接受/拒绝。官方实践把“授予或确认权限”的动作明确留给用户专属路径，
不能把 `action-cards` 当作“更漂亮的 HITL”。研究的 HITL1/HITL2 是决策权，不是可选建议。

## 问题三：往前滚动迭代，0.4 提供了什么新做法和思路

### 1. 更新流程已经能交给原生，应用只需保住兼容边界

插件管理器（在 0.3.0 已在，0.4 继续演进）支持从 registry/Git 安装更新、`engines.dsh` 与
peer 兼容检查、失败回滚、版本列表。本仓已有 `engines.dsh`、peer 限制与升级测试，这是对的。
继续滚动时不要把“插件自更新”做成产品代码；应依赖管理器，把应用自己的升级面收敛成：
**兼容范围 + 迁移测试 + 数据回滚边界**。

0.4 的迁移也给了反面教材：版本范围改成 `<0.4.1-0` 能挡住未验证的补丁版，但也意味着每次
小修都要一次 pin 迁移；而 `workspace` v3 这种持久化单向变化，真正昂贵的不是 UI，是
“旧进程还能不能读新会话/store”。所以滚动策略不应只问“插件挂不挂载”，应把**持久化数据和
已删除原语**放在与 API 同级的升级风险上。

### 2. 原生槽位是“贡献点”，不是“功能清单”

0.4 加了 workspace header action、新会话 workspace mark、hero headline 等槽位，但其中一些
官方描述就是给实验性的第三方入口，并不附带稳定产品控件。按“有新槽就立刻替换自建 UI”
会反复踩坑：迁移 Note 已证明 headline 槽不覆盖遗留 badge，headless/UI 样式层级还会咬人。
更轻的迭代纪律是：

- **新增功能**：能用公开 slot 贡献就贡献，不替换原生块；
- **已有自建块**：只有在槽位的语义、布局和卸载生命周期都覆盖旧职责时才迁移，否则保留，
  写明移除条件；
- **避免把客户端内部模块当应用 API**：DSH 当前插件实践建议不要把 Harness 的
  Client 包作为模块加载，UI 应通过 slots/theme/locale 贡献；本仓现有约 40 处
  `@deepseek-ai/dsh-client-ui-primitives/client` import、大量自定义 UI CSS/组件，
  这是现有驾驶舱的现实依赖，不应在无计划时扩大。这个债务属于“可替换缝”，不是方法论本体。

### 3. 把增长放在数据里，不放在 Host 代码里

最适合滚动迭代的扩展是**不改运行时的扩展**：方法论、lens、skill、角色提示、报告模板
都可以是内容资产；DSH 的 skills 已支持文件发现、变更通知、按需加载，skill 的组合与
渐进披露也能减少“所有手册一次性进系统提示”的负担。这里不是建议马上把整个手册搬走
（会改变模型上下文与现有快照），而是一个长期轻量化方向：**新方法先做 skill/content，
只有需要新工具或强不变量时才动 TypeScript。**

这一条直接影响未来迭代的成本：

- 纯内容改动不需要重新写 Host 代码，也不改变安装/权限/数据层；
- 角色差异已经通过独立 preset 与 skill 隔离，新增角色可复用现有四文件形状；
- 方法库的“用户自定义方法”与内置方法已经共享语义，后续若要引入外部方法包，可考虑
  直接发布为 skill/方法包，而不是新写一个运行时插件；
- 当某个能力只服务单一方法，应优先收进该方法的内容，不要把分支塞进 Host 通用 seam。

### 4. 用一个“借力账本”替代口头原则

本仓已有很强的“来源纪律”，但还没有一张专门回答“这个功能为什么留在应用层”的轻账本。
不需要新增机制或多个文档，先把这类判断作为每次设计评审的固定问题时，就足够防止再长回
一个应用平台：

1. 这是方法论/数据，还是通用运行时？（前者留内容，后者优先原生）
2. DSH 已有公开服务、事件或 slot 吗？（有则先证伪“不能用”）
3. 这个状态是 session log 派生、文件派生，还是跨运行领域数据？（分别归 projection、
   WorkspaceFiles、领域存储）
4. 这是“用户授权/决策”还是普通可选动作？（前者必须留在用户主权路径）
5. 如果不是现在必须，能不能只留下内容和判据，暂不写 Host/UI？
6. 若必须自建，升级时靠哪条契约、由谁证明、何时可删？

这类判断比“少写多少行代码”更有用，因为它防止的是**第二个平台**重新长出来，而不是
某一次重构的 LOC 指标。

## 候选方向与优先级（只是候选，不是实施卡）

按“对应用层的减重幅度 × 借力确定性 ÷ 迁移风险”排序：

| 候选 | 性质 | 收益 | 代价/风险 | 现在建议 |
|---|---|---|---|---|
| **A. 研究侧栏与启动/归属全面以 Workspace v3 为身份** | 0.4 新契约，当前迁移的半程 | 去掉路径=身份的残余判断、同目录多 workspace 的例外、按目录猜归属与一部分启动恢复代码；原生编辑环境/资源能力可接 | 会改变研究侧栏的产品心智：同目录多 workspace 是否拆开、研究档案如何组织；现有用户数据与所有假件需迁。产品核心对象却是项目文件夹，路径做选择单位并非天然是债 | **条件候选，不是当前项目**。只有同目录多 workspace/多文件夹成为真实用户需求，或下次重做侧栏时才评估 |
| **B. 状态面改为“Host 投影 + 原生文件 watch”驱动** | 旧机制成熟，但收益未验证 | 理论上可少一套原始日志折叠与重放恢复，冷读、断线、跨面同源更一致；减少 `useStatusFeed`/`status-scan`/`run-bundle-scan` 的派生重复 | 投影 schema、view 体积、checkpoint/version 与回滚契约；文件派生事实不能进 projection；用户已依赖的细节（活动行、健康、claim 矩阵）必须保真。现有 Host 摘要投影与客户端富事件折叠可能是有意分层 | **撤回“最强减重方向”的判断，改为待证假设**。只有出现真实同源漂移、原型能证明净删旧路径时才做最小实验 |
| **C. 把 pack 级运行配置搬到原生插件页** | 原生机制早已有，ConfigForms 成熟 | 减少自建表单/通道/校验；继承 revision、并发写与卸载语义 | 只适用于 profile 级 Config；每个工作区的 defaults/method library 不能硬搬，容易被误当成“统一设置中心”；本产品还主动关闭插件管理界面 | 有新增 pack 级旋钮时顺手做；不为搬而搬 |
| **D. 为某类研究辅助请求声明原生辅助模型任务** | 0.4 新扩展槽 | 复用模型目录、任务级设置、插件页，无需自建模型选择 UI；可在非主对话请求上控成本 | 不是角色主模型；会影响第三方 provider 数据流与计费，需用户明确选择 | 只有出现具体“某辅助任务要独立换模型”需求时再做 |
| **E. 以 skill/content 承载新方法，新增角色和策略先不碰 Host** | 长期扩展纪律 | 新方法论可随包/数据迭代；减少每次需求都改 TypeScript 与测试 | 需防止内容膨胀、skill 被误用为代码；既有系统提示内容迁移要重录快照 | **作为后续提案的默认第一选择**，不必单独立卡 |

## 同日复核（v2）：撤回 P1 推荐，当前不立项

上一版把 B（状态投影）称为“最强减重方向”，并建议先做一个状态面试点；把 A（Workspace
身份）列为最实的新契约。**这次复核撤回该推荐。** 新的证据不是“更谨慎的语气”，而是几条
会直接推翻旧推理的事实：

1. **产品形态是垂直应用，不是薄壳框架。** 安装单位确实是 bundle + 自有 profile，但用户
   体验是单一 Lead 入口、完整驾驶舱、终稿精读、证据工作台、方法库；当前合同主动关闭了
   33 个 DSH 上游界面行。研究数据、方法和默认都住在用户选的一个项目目录。产品形态是
   app，核心对象是研究项目文件夹，增长接口是 content/skill/preset 中的方法论。把富事件
   与文件态观察当成“该还给框架的通用实现”，等于把产品观察面误判成基础设施重复。
2. **上一版拿“客户端行数”当“状态传输是最大成本”，没有证据。** 当前客户端约 3.08 万行
   TS/TSX + 6.9k CSS；其中 TSX 13.1k、词典 3.1k。直接相关的 session follow / run journal /
   状态 feed 文件合计约 2.2k 行（还不能全部删）。它们不是客户端的大头。DSH 的
   sessionProjection 适合轻量会话摘要；本仓已经用它下发 slug/phase/HITL 等，而状态页
   照着事件、文件覆盖、review、readiness 展开，是研究工作台的观察需求。无原型前，
   不能说迁移会“净删一层”；更可能只是把折叠搬到投影层，再加 schema/传输/版本兼容。
3. **0.4 真正新增的三条功能不命中本产品的中心工作流或主要维护成本。** 官方
   0.4.0-rc.1 release notes 的“新增功能”只有会话全文搜索、辅助模型、工作区多本地目录；
   workflow/Ralph 与子代理结构化输出的删除已在迁移中消费。workspace 身份与 host-aware
   files 是本产品可能在未来用得上的条件能力，不是现在就值得开工的减重项目。
4. **真正的体量大头在测试/工具/探针，而不在 DSH 适配代码。** 当前近似原始行数：pack + mcp
   产品源码约 72k，tests/checks/probes/tools 约 174k。上一轮严格纯代码审计（清理前）给出
   生产代码 58,217 行、验证与工具 163,624 行，其中 94,775 行（57.9%）被归为 checks、元测试、
   探针等“第二软件产品”，而健康的产品测试约 68,849 行。DSH 0.4 无法消掉这块，拿它当
   减重项目会把力气用错地方。

**因此新的推荐是：现在不启动任何 DSH 0.4 结构性工程，只保留一道判断门。**
`真实用户问题 × 净删一条旧路径 × 可回滚可验收`，三项同时成立才评估对应能力；否则不做。
如果“轻”确实是你的真实目标，下一项应独立审计 `tests/checks/probes/tools` 的自养维护层
（不能砍健康的产品测试），而不是继续换 DSH 适配。**若被迫在 0.4 里点一个未来候选，
我会点 Workspace v3；理由是它可能解决具体产品需求，不是它能减重。**

本页现在的对象不是“抽象 DSH 插件框架”，而是当前 repo 中可安装、可直接使用的
`deep-research-pack` 产品及配套 MCP/维护工具。详细证据、数字口径、可被什么条件改变
判断、以及你可以怎么指挥我，见[复核版决策简报](decision-brief.html)。
**上一版决策页的 P1 推荐和“先试点”指令已由该文件覆盖，不再有效。**

## 不建议借的力

这些提议看起来很“现代化”，但按 DSH 0.4 契约和本仓产品语义都不成立：

| 看起来可做 | 为什么不 |
|---|---|
| 用 `subagent` activation 重建一个更轻的 JS workflow / scheduler | 0.4 删除 workflow 并建议单件任务用原生 subagent；本仓方法论是判断型角色协作，不是固定管道。重建只会把刚还掉的维护面换个名字拿回来 |
| 把 Agent Team 的任务板当自动调度器 | Team 任务板承担共享任务与协作记录，不负责把 ready 任务自动启动给 owner；“任务已就绪”不等于有执行器。研究流程的推进仍靠 Lead 派发、会话唤醒与明确的工具调用 |
| 用原生 `jobs` 替换 MCP job 队列 | 原生 jobs 进程内、按 owner Session 授权，不保证跨重启；MCP 要跨进程、持久化、幂等和调用方 HITL。两者不是同一层 |
| 用 `action-cards` 替换 `ask_user_question` / HITL | 行动卡是可选建议，不作为权限授予路径；研究 HITL 的权威在用户，不能换成“后台自动处理” |
| 把 `research-defaults`、方法库搬进原生 ConfigForms | 它们是每个工作区的领域数据，有合并、默认唯一、claim 与文件锁，不是 profile 的插件 Config；原生表单解决不了这些语义 |
| 删除 `fetch-fallback`，认为 0.4 的 web 栈已经更强 | 0.4 周期没有给原生 fetch 自动回退；本地失败→API 的需求、私网不送外网、取消不重试仍是本仓产品边界 |
| 用原生 session search 替代研究档案扫描 | 原生检索检索的是会话内容；研究档案还包括无会话的孤立 bundle、版本、review、交付回执与磁盘异常，这些需要领域读面 |
| 把驾驶舱全部换成原生页面 | DSH 没有等价的研究阅读器、证据图谱、方法工坊、研究回执版本账本。统一的壳可以借，产品内容必须自己长；为了“全原生”删掉这些会删掉产品 |
| 保留旧自建只是为了“稳”，不看移除条件 | 对旧 seam 也要有期限：CSS 补偿、自建流、路径身份都应有“上游满足什么后删除”的条件，并让该条件进入测试/评审；否则新的原生能力永远借不进来 |

## 证据、未验证与后续可做的小研究

### 已核对的一手证据

- 本仓：`AGENTS.md`；`vendor/dsh` 的 `git describe`/tag；`docs/architecture.md`；
  `docs/contracts/client-ui.md`；`packages/deep-research-pack/package.json`；
  `packages/deep-research-pack/src/index.ts`、`src/host/projection-codec.ts`、
  `src/lib/events/research-projection.ts`、`src/client/contract/session-stream-store.ts`、
  `src/client/research-status/useStatusFeed.ts`、`src/client/research-status/status-scan.ts`、
  `src/client/contract/workspace-files.ts`；`notes/rejected/architecture/2026-09-30-workflow-adoption.md`；
  上一轮 [迁移研究](../dsh-vendor-040rc2-migration/README.md) 与
  [迁移 Note](../../../../notes/implemented/process/2027-01-01-vendor-pin-bump-040rc2.md)。
- DSH 0.4 契约：`vendor/dsh/docs/upgrade-guide/v0.3.0-rc.3/workflow-ralph-removal/guide.md`、
  `.../v0.3.0-rc.4/subagent-results/guide.md`、`.../v0.4.0-alpha.1/workspace-environment/guide.md`、
  `.../workspace-client-environments/guide.md`、`.../auxiliary-models/guide.md`、
  `.../team-menu-default/guide.md`、`.../job-registry-detach/guide.md`、`.../session-search-service/guide.md`；
  `vendor/dsh/packages/session/session-projection/README.md` 与
  `vendor/dsh/packages/preset/agent-preset/skills/dsh-doc/references/practices.md`；
  `vendor/dsh/packages/api/workspace-files/README.md`；
  `vendor/dsh/packages/api/gateway/README.md`。
- 运行态事实：当前安装与 pin 都是 `0.4.0-rc.2`；本轮研究未执行实现、没有改
  profile、没有运行新的浏览器/真模型测试。

### 本轮未验证

- 0.4.0 final 是否存在、与 rc.2 差异；本文只对 rc.2 源码负责。
- 投影迁移能把客户端体量降多少、是否会增加投影 wire 体积或冷读延迟；没有做原型或基准。
- 原生 workspace header/slot、文件 watch、辅助模型槽在真实 0.4.0 final 上的产品可用性；
  有源码与服务契约，不等于已做产品验证。
- 本仓 direct UI import 的长期兼容成本没有量化；它是可观察的升级风险，不建议在无设计时
  做“全部改原生”或“全部复制控件”的极端选择。

### 若要继续，只值得先做三个小研究

1. **Workspace 身份收口设计**：列出所有仍以 path 为身份/选择的代码与用户可见行为；
   决定同目录多 workspace、环境多目录如何进入研究侧栏；这是 A 前置。
2. **状态投影边界图**：把研究状态中“日志派生 / 文件派生 / 领域数据”分三栏，只选日志派生
   子集设计最小的 `researchRun` wire.view；验证与现有状态页输出逐项对等后再谈替换。
3. **扩展载体决策表**：把“新增方法/角色/设置/页签/长任务”各举一个真实未来例子，检查
   当前是否能只靠 content/skill/preset/config 完成；找出的真正需要代码的点，才是
   的应用层边界。

这三项都是设计问题，不是施工卡；在用户决定要做哪个之前，本文不产生 issue，
不改变已归档的迁移结论，也不把“候选”写成既有事实。
