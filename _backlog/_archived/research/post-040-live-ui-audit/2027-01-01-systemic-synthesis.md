---
topic: post-040-live-ui-audit-systemic-synthesis
intent: 把本轮 0.4.0 后真 e2e 逐页巡检的 14 项观察收敛为少数体系性根因，列出待拍板的解决选项与建议顺序，不在本轮直接修复
---

# 体系性归因与解决选项（待拍板）

> 上级题名页：[README.md](README.md) · 事实与证据：[2027-01-01-live-audit-findings.md](2027-01-01-live-audit-findings.md)
> 本文不是修复卡，也不是已批准方案；它是给用户拍板用的“问题族 → 机制 → 选项 → 代价”对照。

## 0. 一句话

本轮最值得处理的不是 14 个孤立现象。最核心的是 **4 个“事实不同源”**：运行是否还在推进没有单一模型；交付是否可验收没有单一模型；plan 节点由谁映射没有随 0.4 迁移；浏览器/启动/写盘这些边界各自复制了一套假设。其余几类多是旧类或上游边界；界面文案问题大多是这些事实层没有对齐后的表层症状。

## 1. 归因矩阵

| 类 | 现象（F 编号） | 共同机制 | 是否 0.4 新引入 |
|---|---|---|---|
| **C1 原生 subagent 的活性/所有权** | F02、F03 | 0.4 删 workflow 后，正常路径是 Lead 派 `research-worker` 后结束回合；运行态、watcher、侧栏仍主要看 `turnOpen`，没有把 `liveSubagents` / `subagent-settled` 纳入同一活性模型 | **是**（迁移直接触发） |
| **C2 浏览器会话启动知识重复** | F01（及 F12 的并发写相邻） | `hitl-answer` 自己维护遮罩/定位/固定等待；共享 `dismissPreviewNotice` 已适配 0.4 中文「继续」，私有循环没适配 | **是**（0.4 版本化 onboarding + 中文标签触发） |
| **C3 plan↔执行映射数据源未迁移** | F04 | plan 的 `task_id` 按新契约对 worker 写 `—`、worker 不进 Team 板；图谱仍只按 `task_id`/`agentTeam` 映射，不消费 `subagentCatalog` | **是**（观察侧遗漏） |
| **C4 交付/验收/验证链的真相分层** | F08、F09、F10、F12、F14；F11 为上游归属边界 | `present`（交付见证）、`run-accept`（验收）、`review.md` 合同、`audit.md` 生成顺序、静默区审计、Lead 终局自述各自成立，但界面/终局自述只消费其中一部分；自动代答甚至可在已知红门下继续 | 部分新（quick_factual 的覆盖表/静默区、audit 顺序、自动交付闸），部分旧（F10 当前工作稿、F11 归属） |
| **C5 运行生命周期词表与资格过滤** | F06、F07、F10 | “目录存在 / 有 final / 已交付 / 已验收 / 审查异常 / 仍在飞 / 同版副本”在不同组件里各判一次；方法库按目录名、档案面按覆盖/异常、状态页按 turnOpen 推 | 旧类为主；0.4 未清 |
| **C6 启动预算是阶段总和** | F05、F13 | profile 重建、web 启动、probe 共用 120s；高负载下重建刚完成就被收束；复用当前 profile 后旧 0.3 会话可读，但标准升级路径仍被截断 | 旧类（上轮 F13 同类），0.4 继续复现 |
| **C7 bundle 文件写者并发** | F12 | `hitl-answer` 在答案后写 question/journal 的代理模拟行；Lead 同时继续写同一文件，读后写保护触发 `file changed since it was read` | 旧接缝；本轮在 HITL2 两次命中 |
| **C8 工作区改动归属** | F11 | `workspace/changes` 以 git repo 根为范围；研究工作区嵌在宿主仓时，巡检代理写入 `_backlog` 被算进 Lead | 旧边界（上轮 F08），非本包可单独修 |

### 1.1 哪些是 0.4 迁移的直接欠账

