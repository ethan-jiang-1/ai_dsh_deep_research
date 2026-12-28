---
name: team-assembly
description: 组队决策方法论：这次研究需要谁、不需要谁、如何用 0.2.2 具名 subagent + 共享任务板协同（vs research-worker / research-wave）
---

# team-assembly — 组队

执行图（`plan.md`）定稿后、任何 spawn 之前加载。**本 skill 只决定“谁进队”，节点/依赖/深度归 `research-planning`**；矩阵是默认先验，偏离时在 plan/journal 记理由。名单定下来之前不 spawn 任何 teammate；超编与漏编都是你的失败。

## 组队矩阵

| 研究类型 | 组队 |
|---|---|
| `quick_factual` | subagent 单点查证 + **轻量 critic ×1**（草稿成型后进场，单条 review.md，只查数字转写与出处链）——主编自检不能替代对抗审查 |
| `exploratory_map` | scout ×1（铺方向）+ analyst ×1–2（按 primary topic 数）+ critic ×1 |
| `claim_verification` | scout ×1 + analyst ×1（反例权重最高）+ critic ×1（必须有） |

## 通道选择（DSH 0.2.2 原生具名 `subagent` + Agent Teams）

- **具名角色队友（`subagent({ name, description, prompt, agent_preset })`，主通道）**：持续对话、共享任务板、多轮往返 → `agent_preset` 选 `scout` / `analyst` / `critic`，显式赋小写具名（如 `scout-1`；根代理名固定为 `lead`，子名不取 `lead`）。每个队友原生运行对应角色的独立工具组合与 `presets/<role>/skills`（直接用 `skill` 加载），自带 `send_message` / `list_agents` 与共享 `team_task_*` 任务板；用 `send_message({ agent, message })` 持续往返与交接，用 `interrupt_agent({ agent })` 中断失控成员。
- **单点一次性 worker（`agent_preset: "research-worker"`）**：单点快捷查证，不进任务板，结果随 completion notice 回传。
- **claim 级复核（非 quick_factual）**：`subagent({ name: "critic-claims-1", agent_preset: "critic", ... })` + claim 表（3–5 条/批，claim-first，不给草稿叙事）+ `claim-verdict` skill；child 只回 JSON 数组，Lead 调 `review_record_verdicts` 无损汇录 `review/verdicts-r<N>.json`。不进任务板。
- **workflow（脚本层执行器，仅同质取证层）**：只在 plan 的 `## Wave 执行` 点名、计划卡授权时用；Lead 派 `subagent({ name: "wave-1", agent_preset: "research-wave", ... })`（depth 1）作 executor，不进 Team 任务板；**不要用普通具名队友替代脚本层**，也**不要用 `wait_agent`** 轮询 child（等 completion notice）。child 继承 `research-wave` 薄组合，各写 evidence 卡，executor 对账写 `waves/<wave>.json`。有协商/拍板/综合的层走具名角色队友。
- **调度与等待纪律**：
  - 任务板变更不会唤醒 `wait_agent`、不会自动启动空闲队友；指派或交接后必须显式 `send_message({ agent, message })` 唤醒；队友回报主编也必调 `send_message({ agent: "lead", message })`。
  - `wait_agent` 只等调用者自己的下一步 inbox。派完并发任务后若无本地工作可做，**直接结束回合（零可见文本）**——`goal-round-driver` 会等待子树活动并在结果/消息到达时自动开新轮。
  - `team_task_list` 过滤无主任务用 `unowned: true`；负责人字段是 `owner`；`list_agents()` 无参数。
- **全 run 8 槽预算**：所有活跃 subagent 共享 8 个并发 Activation；`team + worker + executor + N child ≤ 8`。**有脚本层时先算槽再组队**；N=4 时常驻队友 ≤3，否则必撞 `ACTIVATION_LIMIT_REACHED`。

## 分派纪律

- 每个 topic 单一 owner；**角色边界（队友不是 Lead）**：角色 preset 已物理隔离 `ask_user_question` / `create_goal` / `present` 并由 Host guards 兜底，派发写明——需要拍板或交付决策一律 `send_message({ agent: "lead", message })` 回报 Lead；
- 每份派发写全**五件**：①读哪些文件；②产出什么文件；③验收判据；④怎么验证（可执行检查）；⑤**方法论装载**（队员原生挂自己的 `presets/<role>/skills`，开工先用 `skill` 加载目标方法论；有 lens 时含 lens id + 全文路径 + 三条动作）；
- 每份派发点名本次方法关键动作：从 question.md「研究方法（本次实际采用）」节摘该角色相关的调查要求（scout→信息源策略、analyst→检验策略、critic→核查点）；
- 任务完不成时派发里带修订动作（定向补搜 / 降级标 gap / 上报重派）；收"完成"只认文件事实与验证结果；
- critic 在草稿成型后才进场。
- **provenance hash 不派给角色**：需求方只写非 hash 元数据；hash 由 ops/Lead 后补或走显式窄工具；缺 hash = UNATTESTED，不是伪造。**不要把 `workflow` 当计算器**。

## Protocol 切片（每份派发必带；值从 `protocol.json` 抄）

| 角色 | 带什么 |
|---|---|
| scout | `method` 的信息源策略 + `source_scope`（families/recency/language/domains/authority） |
| analyst | `method` 的检验策略 + `output.sections`（本 cell 支撑哪节）+ `effort.allowed_depths` + lens |
| critic | 六面全量 + `deviations` + `output.shape/sections` |

派发写法：一行 `Protocol vN：方法=<id>；来源=<families>/<recency>/<language>；投入=<band>；输出=<shape>/<audience>` + 角色相关两句。现实变了先记 `deviations`（dimension/from/to/why/authority）再改派发。
