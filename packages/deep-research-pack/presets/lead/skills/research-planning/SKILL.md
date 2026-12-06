---
name: research-planning
description: HITL1 后设计研究执行图：W<wave>.<index> 节点、Wave 泳道、plan.md 节点表、Scan/Dive/Check cell、L0–L3 深度、Team 任务物化与调度重写
---

# research-planning — 执行图与调度

适用：HITL1 拍板后、组队/侦察前。目标 = 把 topic 图落成**可执行、可重写**的 DAG；主干 =
NODES 的研究流程（立项 → … → 交付），不因动态展开改写。执行图写 `drt_<slug>/plan.md`（lead
owner，过程件）；Team 任务板是当前会话的执行镜像。

## 0. 节点身份：W<wave>.<index>

- **Wave 是拓扑层**：`W2` = Wave 2（按 `deps` 最长路径算出的并行层）；**Wave 分组不是任务**，
  不挂 output/acceptance/task_id。
- **Wave 内的节点**：`W2.1/W2.2/W2.3` 是 Wave 2 的并行节点；单节点 Wave 也写 `W1.1`。
  `W2.1.1` 是 W2.1 的内部拆解，不升成新 Wave。
- **ID 前缀必须等于计算 Wave**：`W3.1` 若只依赖 Wave 1 节点，实际在 Wave 2 → `wave-prefix`
  红；必须重编号为 `W2.x`，并在重写记录写旧号别名（`W3.1 → W2.1`）。不静默保留旧前缀。
- **Wave 是计算值**：由 deps 算；不得手写 LAYER 表，plan 只写节点/deps。若为说明写层，标
  “示意/非权威”。UI 文案用 `WAVE`。
- **`stage` 派生**：由根节点 kind 派生（broad-scan→scan、deep-dive→dive、cross-check→check、
  synthesis→synthesis、review→review、gate→gate；未知=unknown）；子节点继承，不建独立列。
- **内部拆解**：`W2.1.1` 的 `parent` = `W2.1`；Wave 内的节点 `parent` 为空。父节点的
  deps/output/acceptance/反馈是外部契约，内部拆解不改它。
- **lifecycle**：`active`（默认）/ `retired` / `merged_into:W4.1` / `superseded_by:W7.1,W7.2`；
  墓碑留在表里供 `byId` 解析，但不进图；旧号不复用。`derived_from`/`moved_from` 写重写记录。
- **Team 平铺，不建 nested Team**：每个**节点**（W2.1）建一个平铺 task；Wave 分组不建 task。
  复合节点 W2.1 有内部拆解时用 rollup task（owner Lead），`blocked_by` = 外部依赖 task + 已建
  子任务；纯分析子步骤 plan-only。跨 Wave 的子依赖禁止——提升到父节点/顶层节点依赖。
- **深度**：展示 2 层，plan 最多 3 层（W2.1.1）；超过 `too-deep` 提示，不硬崩。
- `task_id` 只是当前会话映射，不作用户引用。canonical 反馈引用 = `drt_<slug>/W2.1`；
  chat `@W2.1` 是当前 run 简写；`W2` 可引用整层（无 task）。先读 plan 的 id 行，不按图中顺序猜；
  journal/question §Decisions 记 `node_id + plan_version`。
- **旧 N / 旧 flat W**：N 与旧 `W1/W2…`（无 `.index`）只读兼容；新 plan 用 `W<wave>.<index>`，
  不与旧形态混写。

## 1. 写 plan.md

节点表每行至少：`id / parent / lifecycle / kind / question / owner_role / deps / output /
acceptance / budget / depth / task_id`。头部必须有机器可读版本行 `图版本：v1`（每次重写递增），
重写记录每行写同一版本号——两处必须一致，观察面的版本轨按它对齐。

- `id`：`W<wave>.<index>`（如 `W2.1`）；Wave 由 deps 算，ID 前缀必须一致。
- `parent`：Wave 内顶层留空（`—`）；只有内部拆解写父节点 id（`W2.1.1` 的 parent = `W2.1`）。
- `lifecycle`：`active` 或墓碑值（见 §0）；墓碑保留可查、不画图。
- `kind`：闭集仅限 `broad-scan` / `deep-dive` / `cross-check` / `synthesis` / `review` / `gate` / `fetch`
  （`check` 是由 `cross-check` 派生的 `stage`，**不是**合法 `kind`；子节点可用 `fetch`，stage 继承根节点）。
- `owner_role`：`lead` / `scout` / `analyst` / `critic`；一个节点一个 owner。
- `deps` 用节点 id（`W1.1` / `W2.1`），不是 topic id；图必须无环；跨 Wave 子依赖禁止。
- `output` 写 run bundle 相对路径；`acceptance` 写可判条件；`budget` 写最多 worker/搜索轮次。
- `depth` 写 L0–L3（见 §2），不是 Wave。
- 先覆盖 `question.md` 的每个 RQ：每个 RQ 至少一个证据生产节点 + 终局 synthesis/review。
- **lens 是 cell 属性，不写 plan 列**：从 `topics.md` 每个 topic 的 `lenses:` 读；cells = Σ(topic ×
  该 topic 的 lens 数) ≤12；同一 topic ≥2 lens 时，至少一个 cell 走独立 activation（subagent /
  workflow child），同 activation 顺序跑在 plan/journal 记理由。