- **C1**：F02/F03 是 0.4 原生 subagent 路径的正常态，不是模型慢。
- **C2**：F01 是 0.4 版本化预览说明与中文标签的衔接缺口。
- **C3**：F04 是写侧已迁移、读侧（图谱）没迁移。
- **C4 的新部分**：quick_factual 的 review 覆盖表/静默区纪律与交付验收顺序；它们不一定是 0.4 新语义，但在新执行路径上更容易暴露。

### 1.2 哪些是旧类，不要伪装成新发现

- F05/F13（启动 120s）、F06/F07（生命周期词表/档案重复）、F10（同版仍标当前工作稿）、F11（workspace/changes 归属）都能在上一轮或更早找到同形记录。它们仍值得处理，但应并入体系化方案，而不是按“0.4 新 bug”另开一串卡。
- F12（provenance 写 vs Lead 编辑）是长期存在的接缝；本轮只是有了更清晰的两次现场。

## 2. 解决选项（先谈机制，不谈具体补丁）

### C1 · 给“run 还在推进”一个唯一判定

**现状**：`watch-run` 用 `turnOpen && !stalled` 判 RUNNING；`liveSubagents` 非空但 `turnOpen=false` 时它判 TIMEOUT；`run-e2e` 因此 wake；侧栏又用 `turnOpen` 推「未完成 · 点此继续」。每个消费者各自拼。

**选项**：
- **A. 最小止血**：所有消费者把 `liveSubagents.length > 0` 视为 RUNNING；watcher 在 worker 活跃时不 wake，侧栏显示「正在等待队员」。代价小，但 `goal`、`wait_agent`、后台 critic、其他异步活动仍可能漏。
- **B. 统一投影（推荐方向）**：在 Host/客户端共享一个 `RunActivity` 投影，输入至少包括 Lead turn、live subagents、待处理 subagent 通知、goal 状态、HITL、delivered/accepted；输出一个 closed union（例如 `lead_turn | workers_running | waiting_for_workers | hitl | settled | stalled`）。`watch-run`、`run-e2e`、侧栏、状态页、图谱都只消费它。代价是契约/测试面变大，需要真回放夹具。
- **C. 完全交给 `goal-round-driver`**：watcher 只观察、不主动 wake。代价是并非所有 run 都有 goal，且 UI 仍需要显示状态；不能单独解决 F03。

**判断**：A 可作为短期护栏，但若不把 B 的单一事实层建起来，下一个异步源还会复发。B 需要先定“谁是主事实”：`subagent/settled` 通知、`wait_agent`、`goal-round-driver`、`turnOpen` 的优先级。建议以 `subagentCatalog` + 会话事件的活子代理为准，`turnOpen` 只是其中一个输入，不是总开关。

### C2 · 浏览器启动只留一个 owner

**现状**：`checks/lib/shared/web-ui-nav.ts` 的 `dismissPreviewNotice` 已经覆盖中英 `继续 / Continue / 我知道了 / Got it`；`tools/channel/hitl-answer.ts` 自己又写了一份只认后三者的循环。F01 的直接修复很简单，但“下一次新增弹窗/改标签”会再次漂移。

**选项**：
- **A. 让 `hitl-answer` 调用共享 `dismissPreviewNotice`**，删掉私有循环。代价最小，立刻消除已知漂移。
- **B. 抽一个浏览器会话适配器**：`openChannelSession → dismissOnboarding → locateSession → waitForCard`，所有浏览器驱动（hitl-answer、client-load、run-driver probe）共用。代价是重构探针面，收益是以后改 DSH onboarding 只改一处。
- **C. 仅补一个「继续」标签**：最便宜，但不解决两份 owner，下一次还会漏。

**判断**：A 是必须的止血；B 是体系化方向。B 的验收不应是“能点掉弹窗”，而是用中/英/新版本号三个 onboarding fixture 证明同一适配器都能关，且不会误点问询卡的「继续/提交」。注意共享 helper 自身也有“标题在场才点”的保护，不能为了省事退化成盲点文本。

### C3 · plan 节点到原生 worker 的映射源

