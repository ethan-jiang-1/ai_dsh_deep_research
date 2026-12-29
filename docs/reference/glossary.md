# 术语映射（本项目 ↔ DSH 官方 ↔ vendor 落点）

> 层：导航/合同。**一个概念一行**：本项目的说法 → DSH 官方载体 → `vendor/dsh` 里的落点或本仓实现。
> 用途：读文档/代码时遇到同名不同义、或不知道"这东西在 DSH 里叫什么"时查这里；新造编号词汇
> （如参与阶梯 S0–S3、运行形态 M1–M3）必须先在本表登记所指（规则 = [docs/AGENTS](../AGENTS.md)）。
> **来源三栏**：DSH = vendor 原文；借用 = 26 语料等外部材料；本仓 = 本项目自造。借用/自造词不得冒充 DSH API。
> 本页从 [docs/README.md](../README.md) 拆出：入口链只需读地图，术语按需查。

## 一、核心领域模型词表（零实现细节）

仅描述概念边界与不变量，不牵涉文件名、代码路径或宿主机制；跨层讨论与接口命名优先使用本节词。

| 领域词 | 定义与边界 | 关键不变量 |
|---|---|---|
| `RunBundle` | 一次独立研究任务的自包含变量容器，与只读研究方法框架严格分离 | 仅凭目录前缀不足以成为合法容器，必须具备真实研究契约起点 |
| `SessionBinding` | 某次对话会话对某个 `RunBundle` 的归属关系（分强写绑定与弱读绑定） | 只认本会话自有且未失败的工具调用路径；继承前缀与失败写入不构成归属 |
| `ReadinessBinding` | 独立审查结论对某份具体终稿与审稿正文的不可抵赖绑定 | 冻结前绑定当前工作稿，冻结后绑定对应不可变交付副本；终稿或审稿正文任一改动即失效 |
| `VerdictRound` | 围绕关键结论表执行的一轮独立核查裁决集合 | 轮次只增不覆写，同一子审查会话的已消费原文不可跨轮复用 |
| `DeliveryFreeze` | 将过审且已获交付拍板的工作稿与配套读者版固化为不可变版本副本 | 冻结前须全项前置校验通过，任一失败不得留下半成品 |
| `EvidenceCard` | 归属于单个来源的一条独立取证记录，含出处、摘录与解读 | 未经真实抓取成功的来源地址不得冒充有效取证；摘录须忠于原文 |
| `ClaimVerdict` | 对单条关键结论相对于证据与原始来源的独立四值核查结论 | 仅独立核查角色可产出，结论性裁决须可追溯至原始核查文本 |
| `MethodEntry` | 用户沉淀在工作区级可复用研究偏好中的单条方法定义 | 缺席、不可读与条目不在库须三态如实区分，不得静默降级 |

## 二、本项目 ↔ DSH 官方 ↔ vendor/dsh 落点对照