- **脚本层不是列**：同质取证层写在 `## Wave 执行` 节（格式 = 模板）：`W<n>：lens-fanout ×N；
  cells = …；报告 = waves/W<n>.json`。该层节点 `task_id=plan-only`，`output` 指
  `waves/W<n>.json + evidence/…`，`budget` 写 `N=…（workflow；maxConcurrentAgents=4）`。
  `plan-index`/驾驶舱不解析该节；**不要加 engine/channel 列**。
- 编制先验 = `team-assembly` 矩阵 + `question-patterns` 分派结论；**它们是默认，不是判决**——按
  问题形状偏离时在 plan 的“重写记录”/journal 写一句理由。
- 预算：顶层节点 ≤12、关键路径 ≤6、每 topic 加深 ≤2 轮、cells（topic × lens）≤12；超了就拆/合并/问用户，不硬堆。

## 2. 深度档 L0–L3

| 档 | 图 | 适用 |
|---|---|---|
| L0 快答 | 轻 Scan → 单点 Dive → 轻量 Critic | quick_factual |
| L1 标准 | Scan → Dive → Cross-check → Critic | 全景/对比默认 |
| L2 深挖 | Scan → Dive → 反例 → Targeted Scan → 二次 Dive → Cross-check → Critic | 决策关键、单源/矛盾/未知子域 |
| L3 穷尽 | 多波 Scan + 多 Dive + 对抗审查 + gap 台账 | 尽调/争议题，用户明确要求 |

映射 HITL1：快答=L0、标准=L1、深度=L2；L3 只在用户明确要求或 critic 升级时用。
L2 触发（任一）：关键 claim 单源/只有二手、口径缺失、矛盾、子域空白、时效可能过期、critic 发现
方法要求未兑现。

## 3. Cell：宽搜/深搜/审查的最小单元

- **Scan**：query 家族（同义/语言/视角）→ 来源矩阵（官方/二手/行业/社区）→ 覆盖/负结果对账
  → `leads.md`。宽搜加深 = 覆盖谱系，不是多翻页。
- **Dive**：question-list → 证据（一手/逐字/口径）→ 交叉验证（≥2 独立或显式单源）→ 反例 →
  清单闭合 → `evidence/*.md`。深搜加深 = 证据链，不是多抓页。**有 lens 的 cell 先按该面的
  `seek`/`verify` 走**，证据卡写 `lens: <id>`；一卡一面，多面拆卡。
- **Check**：critic 三线审查 → `review.md`；readiness PASS 才进 HITL2。
- 一个 topic 至少 Scan + Dive + Check；简单题可退化。cell 内步骤可由 owner 自己做，也可派
  depth-2 worker；角色 worker 必须带 `agent_preset`（scout/analyst/critic），省略默认 research-worker；脚本层 executor 用 research-wave；结果回父级，由 owner 写
  evidence。**不建 nested Team**；需要另一个 owner 就找 Lead 加 teammate（≤8）。

## 4. 物化到 Team

1. **每个节点 W2.1 建一个平铺 task**：subject `W2.1 · kind · 标题`；description 写读哪些文件/
   产出/验收/方法装载；`blocked_by` = deps 的 task 映射；`write_scopes` = output。Wave 分组
   `W2` 不建 task。
2. **复合节点 W2.1**（有 W2.1.1 等内部拆解）用 rollup task，owner Lead；`blocked_by` = 外部
   依赖 task + 已建子任务；子任务废弃先 `set_dependencies` 清依赖再 delete。
3. 把返回的 `task-N` 立即回填 `plan.md` 的 `task_id`，并同步更新 `## 剩余工作`（两列表 `| node | state |`：**行值 = 节点 id（W<wave>.<index>），不是 Team task id**；`state` 严格四值闭集：`待派发/进行中/完成/阻塞`，禁写「待 W1.1」等依赖散文——依赖只住 `deps` 列；全部完成写 `| — | 完成 |`）。**回填后逐行核对**：每个节点要么有真实
   `task-N`，要么显式写 `plan-only`（脚本层/内部拆解等不挂任务的节点）——**不留 `—` 或空白**。留空的节点在
   研究图谱上是「状态未知（未映射 task_id）」，既不是未执行也不是完成；恢复会话重建任务后旧
   `task_id` 会失效，按同一规则重绑。**task_id 只是当前会话映射**；canonical 引用始终是 `W2.1`。
4. 把所有 ready 且无主（`team_task_list({ ready: true, unowned: true })`）的 task 用 `team_task_update(action="reassign", owner="<agent-name>")` 指派给 owner，并**立即调 `send_message({ agent: "<agent-name>", message: "..." })` 通知接手**（0.2.2 任务板变更不自动启动空闲队友）。
5. **脚本层不建 Team task**：executor = Lead `subagent(agent_preset=research-wave)`（spawn，depth 1），不进 Team 任务板；该层节点 `task_id=plan-only`，`## Wave 执行` 节记录 cells/executor/报告路径。不要为脚本层建 task 或 reassign；Team 板只镜像对话层节点。