**现状**：`team-assembly/SKILL.md` 明确 `research-worker` 不进 Team 任务板；`content/templates/run/plan.md` 明确这类节点 `task_id` 写 `—`；`ResearchGraphTab.tsx` 却仍只从 `agentTeam` 投影和 plan `task_id` 做映射。结果正常路径 4/4 未映射、Team 0。

**选项**：
- **A. 在 plan 节点上增加显式 `worker` / `cell` 字段**（如 `worker-official`），图谱按 `subagentCatalog` 的 name/label 精确匹配。优点：不依赖 Team 任务板、可验证、与一 cell 一 worker 的现行路径同构；代价：plan 六列表/模板/技能/解析器/测试同步。
- **B. 从 `subagentCatalog` 的 label/description 猜**（例如 “T1×official”）。优点：不改 plan；代价：标题一改就断，和现有“禁止按数字后缀猜”的原则冲突，不建议作为主方案。
- **C. 明确“worker 节点不映射”是正常态**：图谱对这类节点显示“由原生 worker 执行，不提供任务级映射”，不再报“缺口”；只有 named teammate / Team task 才映射。优点：诚实、改动小；代价：图谱失去 worker 节点的完成态，只剩 plan 结构和成员 chips。
- **D. 恢复 Team 任务板镜像**：让 worker 也建 task。与 0.4 迁移的“worker 不进 Team 板”决定冲突，除非用户重新拍板。

**判断**：推荐 A（显式映射）作为目标；C 可作为过渡的诚实降级；不建议 B。需要用户决定“推理脉络是否必须显示 worker 节点的进度”，还是可以接受“原生 worker 节点只显示结构、不显示任务态”。

### C4 · 交付、验收、门禁与自述的真相分层

**现状**：`present` 成功就触发 `run-e2e` 的 `RUN-SETTLED` 和 UI 的「已交付/研究报告」；`run-accept` 可以因为两道真红拒绝落 `delivered.json`。Lead 的终局自述虽然提到 audit.md/delivered.json 由操作侧 run-accept 落盘，但只泛称待办，同时写「Critic 三轮 PASS、bundle_preflight CLEAN」，没有带出这两道红。操作侧必须知道 `evidence-audit --write` 要先于 `run-accept`，且要带对 `--sessions`。

更危险的是代码级路径：`run-e2e --auto-hitl2` 在代答前跑 `runGates` 却不检查返回值；`hitl-answer` 的交付闸只看 `review/readiness.json`，不看 node-gate/silent-zone，因此门红也可自动定稿。另有一条根因：`review_submit_readiness` 不校验 `topic × lens` 覆盖表（覆盖表 parser 只在 `checks/lib/gates/review-contract.ts`），Critic 可以先提交 PASS，直到交付后 node-gate 才发现。

**选项**：
- **A. 只修操作顺序/文档**：`run-e2e` 在 node-gate 前调用 `evidence-audit --write`（带实例 sessions），`run-accept` 的预检顺序调整；UI 不动。代价小，但用户仍会把“已交付”看成“已验收”。
- **B. UI 显式区分 delivered / accepted**：交付后显示“已交付（验收待办/验收红）”，`run-accept` 的结果进入可观察面；用户能看见红项。代价：产品状态面增加，需定义 acceptance 的权威与用户责任。
- **C. 把两道真红作为内容合同问题单独修**：Critic 补 topic×lens 覆盖表；Lead 静默区零播报。它们是本轮 run 的真实违约，不是 UI 问题；但只修这两个具体输出，下一次还会漏。
- **D. 系统化“交付前合同自检”**：把 Critic 的 review 覆盖表、Lead 的静默区纪律、`evidence-audit --write`、`run-accept` 作为同一交付序列的强制步骤；终局自述必须带门禁结果；`run-e2e` 与 `run-accept` 共享同一序列。代价是流程/工具面重构，收益是“界面/自述/门禁”三者同源。
- **E. 把覆盖表校验前移到 Critic 提交期**：把纯 `coverageIssues` 从 checks 收进 pack 的 review 领域模块，让 `review_submit_readiness` 与 node-gate 共用；PASS 缺表直接拒写。这样 Critic 不会带着缺表进入 HITL2。代价是跨层搬迁与测试；收益是把“交付后才发现”的红前移。
- **F. 自动代答硬阻断**：`--auto-hitl2` 必须先按正确顺序跑 `evidence-audit --write`、node-gate、silent-zone，并检查结果；任一红/未跑则停止，不得调用 `hitl-answer`。补一条“红门下不得自动定稿”的反证测试。

