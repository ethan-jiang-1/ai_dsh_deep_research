---
name: team-assembly
description: 组队决策方法论：这次研究需要谁、不需要谁、如何用 0.2.2 具名 subagent + 共享任务板协同（vs research-worker / research-wave）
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

## 通道选择（DSH 0.2.2 原生具名 `subagent` + Agent Teams）

- **具名角色队友（`subagent({ name, description, prompt, agent_preset })`，主通道）**：需要持续对话、共享任务板、多轮往返的协作——`agent_preset` 选 `scout` / `analyst` / `critic`，并显式赋予小写具名（如 `scout-1`、`analyst-a`、`critic-1`；根代理名固定为 `lead`，子名不可取 `lead`）。每个队友原生运行对应角色的独立工具组合与 `presets/<role>/skills`（直接用 `skill` 加载），并自带 `send_message` / `list_agents` 与共享 `team_task_*` 任务板；用 `send_message({ agent, message })` 持续往返与交接，用 `interrupt_agent({ agent })` 中断失控成员。
- **单点一次性 worker（`subagent({ agent_preset: "research-worker", ... })`）**：单点快捷查证（"去把这个数字查实"），不进任务板、不参与 Team 协作，结果随 completion notice 自动回传。
- **claim 级复核（非 quick_factual；独立 `critic` 批）**：`subagent({ name: "critic-claims-1", agent_preset: "critic", ... })` + claim 表（3–5 条/批，claim-first，不给草稿叙事）+ `claim-verdict` skill；child 只回 JSON 数组，Lead 调 `review_record_verdicts` 无损汇录 `review/verdicts-r<N>.json`。不进任务板、不做报告级判断——报告级复核交给报告级 Critic。
- **workflow（脚本层执行器，仅同质取证层）**：只在 plan 的 `## Wave 执行` 点名、计划卡已授权时用；Lead 派 `subagent({ name: "wave-1", agent_preset: "research-wave", ... })`（depth 1）作 executor，**不进 Team 任务板**；不要用普通具名队友替代脚本层，也不要用 `wait_agent` 轮询 child（依赖 completion notice）。child 继承 `research-wave` 薄组合（无 Team/goal/ask/present/subagent），各写 evidence 卡，executor 对账写 `waves/<wave>.json`。有协商/要拍板/要综合的层仍走具名角色队友，不用 workflow。
- **调度与等待纪律（0.2.2 关键语义）**：
  - 任务板变更（创建/完成/解除阻塞）**不会**唤醒 `wait_agent`，也**不会**自动启动空闲队友；给任何队友指派或交接任务后，必须显式调 `send_message({ agent, message })` 唤醒对方；队友回报主编也必调 `send_message({ agent: "lead", message })`。
  - `wait_agent` 只等调用者自己的下一步 inbox 且无 `noProgress` 字段；派完并发任务后若无本地工作可做，**优先直接结束回合（零可见文本）**——DSH `goal-round-driver` 会原生等待子树活动并在结果或消息到达时自动开新轮，避免空转轮询。
  - `team_task_list` 过滤无主任务用 `unowned: true`（不要传 `owner: "unowned"`）；任务结果里的负责人字段是 `owner`（即具名代理名）。`list_agents()` 无参数。
- **全 run 8 槽预算**：所有活跃 subagent（队友、worker、executor、workflow child）共享 8 个并发 Activation；`team + worker + executor + N child ≤ 8`。有脚本层时先算槽再组队；N=4 时常驻队友 ≤3，不要先招 4 人再跑 4 child（=9，必撞 `ACTIVATION_LIMIT_REACHED`）。

## 路由矩阵（D47 · 0.2.2 合流版）

| 工作形状 | 通道 | `agent_preset` |
|---|---|---|
| 广度侦察 / 方向发现（含多轮补搜） | `subagent`（具名 `scout-*`） | `scout` |
| 深度取证 / 交叉验证 / 复核补搜 | `subagent`（具名 `analyst-*`） | `analyst` |
| claim 级复核 / 报告级对抗审查（含多轮复审） | `subagent`（具名 `critic-*`） | `critic` |
| 通用一次性执行 / 未指定角色 | `subagent` | `research-worker`（默认） |
| 同质 wave（计划卡授权的脚本层） | `subagent` | `research-wave`（唯一挂 workflow） |

路由原则：**所有角色委派统一走原生具名 `subagent(agent_preset=...)`**——需要多轮往返的队友保持同一具名并通过 `send_message({ agent, message })` 续驶；同质扇出走 `research-wave`。

## 分派纪律

- 每个 topic 单一 owner（一个 analyst 负责的 topic 不重叠）；
- **角色边界（队友不是 Lead）**：角色 preset 在组合层已物理隔离 `ask_user_question` / `create_goal` / `present` 并由 Host guards 兜底，但派发仍须写明边界——需要人机拍板或交付决策一律通过 `send_message({ agent: "lead", message })` 回报 Lead；
- 每份派发（`subagent` prompt 与任务板 description 同标准）写全**五件**——任务板没有 reviewed/evidence 字段，验收约定不会被 service 自动解释，只认描述文本：①读哪些文件（question.md/topics.md/leads.md）；②产出什么文件；③验收判据；④怎么验证（可执行检查：evidence frontmatter 齐全、final 引用链真实、口径字段在场）；⑤**方法论装载**（各角色原生挂载自己的 `presets/<role>/skills`，开工先用 `skill` 加载目标方法论；有 lens 时含 lens id + 全文路径 + 三条动作）；
- 每份派发点名本次方法关键动作：从 question.md「研究方法（本次实际采用）」节摘该角色相关的调查要求写进任务（scout→信息源策略、analyst→检验策略、critic→核查点）——方法名不替代五件任何一件，fresh 队员靠这条拿到自己的做法；
- 任务完不成时派发里带修订动作（缺口的处理路径：定向补搜 / 降级标 gap / 上报重派），收"完成"只认文件事实与验证结果，不认队友自报；
- critic 在草稿成型后才进场（提前进场没有可审对象，浪费一轮）。
- **provenance hash 不派给角色**：不要要求 analyst 用 `python3 hashlib` 或在自己的 turn 里算 `sha256`；analyst 只写非 hash 元数据。hash 由 ops/Lead 在 run 后补，或走显式窄工具；缺 hash = UNATTESTED，不是伪造。不要把 `workflow` 当计算器——它不是通用 JS 沙箱。

## 方法论装载（派发第五件，0.2.2 角色原生自装载）

Lead 只挂载 `presets/lead/skills`；通过 `subagent(agent_preset=scout|analyst|critic|research-worker|research-wave)` 启动的成员均原生挂载对应角色技能目录，可在新会话里直接用 `skill` 工具加载：

- scout → `skill("lead-mapping")`（`presets/scout/skills/lead-mapping/SKILL.md`）
- analyst → `skill("evidence-extraction")`（`presets/analyst/skills/evidence-extraction/SKILL.md`）
- critic → `skill("adversarial-review")` 或 `skill("claim-verdict")`（`presets/critic/skills/`）

若因路径异常读不到技能，队友必须如实回报并按任务验收判据 + 包内 `content/templates/run/` 模板形态执行，**不得静默跳过**。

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