## 5. 调度循环（Lead 的常驻动作）

1. 建/改图后立即派发所有 ready 任务（`subagent` 启动新队友或 `send_message({ agent, message })` 唤醒已有队友）。
2. 派发完成后如无本地工作，**直接结束当前回合（零可见文本）**等待完成通知或队友 `send_message` 自动唤醒新轮（`goal-round-driver` 会原生等待子树活动；切勿用 `wait_agent` 盲等任务板变更，因任务板变更不唤醒 `wait_agent`）。新轮醒来后查 `team_task_list({ ready: true })` 与盘上产物。
3. 有新的 ready → 回到派发；没有 ready 但有 running → 结束回合继续等待；没有 ready 也没有 running → 做 Lead 自己的 synthesis/收口。
4. 队友失败/卡住 → `interrupt_agent({ agent })` + `reassign`（或 reopen）并 `send_message` 交接；journal 记原因。
5. **静默区纪律（HITL1 拍板后 → HITL2 前）**：不问"要不要继续"、不汇报进度、不等确认，也不发"等待中/正在做 X/稍后"类播报安抚。回合收尾时**末条 assistant 消息不输出任何用户可见文本**——只有 reasoning 与工具调用；新回合由后台完成通知、队友消息或 goal 轮自动唤醒，继续本循环。进度与计数写 `journal.md`（用户可见性走驾驶舱文件投影，非聊天流）。全 run 仅 HITL1/HITL2 卡、交付 present、对用户主动消息的直接回答可出可见文本——答完即回静默。
   **可执行的下一步（2026-12-01，BUG-508）**：每次派发 subagent / teammate / 脚本层之后，立刻用
   `write`/`edit` 在 `journal.md` 追加一行（`- <ISO 时间> | lead | 派发 | <对象> <任务一句话>`），
   然后回到等待循环。这是这条路径上唯一允许产生的"输出"；不要在对话里写派发状态、进度或安抚。
6. **脚本层派发**：Lead 用 `subagent(agent_preset=research-wave)` 派 executor，brief 按
   `wave-execution` skill 的七件写全（bundle/plan_version/wave/cells 含 lens 路径与输出路径/
   授权句）；等 completion notice 后读 `waves/W<n>.json` + 抽查 ≥1 张卡，journal 记一行。
   同一层不重复跑；脚本层运行期间不再派 subagent worker（8 槽共享）。

## 6. 重写图（动态编排）

- 加节点：未知子域 → scout；单源/冲突 → cross-check；证据缺口 → 定向补搜。新节点按
  `W<当前 Wave>.<下一个空号>`；不改旧号；不把 Wave 头当任务。
- 改边导致 Wave 变化：**重编号 + 别名**（`W2.1 → W3.2` 写重写记录）；`wave-prefix` 红必须消，
  不静默保留旧前缀。
- 拆节点：节点内部多个独立问题时，优先加 `W2.1.1/W2.1.2` 内部子号（parent 保留）；确实要拆
  多个对外结果时，新增 `W6.1/W6.2` 并写 `derived_from: W2.1`、旧节点做墓碑。
- 并节点：保留一个主号，另一个写 `merged_into: W4.1` 后墓碑；不复用旧号。
- 改边：`set_dependencies`；重派：`reassign`；完成：owner `complete`。
- 回边用**版本化节点**（`repair-r1` / `review-r2`）——这是 id 后缀而非 Wave 序号；不画环；
  复审 ≤3 轮。
- 每次重写先落快照再改：把当前 `plan.md` 复制到 `plan/v<被取代的版本>.md`（只读旧图），再改
  头部 `图版本`、节点表与重写记录，journal 记一行。`plan.md` 始终是唯一当前版；旧图只用于
  diff/追溯，不参与派工。**脚本层运行中不改 plan**；确需改，先等该层 `waves/<wave>.json`
  落盘，用报告里的 `plan_version` 对账，再重写。**scope 变更**（超出 question.md
  §Scope）回 HITL2，图内重写自主。用户点名 W 时，先读 plan 的 id 行；`W2` 是整层，
  `W2.1` 是节点；反馈记 `node_id + plan_version`。

## 7. 深度验收

- 每个 Dive 的 `解读` 节要有**深度记录**：claim → 一手链 / 独立来源 / 反例 query+结果 / 口径 /
  清单状态；没有就标“未取得，渠道…”，不静默。
- 每个 Scan 交稿要有**覆盖记录**：query 家族 / 检索器 / tier 分布 / 已排除 / 未覆盖子域。
- Critic 读两段记录；缺 = MAJOR，有记录但内容空 = 仍 MAJOR。**不发明数值 floor**；深度是结构化
  证据 + 语义审查，不是“≥N 源”打卡。