**判断**：D/E/F 是方向；A 是立即的止血；B 需要用户先定“验收红是否属于用户可见状态”。C 本轮的两个具体红不能忽略，但它们应作为 D/E 的输入/测试样例，而不是另开两张只修本次输出的卡。F14 的自动代答路径应在任何 UI 美化之前先关掉。

**注意**：本轮 `evidence-audit` 本身 CRITICAL 0，`protocol-audit`/`path-hygiene`/`secret-scan`/日期都 PASS；两道红是 review 合同与静默区纪律，不是证据链伪造。不要把“已交付”说成“证据链坏了”。

### C5 · 运行生命周期词表与资格过滤

**现状**：方法库“读取已完成研究”按目录名列出在飞 run；研究档案在异常态把 active run 也列出并挂“冲突/进行”chip；状态页同文仍写“当前工作稿”；“补位/全部”是设计词。它们看起来是 UI 文案，实际是多个组件各自定义“什么算完成/什么算可读/什么算可沉淀”。

**选项**：
- **A. 只改文案**：把“读取已完成研究”改成“读取研究”、把“补位”改成“其余”。便宜，但过滤仍然会把在飞 run 列出来。
- **B. 建一个 `RunEligibility` 纯折算**：输入 run 目录、delivered/acceptance、readiness、session 覆盖、final/vN 与 final.md 哈希；输出 `active | delivered | accepted | anomalous | archived | same_as_delivered` 等只读标签。方法库、档案、状态页、终稿页签都消费同一折算。代价是契约/测试，收益是 F06/F07/F10 一起消失。
- **C. 档案面只放“未覆盖”，异常另设入口**：把“补位”改为明确的异常收件箱/研究档案两态；保留 active run 的异常提示，但不再与“进行中”重复。需要产品口径。

**判断**：B 是体系化方向；A 只是表层。C 需要先回答 F07 的口径：研究档案是否兼做异常收件箱？如果是，名称与 chip 应改；如果不是，active run 不应出现。

### C6 · 启动预算分阶段

**现状**：F05/F13 都是 120s 总预算把 profile 重建 + web 启动 + probe 算在一起；高负载下构建刚完成就被 SIGTERM。重试可能成功，但“一条 up 自愈”的承诺不成立。

**选项**：
- **A. 简单延长总预算**（例如 240s）：便宜，但负载高时仍可能失败，且失败前要等更久。
- **B. 分阶段预算 + 可恢复**：profile 重建、web 启动、probe 各自有预算；重建完成即持久化阶段，下一次 up 从已完成的阶段继续；错误消息指出当前阶段。代价是启动状态机，收益是可诊断、可恢复。
- **C. 把重建交给显式命令，up 只负责已准备好的通道**：更可预测，但用户多一步；与“一条 up 自愈”的现有承诺冲突。

**判断**：B 最稳；A 只能当临时缓解。迁移态已通过“复用当前 profile”的捷径验证旧会话可读，但标准升级路径仍在 120s 处被截断；这正说明 B 的验收应使用假时钟/慢构建，而不是靠真机等。旧会话打开时的 `changes.summary` 404 是另一个读面残余，需与启动预算分开看。

### C7 · bundle 文件写者并发

**现状**：HITL 代答后，自动化写 provenance，Lead 同时继续编辑同一 question/journal；读后写保护触发两次 `file changed since it was read`。Lead 能恢复，但每次自动代答可能多一轮工具错误。

