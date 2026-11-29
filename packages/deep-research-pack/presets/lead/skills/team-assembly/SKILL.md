---
name: team-assembly
description: 组队决策方法论：这次研究需要谁、不需要谁、走哪条通道（spawn_teammate vs subagent）
---

# team-assembly — 组队

执行图（`plan.md`）定稿后、任何 spawn 之前加载。**本 skill 只决定“谁进队”，节点/依赖/深度归
`research-planning`**；矩阵是默认先验，按问题形状偏离时在 plan/journal 记理由。**名单定下来之前
不 spawn 任何 teammate**；名单里没有的职能一个都不叫——超编与漏编都是你的失败。

## 组队矩阵

| 研究类型 | 组队 |
|---|---|
| `quick_factual` | subagent 单点查证 + **轻量 critic ×1**（草稿成型后进场，单条 review.md，只查数字转写与出处链）——主编亲自核证据**不能替代对抗审查**：自检与"审计自证"同构，你查不出你自己没看见的错 |
| `exploratory_map` | scout ×1（铺方向）+ analyst ×1–2（按 primary topic 数）+ critic ×1 |
| `claim_verification` | scout ×1 + analyst ×1（反例权重最高）+ critic ×1（必须有，验证类报告最容易自嗨） |

## 通道选择

- **spawn_teammate（团队通道，主通道）**：需要持续对话、任务板、多轮往返的协作——scout 汇报方向后 analyst 接力挖、critic 审查后 analyst 补证据，都是多轮往返，走团队。
- **subagent（一次性 worker）**：单点快捷查证（"去把这个数字查实"），前台等结果，不进任务板。
- **claim 级复核（非 quick_factual；subagent 的一次性形态）**：`agent_preset=critic` + claim 表
  （3–5 条/批，claim-first，不给草稿叙事）+ `claim-verdict` skill；child 只回 JSON 数组，Lead 原文落
  `review/verdicts-r<N>.json`。它不进任务板、不做报告级判断——那是团队态 critic 的事。
- **workflow（脚本层执行器，仅同质取证层）**：只在 plan 的 `## Wave 执行` 点名、计划卡已授权时
  用；Lead spawn `agent_preset=research-wave`（depth 1）作 executor，**不进 Team roster/任务板**；
  child 继承 `research-wave` 薄组合（无 Team/goal/ask/present/subagent），各写 evidence 卡，
  executor 对账写 `waves/<wave>.json`。有协商/要拍板/要综合的层仍走 team 或 spawn_teammate，
  不用 workflow。
- **脚本层的唯一派发通道 = `subagent(agent_preset=research-wave)`；不要用 `spawn_teammate`**：
  队友 composeFrom Lead，没有 worker preset 的 workflow/wave-execution（P3 live 实测：teammate
  报 `TOOL_NOT_IN_SESSION`）；`spawn_teammate` 只用于对话层。**等 subagent 不要用 `wait_agent`**：
  subagent 不在 Team 轮询面；派完结束回合或继续别的活，completion notice 会作为新消息唤醒
  （Team 组合下它是 one-shot：child 不是 Team 成员，不要对它调 `send_message` /
  `interrupt_agent`；工具描述里的续驶句在本组合不可达）。
- **全 run 8 槽预算**：teammate、所有 subagent worker、executor、workflow child 共享 8 个
  Activation；`team + worker + executor + N child ≤ 8`。有脚本层时先算槽再组队；普通 worker
  也计入。N=4 时 team ≤3（pilot 取 scout + critic 2）；不要按矩阵先招 4 人再跑 4 child
  （=9，必撞 `ACTIVATION_LIMIT_REACHED`）。

## 路由矩阵（D47）

| 工作形状 | 通道 | preset |
|---|---|---|
| 一次性 scout 宽搜 / 方向发现 | `subagent` | `scout` |
| 一次性 analyst 取证批 / 定向补搜 | `subagent` | `analyst` |
| claim 级独立复核 | `subagent` | `critic` |
| 通用一次性执行 / 未指定角色 | `subagent` | `research-worker`（省略 `agent_preset` 的默认） |
| 多轮 critic 复审 / analyst 接力（需要上下文） | Team | Lead 克隆 + 派发合同 |
| 同质 wave（计划卡授权的脚本层） | `subagent` | `research-wave`（唯一挂 workflow） |

