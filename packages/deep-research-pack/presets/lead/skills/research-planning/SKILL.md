---
name: research-planning
description: HITL1 后设计研究执行图：W<wave>.<index> 节点、Wave 泳道、plan.md 节点表、Scan/Dive/Check cell、L0–L3 深度、Team 任务物化与调度重写
---

# research-planning — 执行图与调度

适用：HITL1 拍板后、组队/侦察前。目标 = 把 topic 图落成**可执行、可重写**的 DAG。执行图写 `drt_<slug>/plan.md`（lead owner，过程件）；Team 任务板是当前会话的执行镜像。重写图与深度验收细则按需读同目录 `references/plan-rewriting.md`。

## 0. 节点身份：W<wave>.<index>

- Wave 是由 `deps` 最长路径算出的拓扑层（不是任务）；节点 `W2.1`、内部拆解 `W2.1.1`；ID 前缀必须等于计算 Wave（`wave-prefix` 红时重编号并记旧号别名）；`stage` 由 kind 派生（cross-check→check），子节点继承。
- lifecycle：`active`/`retired`/`merged_into`/`superseded_by`；墓碑留表可查、不进图；`task_id` 只是当前会话映射，canonical = `drt_<slug>/W2.1`。
- Team 平铺：每个节点一个 task，Wave 分组不建 task；复合节点用 rollup task；跨 Wave 子依赖非法。新 plan 用 `W<wave>.<index>`，旧 N/flat W 只读兼容。

## 1. 写 plan.md（6 列极简表）

节点表使用 6 列：`id | kind | question | owner_role | deps | task_id`（历史 12 列与 `## 剩余工作` 仅只读兼容，新 plan 不再填 `budget` 等过程列）。头部写机器可读版本行 `图版本：v1`（每次重写递增）及 `protocol: v<N>`。

- `id`：`W<wave>.<index>`；`owner_role`：`lead` / `scout` / `analyst` / `critic`。
- `kind`：闭集仅限 `broad-scan` / `deep-dive` / `cross-check` / `synthesis` / `review` / `gate` / `fetch`（`check` 是由 `cross-check` 派生的 `stage`，不是合法 `kind`；子节点可用 `fetch`）。
- `deps` 用节点 id（不是 topic id）；无环。
- 先覆盖 `question.md` 每个 RQ：每个 RQ 至少一个证据生产节点 + 终局 synthesis/review。
- **lens 是 cell 属性，不写 plan 列**：从 `topics.md` 每个 topic 的 `lenses:` 读；cells = Σ(topic × lens) ≤12；同 topic ≥2 lens 时至少一个 cell 走独立 activation。
- **同质取证仍是普通证据节点**：`owner_role` 照常写 `scout` / `analyst` 等角色，不新增 engine/channel 列，也没有 `## Wave 执行` 脚本节或 `waves/` 报告。Lead 可按空槽把互相独立的 cell 逐一分派给 `research-worker`，每 cell 一个；node 与 topic 归属照旧。
- 编制先验 = `team-assembly` 矩阵 + `question-patterns` 分派结论；预算：顶层节点 ≤12、关键路径 ≤6、cells ≤12；超了就拆/合并/问用户，不硬堆。

## 2. 调度循环（Lead 的常驻动作）

1. 建/改图后立即派发所有 ready 任务（`subagent` 或 `send_message({ agent, message })`）。
2. 派发完成后如无本地工作，**直接结束当前回合（零可见文本）**等待完成通知或队友 `send_message` 自动唤醒新轮（`goal-round-driver` 原生等待子树活动；`wait_agent` 盲等不到任务板变更）。新轮醒来后查 `team_task_list({ ready: true })` 与盘上产物。
3. 有新的 ready → 回到派发；没有 ready 但有 running → 结束回合；没有 ready 也没有 running → 做 Lead 自己的 synthesis/收口。
4. 队友失败/卡住 → `interrupt_agent({ agent })` + `reassign`（或 reopen）并 `send_message` 交接；journal 记原因。
5. **静默区纪律（HITL1 拍板后 → HITL2 前）**：不询问是否继续、不汇报进度、不等确认，也不发"等待中/正在做 X/稍后"类播报。回合收尾时**末条 assistant 消息不输出任何用户可见文本**；继续本循环。进度与计数写 `journal.md`。全 run 仅 HITL1/HITL2 卡、交付 present、对用户主动消息的直接回答可出可见文本。
   **可执行的下一步**：每次派发 subagent / teammate 之后，立刻用 `write`/`edit` 在 `journal.md` 追加一行（`- <ISO 时间> | lead | 派发 | <对象> <任务一句话>`），然后回到等待循环。这是这条路径上唯一允许产生的"输出"；不在对话里写派发状态、进度或安抚。
6. **同质并行 worker 派发**：把互相独立的 cell 一 cell 一个 `research-worker` 并行派发，brief 写全 run bundle、cell 的 topic/question/lens 文件路径、输出证据卡路径、预算与来源边界。worker 只做这个 cell，先读 lens，再按 `evidence_write_card` 落一卡一面八字段；不综合、不问用户、不递归、不派 subagent。收 completion notice 后 Lead 逐份打开证据卡核对文件事实，缺失/字段不齐按 gap 或重派处理，journal 记一行；没有 typed receipt，任何回报都必须以文件为准。