**选项**：
- **A. 只让 Lead 重读**：当前行为，靠模型恢复；不保证每次都能恢复。
- **B. provenance 写入与 Lead 回合串行化**：由 hitl-answer 把 provenance 作为答案的一部分交给宿主/Lead 在下一个回合开始时合并；避免两个写者同时改同一文件。代价是协议/工具面改动。
- **C. bundle 级写租约/版本令牌**：所有写者读后写前校验版本，冲突时显式重试；更通用，但改动大。

**判断**：B 更贴合现有“答案落地后记账”的语义；C 是更通用的长期方案。本轮先记录，不与 UI 类混在一起修。

### C8 · workspace/changes 归属

**现状**：`workspace/changes` 用 git repo 根，研究工作区嵌在宿主仓时，巡检代理写 `_backlog` 会被算进 Lead 的“已编辑 7 个文件”。这是上轮 F08 的同形，不是 0.4 新 bug。

**选项**：
- **A. e2e/开发实例移到仓外独立 git 根**：立刻消除巡检自身污染；不解决真实用户把研究工作区放在 git 仓内的场景。
- **B. 产品层按 workspace 子树限定 changes**：更正确，但属于上游/vendor 语义或需要产品侧过滤；本包不能单方面改 vendor。
- **C. 显式标注“仓库级改动，不全是本会话”**：诚实降级；需要 UI 空间。

**判断**：先按 A 修 e2e 夹具/实例位置，B 作为上游议题；不要把它包装成 0.4 新发现。

## 2.9 落地面：现在能安全做什么，哪些还不能拍板

这轮把“问题存在”推进到“接缝在哪里、哪些改法可验证”。结论分三档：

### A. 证据强、接缝小、可以安全落地的第一刀

- **C1 watcher**：`runStateOf` 已经返回 `liveSubagents`，并且 `runSettled` 已经把“子代理未落定”纳入；缺的只是 `watch-run` 的 RUNNING 条件。用本轮前缀重放（seq ≤ 204）得到 `turnOpen=false`、`liveSubagents=2`、`runSettled=false`、`health.stalled=false`；候选谓词 `turnOpen || liveSubagents.length > 0` 判为 RUNNING。改动面是 `watch-run` 的一个条件 + 回归测试，不是新协议。
- **C2 首答**：共享 `dismissPreviewNotice` 已覆盖「继续」；私有循环缺失。第二次 `not-in-scope` 的最可能原因是固定 6s 等待在当时的负载下没等到会话行（现在同一操作 0.85–2.5s 可见；当时主机 load≈43）；`hitl-answer` 的 `sidebarMissVerdict` 无法区分“页面未就绪”和“会话不在范围”。最小安全改法是共享关闭 + 等待行谓词（而不是固定 sleep）+ 把诊断改成“未就绪/不在范围”二分。
- **F14 自动交付闸**：代码级已确认 `--auto-hitl2` 在 `runGates` 返回后不检查结果，`hitl-answer` 的交付闸也不看 node-gate/silent-zone。把“任一门红/未跑 → 不得自动调用 hitl-answer”做成硬阻断，是低风险的安全补丁；它不需要先解决 UI 验收口径。

### B. 问题已足够确定，但落地前需要一次产品/设计拍板