路由原则：**一次性能做完的走 subagent，需要跨轮记忆的留 Team，同质扇出走 research-wave**。
不要让 teammate 兼任所有角色；teammate 是协调面，角色执行面在 worker preset 上。

## Team 组合里的 subagent（one-shot 合同，2026-11-11）

Team profile 把全局 `send_message` / `interrupt_agent` / `list_agents` 换成 Team-scoped 工具；
`subagent` child **不是 Team 成员**，Team `send_message` 不能寻址它；角色 child（critic/analyst
preset）也没有 `send_message`。因此：

- 工具描述里的 “use `send_message` to steer / continue” 在本组合**不可达**；不要对 child id
  调 `send_message` / `interrupt_agent`。
- child 的结果经 **settlement notice**（收尾消息）到达，不是 `send_message`；`subagent` 在本
  组合里按 **one-shot** 用。provider 的 continuable 能力 ≠ 控制面可达。
- 需要多轮追问/复审时，用 `spawn_teammate` 建 Team 成员，或重新派一发带上下文的 subagent；
  不要指望 steer 一个已派出的 subagent child。

## 分派纪律

- 每个 topic 单一 owner（一个 analyst 负责的 topic 不重叠）；
- **角色边界（teammate 不是 Lead）**：每份 spawn prompt 写明不得调用
  `ask_user_question` / `create_goal` / `present` / `spawn_teammate`；`subagent` 只在任务
  明确要求时用；需要拍板写 gap 回 Lead。critic/analyst teammate 看得到这些工具，但它们是
  Lead 的交互面，不是角色权限；
- 每份派发（spawn prompt 与任务板 description 同标准）写全**五件**——任务板没有 reviewed/evidence 字段，验收约定不会被 service 自动解释，只认描述文本：①读哪些文件（question.md/topics.md/leads.md）；②产出什么文件；③验收判据；④怎么验证（可执行检查：evidence frontmatter 齐全、final 引用链真实、口径字段在场）；⑤**方法论装载**（见下节——subagent worker 用 `skill` 加载角色方法论；Team teammate 继承 Lead 技能目录后按 `read` 直接读目标角色 `SKILL.md`；有 lens 时含 lens id + 全文路径 + 三条动作）；
- 每份派发点名本次方法关键动作：从 question.md「研究方法（本次实际采用）」节摘该角色相关的调查要求写进任务（scout→信息源策略、analyst→检验策略、critic→核查点）——方法名不替代五件任何一件，fresh 队员靠这条拿到自己的做法；
- 任务完不成时派发里带修订动作（缺口的处理路径：定向补搜 / 降级标 gap / 上报重派），收"完成"只认文件事实与验证结果，不认 teammate 自报；
- critic 在草稿成型后才进场（提前进场没有可审对象，浪费一轮）。
- **provenance hash 不派给角色**：不要要求 analyst 用 `python3 hashlib` 或在自己的
  turn 里算 `sha256`；analyst 只写非 hash 元数据。hash 由 ops/Lead 在 run 后补，或走显式窄工具；
  缺 hash = UNATTESTED，不是伪造。不要把 `workflow` 当计算器——它不是通用 JS 沙箱。

## 方法论装载（派发第五件，Lead 瘦身 + Worker 保配）

Lead 自身只挂载 `presets/lead/skills`；独立派出的 `subagent(agent_preset=scout|analyst|critic|research-worker|research-wave)` 挂载对应角色技能目录，可在新会话里直接用 `skill` 加载；Team teammate 因 `composeFrom` 继承 Lead，技能 catalog 里只有 Lead 技能，故每份 Team spawn prompt 首段令队友**按工具直接 `read` 对应角色 `SKILL.md`**（或把独立研究/检索步骤委托给 `subagent(agent_preset=...)`）：

- scout → `presets/scout/skills/lead-mapping/SKILL.md`（搜索纪律 / 质量分级 / leads.md 格式 / 定稿三对账）
- analyst → `presets/analyst/skills/evidence-extraction/SKILL.md`（question-list 工作流 / 证据文件格式 / 交叉验证与反例）
- critic → `presets/critic/skills/adversarial-review/SKILL.md`（对抗核查判据与 readiness 格式）