| 本项目 | DSH 官方 | vendor/dsh 落点 |
|---|---|---|
| 研究角色（Lead/Scout/Analyst/Critic） | agent preset（0.1.7 起：`@deepseek-ai/dsh-agent-preset` 一条行，config.plugins 内声明 persona/skills/工具行；行文件 = `presets/<id>.patch.yml`） | `packages/preset/agent-preset` + `packages/preset/persona` |
| 研究团队 / 组队 | Agent Teams（DSH 0.3.0 原生具名 `subagent(agent_preset=...)` + 共享任务板；`dsh-base`/`dsh-web-app` 内置） | `packages/team/agent-team` + `packages/team/tool-agent-team` + `packages/client/ui-agent-team` + `docs/subsystems/agent-team.md` |
| 研究工人（一次性查证） | one-shot/continuable subagent（`dsh-tool-subagent`, spawn provider） | `packages/subagent/tool-subagent/README.md` |
| 研究方法论的载体 | skill（`presets/<role>/skills/<n>/SKILL.md`，硬隔离） | `packages/skill/skill-filesystem` |
| 研究执行图 / Wave | plan.md 的 **W<wave>.<index>**（W2 = Wave 2 分组，W2.1 = 层内节点，W2.1.1 = 内部拆解）；Wave 按 deps 计算；stage 由节点 kind 派生；旧 N/旧 flat W 只读 | `packages/deep-research-pack/content/templates/run/plan.md` + `src/lib/plan/plan-index.ts`（解析/问题提示）+ `src/lib/plan/plan-graph.ts`（Team 任务图）；[Note](../../notes/implemented/architecture/2026-10-22-w-wave-node-identity.md) |
| HITL1 / HITL2（两次人工停靠） | `ask_user_question` 的停靠面（工具行 = `@deepseek-ai/dsh-tool-ask-user`） | HITL1 = 三问卡 + 计划确认卡两段（`quick_factual` 豁免）；HITL2 = 终局审阅；操作 = [guides/run-ops.md §3/§4](../guides/run-ops.md) |
| web 搜索/抓取 | `dsh-tool-web` + search/fetch provider（本仓：DeepSeek Search API + 抓取回退 provider） | `packages/web/tool-web` + `web-deepseek-api`（`deepseek-search-api`）+ 本包 `deepseek-fallback-fetch`（本地 `web-fetch-http` → Fetch API）；选择 = [deepseek-search Note](../../notes/archived/feature/2026-10-27-deepseek-search-api-retrieval.md) / [fetch-fallback Note](../../notes/implemented/architecture/2026-10-27-fetch-fallback-provider.md) |
| 成品交付 | `present` 工具 explicit deliveries | `packages/deliverables/tool-present` + `client/ui-deliverables` |
| 读者版终稿 | reader-facing final（本仓原生；canonical 的派生压缩，不是第二份事实） | `final/readable.md` → `final/readable-vN.md`（同版交付件）+ lead 的 `reader-final` skill + node-gate 门C + [contracts/client-ui.md](../contracts/client-ui.md) 终稿页签双视图 |
| 研究工作区 | workspace / Session `cwd` | 用户目录；run bundle/方法库/归档在此；[contracts/run-forms.md](../contracts/run-forms.md) |
| 研究手册注入（content） | `ctx.systemPrompt.context()` 的 runtime context（包内文本） | `packages/deep-research-pack/src/content/` → `content/manual.md`；用户项目自己的 `AGENTS.md` 仍走 `agent-instructions`（冲突时项目优先） |
| custom profile | 用户自建的具名组装（`dsh.profile`） | `deep-research`：`--from-default-profile web` → 本包（DSH 0.3.0 已内置原生 Agent Teams）；不发布 profile 目录；D40/D41 |
| shipped template / application-owned profile | DSH profile 归属 | `web`/`headless`/`sdk` 等随 DSH 提供；`desktop` 归官方 Desktop；本包只用 custom profile |
| app surface | profile 起的 surface | 本包 = Web（`dsh.client.platform: web`）；Desktop 仅互操作；headless/SDK/ACP 不支持 |
| 启动行（startup row） | Host 插件行（bundle insert） | `packages/deep-research-pack/src/startup/`：读 `DEEP_RESEARCH_WORKSPACE`/设置文件 → 登记 Workspace → best-effort Lead 会话；D40 |
| deep-research 设置文件 | 发行方自有 home 文件（非 DSH Config/patch） | `$DSH_HOME/deep-research/settings.json`（工作区/上次会话；无秘密、可删）；GUI 另有一个 localStorage 提示键（设备级） |
| 项目研究默认 | workspace 用户数据文件 | `<workspace>/research-defaults.json`（depth/output/source；缺席 = 自动 = Lead 判断）；`research:defaults` 注入 + `/research-defaults` 唯一写路径；D50 |
| 六轴 | —（借用 26 语料；DSH 无此对象） | 检查表装置：运行时 / profile / patch 层 / app surface / Harness home+数据 / 生命周期；owner 表 = [contracts/run-forms.md](../contracts/run-forms.md) |
| 数据卡 | 每份事实分别记 owner / authority / source / mechanism-path / scope-key / readers / writers / rebuildability / retention | [pack README](../../packages/deep-research-pack/README.md) §Data；模板 = 91 |
| 产物 / artifacts | —（用户常用词） | = **run bundle**（`<workspace>/drt_<slug>/`）；不另建 artifact store，交付用 `present` 声明工作区文件 |
| **研究驾驶舱（Research Cockpit）** | —（本仓原生套件名）：观察面 client 套件（观察面伞下最频改的一件） | `packages/deep-research-pack/src/client/` + `src/lib/`；分层与构成正本 = [contracts/client-ui.md](../contracts/client-ui.md) |
| 开发 harness / 运行 harness | development harness / runtime harness（同一仓库的两面：前者让 agent 看懂、修改、验证自己；后者是运行侧框架） | 本仓两面并存：`packages/deep-research-pack/` 是 runtime 面，`AGENTS.md` + `docs/` + `notes/` + `.agents/skills/` + 门禁是 development 面 |
| 运行形态 M1/M2/M3 | run forms（安装 / 独立开发 / 移交） | [contracts/run-forms.md](../contracts/run-forms.md)；M1 = 安装形态（bundle + custom profile）、M2 = 独立开发、M3 = 移交；里程碑使用独立前缀 `MS1–MS3+`（[evaluation §3](../testing.md)） |
| 参与阶梯 | participation ladder（S0 组合 → S1 扩展点 → S2 capability seam → S3 core loop；前缀 S 与评估五面 L 分离，D27） | [guides/plugin-authoring.md §参与阶梯](../guides/plugin-authoring.md)（本仓版本：S0 配置行 / S1 preset+skill+观察面 client 面 / S2 尚无 / S3 归上游） |
| 审查判断标准 RS1–RS7 | —（本仓） | [contracts/review-standards.md](../contracts/review-standards.md)（前缀 RS 与参与阶梯 S0–S3 分离） |
| 程序化工作记忆 | procedural memory（可复用工作流 + 专门判断标准） | `.agents/skills/`（开发技能：换 pin / 加角色 / 写门禁 / 跑 run / 改轨道 / 交付自审 / 复现间歇缺陷——清单 = 盘上目录）——与随包 runtime skills（`presets/*/skills/`）严格分家 |
| plugin / bundle / profile | plugin = 导出 `apply(ctx)` 的模块；bundle = 编写与分发单位（`dsh.bundle`）；profile = `dsh --profile` 启动环境（`dsh.profile`）——**Nothing is both** | bundle = `packages/deep-research-pack/cordis.patch.yml`；profile = `runtime/harness-home/profiles/deep-research/`（`boot-run.sh` 经 `dsh plugin add` 安装；overlay 仅源码域冒烟用） |
| 配置行（bundle 行 / preset 行 / 工具行） | patch/overlay 的条目：`- id:` 定向替换、`- insert:` 新增（cordis.patch.yml 与 presets/*.patch.yml 的每一行） | [guides/plugin-authoring.md §词汇](../guides/plugin-authoring.md)——与 run bundle（一次调研的变量容器，见下行消歧行）无涉 |
| run bundle（一次调研的变量容器） | —（本仓原生概念，源头 = DEEP_RESEARCH_HARNESS run bundle） | 载体 = `research-workspace/drt_<slug>/`（契约 = 研究手册目录约定；契约版本 = `run.md` 的 `schema:` 整数，**旧形态**只有 `contract: YYYY-MM-DD`——D33 读兼容）；**消歧**：DSH "bundle 行"（cordis.patch.yml 配置行）≠ run bundle（一次调研的变量容器），后者禁缩写成裸 "bundle" |
| 独立预期（金标准） | oracle（测试判定的独立来源——刷新录制不许顺手改写判定标准；record/refresh ≠ 接受新行为） | vendor `docs/testing.md`（verify the world, not the self-report）+ `snapshots/AGENTS.md`；本仓载体 = snapshot-replay 的 C 层渲染金标准、persona / 工具表侧车、**终态世界树** `workspace.expected/`（record / `--update-expected` 都不碰它）+ [tests/AGENTS](../../tests/AGENTS.md)「fix fixtures, not normalizers」 |
| 归一化不动点（投影态 fixture） | normalization fixed point（入库 fixture 自身已是稳定形态：再投影逐字节不变；比对侧恒等，不靠句式正则擦易变值） | vendor `snapshots/AGENTS.md` + `dsh-session-snapshot` README；本仓载体 = [shared/replay-project](../../checks/lib/shared/replay-project.ts)（写入侧与比对侧同一函数；令牌 `{{cwd}}` `{{dsh-home}}` `{{repo-root}}` `{{gui-port}}` `{{session:N}}` `{{message:N}}`）· [snapshots/README §归一化不动点](../../snapshots/README.md) · [场景证据层对齐 Note](../../notes/archived/testing/2026-11-30-snapshots-vendor-alignment.md) |
| 回环脊柱 | loop spine（录制会话「既是输入也是输出」的结构半边：事件类型序 + `tool/call` name+callId + `turn/end` reason；剔回放 patch 刻意静音的 title LLM 簿记） | vendor corpus note；本仓载体 = [shared/replay-request](../../checks/lib/shared/replay-request.ts) `compareLoopSpine`，消费 = snapshot-replay A·spine |
| 真实组合 | real composition（经 Loader 与真实入口组合，只 mock 外部服务/非确定输入；mock-only 单测证明不了组合成立） | vendor `docs/testing.md`（test the real entry path）；本仓载体 = L1 真挂载 + L2 安装域 |
| 语义评审（对抗自审） | semantic review（意图-实现-文档-证据对齐的判断层，可由 agent 执行，不可机械化） | vendor `dsh-code-review` skill；本仓载体 = [reviewing-a-delivery](../../.agents/skills/reviewing-a-delivery/SKILL.md) + 收尾对账（[guides/dev-loop.md §4](../guides/dev-loop.md)） |
| 探针（probe） | —（开发/证据资产；DSH 无此 runtime 概念） | 根 `probes/*-probe.ts` + [guides/probe-playbook.md](../guides/probe-playbook.md)；头注六字段（状态/一句话/何时跑/档位/判据/不证明），索引 = `probes/INDEX.generated.md`；**不是第六个评估面** |
| 维护面（judge / show / operate） | —（开发面分类；DSH 无此对象） | 入口「主要产出什么」的三分：裁决 / 证据 / 持久状态；正本 = [policy.md](../policy.md)；**与 [evaluation](../testing.md) 的评估面 L0–L4 不同所指**（[维护面三分 Note](../../notes/archived/process/2026-11-16-maintenance-surface-taxonomy.md)） |
| `research_calc` | —（本仓 Host 工具；DSH 无此对象） | 零审批纯 TS 确定性计算器（`ratio` / `share_sum` / `rank_threshold` / `date_delta` / `text_stats`），无磁盘/网络/eval：`packages/deep-research-pack/src/host/research-tools/calc-tool.ts` |
| `bundle_preflight` | —（本仓 Host 工具；DSH 无此对象） | Critic 前只读确定性体检（引用锚点、跨文件漂移、僵尸 TODO/日期、`topic × lens` 覆盖矩阵），允许 `lead` / `critic`：`packages/deep-research-pack/src/host/research-tools/preflight-tool.ts` |
| `render_report_html` | —（本仓 Host 工具；DSH 无此对象） | 仅顶层 Lead 在 PASS + HITL2 冻结后将 `final/vN.md` 渲染为零 JS 自包含静态 HTML（拒覆写、严格转义）：`packages/deep-research-pack/src/host/research-tools/html-export-tool.ts` |
| `reviewSha256` | —（本仓校验字段；DSH 无此对象） | `review/readiness.json` 对审稿正文 `review.md` 字节计算的 SHA-256 绑定值；防读路径散文解析裂脑，无该字段仅作历史包兼容：`packages/deep-research-pack/src/lib/review/review-readiness.ts` |
| `MethodLibraryStore` | —（本仓客户端架构模式；DSH 无此对象） | 对齐 `RunSessionStore` 的 Layer-0 外部状态存储（`useSyncExternalStore`），用于收敛 `method-library/` 多 `useRef` 耦合与操作队列状态 |
| `mountCockpitBench` | —（本仓测试辅助概念；DSH 无此对象） | 基于 DSH W1 客户端原语（`applyClient` + `SlotRegistry` + `LocaleRuntime` + `RemoteMock`）的驾驶舱集成装配测试台，替代逐组件手传 mock |

> **退役词**：现行合同文档不使用 `插件即产品`、`产品 profile`、`产品形态`、`产品启动`、`产品设置`、<!-- term-policy: allow -->
> `产品用户`、`产品面`、`产品化`、`P0–P4`；`产品` 只作 DSH 形容词（product data / product stability /<!-- term-policy: allow -->
> product 可接受性）。历史用法与收口理由 = [release-model-terms Note](../../notes/implemented/process/2026-11-02-release-model-terms.md)。