- **C1 UI 传播**：状态页已经通过 `useStatusFeed`/`subagentCatalog` 显示“研究推进中/组队”；侧栏行与顶栏胶囊仍只看父会话 `running`/`open turn`。数据是有的（`subagentCatalog` + 子会话 `running`，或扩展 `researchRun` 投影折 `subagent/catalog` + `subagent-settled` 通知），但“侧栏该写‘正在等待队员’还是仍写‘进行中’”“是否扩 `researchRun` 字段”是产品/契约选择。
- **C3 图谱映射**：plan 解析器已支持可选列（`PLAN_COLUMNS`）；新增 `worker`/`cell` 字段需要同步解析、验证、模板、技能、图谱模型与测试。图谱已有 `subagentCatalog` 和 worker chips，技术上可做；但“是否必须显示 worker 节点进度”是产品选择。另一个更小的选择是把 worker 节点明确标为“原生 worker 执行、不提供任务级映射”，不再报缺口。
- **C4 覆盖表前移**：`review_submit_readiness` 目前只校验 review 非空、判定行、final 哈希与 claim 覆盖，不校验 `topic × lens` 覆盖表；覆盖表 parser 只在 `checks/lib/gates/review-contract.ts`，产品包不能直接引用。要让 Critic 在提交期就被拒，需要把纯 parser 收进 pack 的 review 领域，让 review 工具与 node-gate 共用；这是跨层重构，证据强但改动面比 A 大。
- **C4 验收 UI / 自动交付顺序**：`run-e2e` 的门顺序、`run-accept` 预检不写 audit.md、`present` 后 UI 显示“已交付”而 run-accept 可红，这些都是真实断层；但“用户是否必须看到 acceptance 红”“delivered 与 accepted 是否在产品上分开”需要产品口径。F14 的硬阻断可以先做，UI 分层后做。
- **C6 启动预算**：两个 120s 定时器（`run-driver.startOwnedChannel` 与 `start-channel` 的 banner timer）把重建与 web 启动算在一起；标准迁移路径连续 3 次被截断。根因清楚，但“分阶段预算/可恢复状态/显式重建”是设计选择，不是单行改常量。
- **C5 生命周期词表**：方法库/档案/状态页的过滤与标签需要 `RunEligibility` 一类单一折算；F07 的“研究档案是否兼做异常收件箱”必须先定。

### C. 仍不够确定、不要现在动手

- **F13 旧会话 `changes.summary` 404**：旧 0.3 会话已能列出、打开、读 final；打开时出现 1 个 404，changes 摘要卡缺失。它与旧日志缺少 0.4 `environment/change`、changes 端点语义或 profile 捷径的关系还没定根因；先记录，不修。
- **C7 provenance 并发**：Lead 能靠重读恢复；要决定“写者串行化”还是“版本令牌”，当前证据只到“会发生、会恢复”，还不够选长期方案。
- **C8 workspace/changes 归属**：是上游 repo-root 语义；先把 e2e 实例移出宿主仓，产品层是否限定子树另议。
- **HITL2 的「跳过」**：上游通用问询行为；本轮没有验证“跳过并提交”后 Lead 如何解释空答案，不应凭 UI 外观定缺陷。

### 我的信心判断

- **对“问题存在与根因”**：C1/C2/C3/C4/F14 已足够高；C6 高；F13 的读取路径高，404 低。
- **对“现在安全落地”**：A 组（C1 watcher、C2 首答、F14 硬阻断）已足够；B 组需要用户先定口径/策略；C 组不要动。
- **不建议**把 14 项一起改。先做 A 组，把“自动交付不会越过红门”和“正常等待 worker 不会被当超时”关掉，再谈 UI 图谱与验收分层。

## 3. 建议的处理顺序（待用户拍板）

不是“14 个 bug 一条条修”，而是按事实层排序：

1. **先保真相**：C1（活性单一模型）+ C2（浏览器启动单一 owner）+ C4（交付/验收/门禁同源）。这三类直接导致“系统说完成了/在跑，但实际不是”。C1/C2 是 0.4 直接欠账，C4 是本轮最响的验收断层。
2. **再保可解释**：C3（plan 映射）+ C5（生命周期词表/资格）。它们不阻断研究，但让图谱、档案、方法库说真话。
3. **再保韧性**：C6（启动分阶段）+ C7（写者并发）。它们是旧类/基础设施，修完不会改变产品语义，但会减少“重跑才行”“多一轮工具错误”。
4. **边界记录**：C8 作为上游/夹具边界，不在本包单独造补丁。