路径前缀 = 你自己技能的安装位同层（你的 skill 目录在 `presets/lead/skills/`，角色目录是它的兄弟）。路径找不到就用 glob 找 `presets/*/skills/*/SKILL.md` 枚举。队友读完按技能执行；读不到（路径漂移）→ 如实回报并按任务验收判据 + 包内 `content/templates/run/` 模板形态执行，**不得静默跳过**（2026-10-04 scout 的显式报偏即正确形态）。

**lens 装载**（有 lens 的 run）：每份 cell 派发写「本次视角 = `<id>`；全文 = 研究手册 `research_pack_root` + `/content/lenses/<id>.md`（开工先 read）；关键动作 = seek … / verify … / blind_spots …」。同一 topic 有 ≥2 lens 时，至少一个 cell 走独立 subagent（或 workflow child），**不把两个 lens 的 query 合并成一轮**；topic owner 仍对全部 cell 的收活负责。文件读不到就按 brief 内联的三条动作执行，**不静默跳过**。

## Protocol 切片（每份派发必带；值从 `protocol.json` 抄，不重写）

| 角色 | 带什么 |
|---|---|
| scout | `method` 的信息源策略 + `source_scope`（families/recency/language/domains/authority） |
| analyst | `method` 的检验策略 + `output.sections`（本 cell 支撑哪节）+ `effort.allowed_depths` + lens |
| critic | 六面全量 + `deviations` + `output.shape/sections`（审兑现） |

派发写法：一行 `Protocol vN：方法=<id>；来源=<families>/<recency>/<language>；投入=<band>；输出=<shape>/<audience>`
+ 角色相关两句。**现实变了先记 `deviations`（dimension/from/to/why/authority）再改派发，不改 Protocol
假装修好**。这条与五件/方法论装载/lens 装载并列，不替代它们；证明在 pilot 抽样（每场 3 份 brief，
指得回 JSON），prompt 不落 bundle、无 CI 面。

## 事中调度（改派与加派）

- **锚点重叠改派**：开挖后发现两个 topic 的可行锚点同源（双人会重复钻同一批来源）→ 合并给一个 owner，另一个转纯 topic 或接新 task——改派走任务板 reassign + journal 记账（cn-us-cpu-gap 实证：T1/T2 锚点同源，task-3 中途 reassign analyst-hardware，market 专注 T4）；
- **补搜独立任务**：gap 补搜走任务板独立 task（写明补哪个 gap、什么算找到——范围锁定），不混进原挖掘任务（实证两场：cn-llm-pricing 专派 analyst-b 三项同 gap、cn-llm-infra task-6 W2-B 补搜）；
- 收"补完"只认文件事实（新证据卡落 evidence/ + findings.md 更新），不认 teammate 自报。

## 收活验收（判据清单逐条核，2026-10-06 起）

派发五件里的③验收判据不是装饰——收活时**逐条机械核验**：判据落在文件上的（产出文件在场、
frontmatter 字段齐、引用链文件存在）就打开文件核，**不信 teammate 自报**（"收'补完'只认
文件事实"同款语义，从补搜特例推广到全部派发）；判据当场核不了的（需要外部状态/模型判断/
你拿不到的证据材料）→ 显式标注 `UNVERIFIED`——**逐字使用这个英文标记**（机械可检索词，
与手册"单源——待破"同款：critic 狩猎、操作侧对账、仪表盘都按这个词 grep——"不可核验/
待核/无法验证"等意译**不得替代**），并附为什么判不了，交 critic 狩猎或人工核——**UNVERIFIED
是第三态：不是 PASS 也不是 FAIL，永不静默放行**（DeerFlow acceptance_criteria 语义，oss-dr
借鉴）。收活结论（哪条判据 PASS、哪条 UNVERIFIED）随任务板关单/journal 记账。

## 反模式

- 全员到齐再开工（scout 可以先行，analyst 等 leads.md）；
- 把团队通道当广播用（每个 teammate 的任务都要点名，不发"大家看看"）。
