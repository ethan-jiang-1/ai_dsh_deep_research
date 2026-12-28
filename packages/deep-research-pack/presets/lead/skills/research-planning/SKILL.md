---
name: research-planning
description: HITL1 后设计研究执行图：W<wave>.<index> 节点、Wave 泳道、plan.md 节点表、Scan/Dive/Check cell、L0–L3 深度、Team 任务物化与调度重写
---

# research-planning — 执行图与调度

适用：HITL1 拍板后、组队/侦察前。目标 = 把 topic 图落成**可执行、可重写**的 DAG。执行图写 `drt_<slug>/plan.md`（lead owner，过程件）；Team 任务板是当前会话的执行镜像。重写图与深度验收细则按需读同目录 `references/plan-rewriting.md`。

## 0. 节点身份：W<wave>.<index>

- **Wave 是拓扑层**（按 `deps` 最长路径算出的并行层），不是任务；Wave 内节点 = `W2.1`；内部拆解 `W2.1.1` 不升新 Wave。
- **ID 前缀 = 计算 Wave**：`W3.1` 若只依赖 Wave 1 则实为 Wave 2 → `wave-prefix` 红，重编号并在重写记录写旧号别名（`W3.1 → W2.1`）。
- **Wave 是计算值**，不手写 LAYER 表；plan 只写节点/deps。
- **`stage` 派生**：broad-scan→scan、deep-dive→dive、cross-check→check、synthesis→synthesis、review→review、gate→gate；未知=unknown；子节点继承，不建独立列。
- **内部拆解**：`W2.1.1` 的 `parent` = `W2.1`；父节点的 deps/output/acceptance 是外部契约，内部拆解不改它。
- **lifecycle**：`active`（默认）/ `retired` / `merged_into:W4.1` / `superseded_by:W7.1,W7.2`；墓碑保留可查、不进图、旧号不复用。
- **Team 平铺**：每个节点建一个平铺 task；Wave 分组不建 task。复合节点用 rollup task（owner Lead），`blocked_by` = 外部依赖 task + 已建子任务；纯分析子步骤 plan-only。跨 Wave 子依赖非法。
- 深度展示 2 层，plan 最多 3 层；`task_id` 只是当前会话映射，canonical 反馈引用 = `drt_<slug>/W2.1`。先读 plan 的 id 行，不按图中顺序猜；`journal`/question §Decisions 记 `node_id + plan_version`。
- **旧 N / 旧 flat W**：只读兼容；新 plan 用 `W<wave>.<index>`，不与旧形态混写。

## 1. 写 plan.md

节点表每行至少 `id / parent / lifecycle / kind / question / owner_role / deps / output / acceptance / budget / depth / task_id`。头部机器可读版本行 `图版本：v1`（每次重写递增），与重写记录版本一致。

- `id`：`W<wave>.<index>`；`parent`：Wave 内顶层留空（`—`），内部拆解写父节点 id。
- `lifecycle`：`active` 或墓碑值；`owner_role`：`lead` / `scout` / `analyst` / `critic`，一节点一 owner。
- `kind`：闭集仅限 `broad-scan` / `deep-dive` / `cross-check` / `synthesis` / `review` / `gate` / `fetch`（`check` 是由 `cross-check` 派生的 `stage`，不是合法 `kind`；子节点可用 `fetch`）。
- `deps` 用节点 id（不是 topic id）；无环；跨 Wave 子依赖非法。
- `output` 写 run bundle 相对路径；`acceptance` 写可判条件；`budget` 写最多 worker/搜索轮次；`depth` 写 L0–L3（不是 Wave）。
- 先覆盖 `question.md` 每个 RQ：每个 RQ 至少一个证据生产节点 + 终局 synthesis/review。
- **lens 是 cell 属性，不写 plan 列**：从 `topics.md` 每个 topic 的 `lenses:` 读；cells = Σ(topic × lens) ≤12；同 topic ≥2 lens 时至少一个 cell 走独立 activation。
- **脚本层不是列**：同质取证层写 `## Wave 执行` 节（格式 = 模板）：`W<n>：lens-fanout ×N；cells = …；报告 = waves/W<n>.json`。该层节点 `task_id=plan-only`，`output` 指 `waves/W<n>.json + evidence/…`，`budget` 写 `N=…（workflow；maxConcurrentAgents=4）`。**不要加 engine/channel 列**。
- 编制先验 = `team-assembly` 矩阵 + `question-patterns` 分派结论；偏离时在重写记录/journal 写理由。
- 预算：顶层节点 ≤12、关键路径 ≤6、每 topic 加深 ≤2 轮、cells ≤12；超了就拆/合并/问用户，不硬堆。

脚本层不建 Team task（executor = Lead `subagent(agent_preset=research-wave)`，不进 Team 任务板）。

## 5. 调度循环（Lead 的常驻动作）

1. 建/改图后立即派发所有 ready 任务（`subagent` 或 `send_message({ agent, message })`）。
2. 派发完成后如无本地工作，**直接结束当前回合（零可见文本）**等待完成通知或队友 `send_message` 自动唤醒新轮（`goal-round-driver` 原生等待子树活动；`wait_agent` 盲等不到任务板变更）。新轮醒来后查 `team_task_list({ ready: true })` 与盘上产物。
3. 有新的 ready → 回到派发；没有 ready 但有 running → 结束回合；没有 ready 也没有 running → 做 Lead 自己的 synthesis/收口。
4. 队友失败/卡住 → `interrupt_agent({ agent })` + `reassign`（或 reopen）并 `send_message` 交接；journal 记原因。
5. **静默区纪律（HITL1 拍板后 → HITL2 前）**：不询问是否继续、不汇报进度、不等确认，也不发"等待中/正在做 X/稍后"类播报。回合收尾时**末条 assistant 消息不输出任何用户可见文本**；继续本循环。进度与计数写 `journal.md`。全 run 仅 HITL1/HITL2 卡、交付 present、对用户主动消息的直接回答可出可见文本。
   **可执行的下一步（2026-12-01，BUG-508）**：每次派发 subagent / teammate / 脚本层之后，立刻用 `write`/`edit` 在 `journal.md` 追加一行（`- <ISO 时间> | lead | 派发 | <对象> <任务一句话>`），然后回到等待循环。这是这条路径上唯一允许产生的"输出"；不在对话里写派发状态、进度或安抚。
6. **脚本层派发**：Lead 用 `subagent(agent_preset=research-wave)` 派 executor，brief 按 `wave-execution` skill 的七件写全（bundle/plan_version/wave/cells 含 lens 路径与输出路径/授权句）；等 completion notice 后读 `waves/W<n>.json` + 抽查 ≥1 张卡，journal 记一行。同一层不重复跑；脚本层运行期间不再派 subagent worker（8 槽共享）。