**建议的第一批“体系化验收”**（不是本轮实施，只是拍板后的验收口径）：
- 一条 recorded/replay 的 Lead 会话：Lead 派 2 个 worker 后 `turnOpen=false`、`liveSubagents=2`，watcher 不 wake、侧栏不写“点此继续”、状态页显示“worker 活跃”；worker settled 后状态自然转回。不得用真模型/固定 sleep。
- 一条 fresh browser 的 HITL：中/英 onboarding 两种标签都能由同一个适配器关闭，且不误点问询卡的提交。
- 一条 quick_factual + 有 lens 的 run：Critic 覆盖表在场；静默区 0；`run-e2e`/`run-accept` 的门顺序自洽，UI 与终局自述能看到同一红绿。
- 一条方法库/档案夹具：在飞 run 不出现在“已完成研究”可选来源；同文 `final.md` 与 `final/v1.md` 不再标“当前工作稿”；异常 active run 在档案面出现时有明确名称与 chip。
- 一条慢构建假时钟：profile 重建慢于旧 120s 总预算时，up 仍能按阶段完成或明确停在哪一阶段，不把已完成的构建丢掉。

## 4. 需要用户先拍的几个口径

1. **C1**：是否接受“原生 worker 活跃 = run RUNNING”作为唯一主事实？还是希望 watcher 只看 Lead 回合、worker 完全由 `goal-round-driver` 管？
2. **C2**：是否同意把浏览器 onboarding/定位收成一个共享适配器，而不是在 `hitl-answer` 里补一个「继续」？
3. **C3**：推理脉络是否必须显示 worker 节点的进度？若必须，选显式 plan `worker` 字段（A）还是恢复 Team 镜像（D）；若不必，是否接受“worker 节点只显示结构”的诚实降级（C）？
4. **C4**：`run-accept` 是操作侧验收还是用户可见状态？若用户可见，UI 应如何呈现 delivered-but-not-accepted？本轮的两道真红（review 覆盖表、静默区播报）是否按内容合同先修，再谈 UI？
5. **C5**：研究档案是否兼做异常收件箱？若是，是否改名/加解释；“读取已完成研究”是否应只列 delivered/accepted？
6. **C6**：启动是“分阶段可恢复”还是“简单延长总预算”？前者改动大但更稳。
7. **C7/C8**：写者并发与 workspace/changes 归属是否进入本轮范围，还是作为上游/后续项？
8. **F14**：是否同意先关掉 `--auto-hitl2` 的红门自动定稿路径（任何门红/未跑 → 硬停），再谈 UI 验收分层？
9. **C4 覆盖表**：是否同意把纯 `coverageIssues` 从 checks 收进 pack review 领域，让 `review_submit_readiness` 与 node-gate 同源前置拒绝？这会增加跨层改动，但能把“交付后才发现”前移。

## 5. 本轮未做 / 未证明

- 未改产品代码、未开 bug/issue 卡、未提交；只落了研究题、发现页与本页。
- 旧 0.3 会话的读取/呈现迁移已在“复用当前 profile”的捷径下通过；标准升级启动路径仍被 120s 截断，不能写“标准迁移通过”。旧会话的 `changes.summary` 404 只记录、未定根因。
- 未做 rerun 版本切换、HTML/brief、归档后回看、专注阅读完整退出路径；这些是下一轮或后续实验。
- 未测试 HITL2「跳过并提交」后 Lead 的行为；未把它定为缺陷。
- 没有把 0.4 新问题与旧类混在一起：C1/C2/C3 是 0.4 直接欠账；C4 部分新；C5/C6/C7/C8 有旧类来源。

## 6. 证据入口

- 发现与逐项证据：[2027-01-01-live-audit-findings.md](2027-01-01-live-audit-findings.md)
- 原始运行态（gitignored）：`runtime/dsh040-ui-audit/`、`runtime/instances/dsh040-ui-audit/`、`runtime/instances/dsh040-migration-ui/`、`runtime/dsh040-ui-audit-*.log`
- 代码面（只读参考）：`tools/channel/hitl-answer.ts`、`checks/lib/shared/web-ui-nav.ts`、`checks/lib/channel/run-e2e.ts`、`probes/analyze/watch-run.ts`、`packages/deep-research-pack/src/client/research-graph/internal/ResearchGraphTab.tsx`、`packages/deep-research-pack/presets/lead/skills/team-assembly/SKILL.md`、`checks/lib/gates/review-contract.ts`
