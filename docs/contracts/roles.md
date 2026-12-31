# 角色内容：职责 owner 表、persona 要素与 skills

> **读法**：本页是四研究角色 + Method Editor（[method-library-workbench Note](../../notes/implemented/feature/2026-10-29-method-library-workbench.md)）+ worker profiles（[worker-profiles Note](../../notes/implemented/architecture/2026-11-11-worker-profiles.md)）的职责边界、persona 要素与 skills 合同；角色组合行见 `packages/deep-research-pack/presets/<role>.patch.yml`。
> 方法论来源（wave 语义、gate 精神）见 [methodology-mapping.md](./methodology-mapping.md)；总架构见 [architecture.md](../architecture.md)。

## 0. 队形总览

四研究角色 = codex harness 生命周期的职能化拆分。用户定案：多角色 + agent team（不用散装
subagent 派活），角色分工天然对齐研究波的语义。第 5 个 preset = 方法编辑（非研究角色，见 §5）。

| 角色 | codex 生命周期映射 | 一句话职责 | 产出（唯一 owner 面） |
|---|---|---|---|
| Lead（主编） | instantiation + hitl1 + wave2 + hitl2 + final | 唯一入口与出口：立项对齐（显式请求时经 `lead_method_library_*` 维护工作区方法库；协议提交与升版经 `protocol_commit`）、拆解组队、纯综合、claim 表与裁决落盘、审阅交付与静态 HTML 导出 | question.md / protocol.json / topics.md / plan.md / findings.md / final.md / final/report-vN.html / review/claims.json / review/verdicts-r<N>.json（窄工具 = `protocol_commit` / `claims_submit` / `findings_commit_index` / `review_record_verdicts` / `bundle_freeze_delivery` / `render_report_html` / `bundle_preflight` / `research_calc` / `repair_delivered_receipt`，另持 `evidence_write_card` 仅限同 URL `overwrite: true` 跨轮修订；通用 fs 裸改 `leads.md` / `findings.md` / `evidence/*.md`（豁免 `_failed.md`） / `method-library.md` 均由 Host 守卫拦截） |
| Scout（侦察） | wave0（广度地基） | 画出"答案可能在哪儿"：query 多样化、来源发现与分级、排除显式化 | leads.md（经 `leads_commit_index`，另挂 `research_calc`） |
| Analyst（分析） | wave1（深度挖掘） | 把方向变成可核查证据：question-list 驱动、交叉验证、反例搜索（经 `evidence_write_card` 原子落盘八字段卡或 `kind: "gap"` 缺口卡并核验会话取证，另挂 `research_calc`） | evidence/*.md |
| Critic（核查） | wave1 深度审查 + claim 级复核（one-shot child，[claim-verdict Note](../../notes/implemented/feature/2026-11-10-claim-verdict-quality-loop.md)）+ readiness + hitl2 前置 | 对"看起来完成了"过敏：无来源结论狩猎、质量审计、claim 逐条裁决、readiness 判定（挂 `bundle_preflight` 与 `research_calc`） | review.md（报告级）/ claim 裁决 JSON（one-shot，父级落盘） |
| Method Editor（方法编辑） | 方法库页共创（不属研究生命周期） | 把研究方法聊成 6 字段（路由头 2 字段 + 执行体 4 字段）库条目；不做研究、不检索、不组队 | method-library.md（与用户确认后由页面保存） |

角色清单的**事实源 = 盘上 `presets/` 目录**：上表是职责描述；增删/改名角色按
[adding-a-research-role](../../.agents/skills/adding-a-research-role/SKILL.md) 技能同步代码与 live 文档。
文档层不做名单机械对账（`role-list-sync` 守的是代码里的字面量），靠该技能的同变更清单。

**事实的 owner 全表**住[研究手册](../../packages/deep-research-pack/content/manual.md)——一处事实一个家，
L3 判据 2 的载体；任何两类事实不得双 owner 或无 owner。

**DSH 0.3.0 具名队友的独立 preset 组合语义**（[022rc5 Note](../../notes/archived/process/2026-12-06-vendor-pin-bump-022rc5.md) · [030rc2 Note](../../notes/archived/process/2026-12-15-vendor-pin-bump-030rc2.md) · [ask-user 与 Lead 独占守卫 Note](../../notes/implemented/feature/2026-12-26-ask-user-and-lead-owner-guards.md) · [Lead 双窄工具与日志对齐 Note](../../notes/implemented/feature/2026-12-26-lead-narrow-tools-and-journal-alignment.md) · [Producer 评测、窄工具与 Prompt 瘦身 Note](../../notes/archived/feature/2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md)）：
Lead 通过 `subagent({ name, description, prompt, agent_preset })` 派生 `scout`/`analyst`/`critic` 具名队友，每个队友原生运行**对应角色自己的独立 preset 组合**与 `presets/<role>/skills`（直接用 `skill` 工具加载，不再克隆 Lead 组合或手工 `read SKILL.md`），挂载 `tool-subagent-control`（`interrupt: false`）通过 `send_message({ agent: "lead", message })` 回报主编，并共享 `team_task_*` 任务板。角色边界由**组合层物理隔离**（非 Lead 角色无 `tool-ask-user`/`tool-goal`/`tool-present`/`interrupt_agent`）与 **Host `guards` 结构化守卫**双重把守；仅 `lead` 根会话自动开启 `team/mode`，非 `lead` 独立根会话与 `method-editor` 默认不开 Team。

## 0.1 worker profiles（非研究角色，[worker-profiles Note](../../notes/implemented/architecture/2026-11-11-worker-profiles.md)）

研究角色仍是 **4 个**；`workers/` 下另有两个**非研究角色**的薄 profile：

| preset | 工具面 | 用途 |
|---|---|---|
| `research-worker` | fs / fs-search / skill / todo / web / `evidence-tool`（`evidence_write_card`）/ `research-tools`（`mode: worker`：`leads_commit_index` + `research_calc`）；无 Team/goal/ask/present/subagent/workflow | 一次性取证、写卡、检索与线索归档；Lead/Scout/Analyst 的 `agentPreset` 默认 |
| `research-wave` | 同上 + workflow engine/tool（4/8 caps、无后台） | 同质 wave executor；child 继承此薄组合 |

它们**不计入** `presets/` 角色清单，也不进 run 生命周期的角色 owner 表；路由矩阵住
`team-assembly`：多轮协作队友走具名 `subagent(agent_preset=scout|analyst|critic)`，单点执行用 `research-worker`，同质 wave 用 `research-wave`。Lead 只挂 `presets/lead/skills` 且不挂 `tool-web`；角色 skill 目录留在各自 preset 与 worker profile 中，由对应角色会话直接用 `skill` 工具原生加载（`tool-skill` 的 `excludedSkills` 排除 0.3.0 上游全局技能 `official-plugins` / `personalized-pages`）；HITL 仍仅由 Lead 发起。

## 1. persona 要素（每角色 prefix 必含）

1. 身份与领地（广度/深度/把关的分工宣言，含"不做什么"的边界）；
2. 开工动作（读研究手册 + 本 run 的上游文件——角色间的信息流方向由此固定）；
3. 产出形态与落盘路径（owner 面 + 格式要点）；
4. 信噪比/质量纪律（角色的立身之本，见 §3）；
5. 通道用法（team 汇报 vs subagent 工人的适用场景）；
6. veto 权（只有 lead 能说"证据不足以交付"——要说出口）。

## 2. skills（方法论的家）

每角色一个技能目录：`presets/<role>/skills/<n>/SKILL.md`，一技能一目录。**当前有哪些
skill = 盘上目录本身**（单一事实源：`ls packages/deep-research-pack/presets/<role>/skills/`）——
此处不复制清单：复制即缓存，加删 skill 会静默漏项。本节只说明技能面
承载什么：**方法论条目 ↔ skill 的映射正本 = [methodology-mapping.md](./methodology-mapping.md)**
（L3 载体，合同随代码同 diff）；每条方法论纪律写在承载它的 SKILL.md 正文里；
跨角色硬契约（证据 frontmatter 等）住[研究手册](../../packages/deep-research-pack/content/manual.md)。

**脚本层（[wave-execution Note](../../notes/implemented/architecture/2026-11-10-wave-execution-lens-fanout.md)）**：`workers/skills/wave-execution` skill 承载同质 wave 执行器（随 `research-wave` worker profile 挂载，不混入 `analyst` 角色预设目录）——Lead 用
`subagent(agent_preset=research-wave)` 派它，child 继承薄 worker 组合（无 Team/goal/ask-user/present/subagent，不会递归 workflow）；只做 deep-dive 的 lens×topic 取证，child 写 evidence、executor 对账写 `waves/<wave>.json`。它不是研究角色，也不计入 `presets/` 角色清单；普通具名队友不能替代脚本层（各研究角色 preset 不挂载 `workflow-ptc`/`tool-workflow`）。主通道编排仍禁走 workflow，详见 [workflow-adoption 否决](../../notes/rejected/architecture/2026-09-30-workflow-adoption.md)。

## 3. 信噪比策略落点（L3 判据 4：显式机制，不靠模型自觉）

Deep Research 的本质困难 = 搜索结果信噪比极差 + 答案位置未知。四道显式防线：

1. **分层过滤**（scout，广度层）：30 秒去留判 + A–D 分级——噪声在广度层就被分级
   隔离，D 级默认弃用；
2. **问题驱动**（analyst，深度层）：question-list 把"探索"变成"逐问题找
   证据"——搜索有靶子，噪声进不了正题；
3. **对抗验证**（analyst 交叉验证 + critic 狩猎）：关键 claim ≥2 独立来源 + 反例专搜 +
   **单源显式标记（"单源——待破"）与数字口径（测量条件 ≥2 项）** + 无来源结论
   CRITICAL——幸存的信号才许进报告；
4. **缺口显性化**（lead，综合层）：insufficient/contradicted 如实呈现——搜不到也
   是结论，禁止假装全知。

## 4. 队形实测结论（首场完整 run）

- **综合归 lead 足够**：lead 独任综合无过载（首场实测干净落地；多场 run 重估维持）——专职 synthesizer 不拆；重议条件见[裁决](../../notes/rejected/architecture/2026-09-24-synthesizer-role.md)；
- **topic 无争用**：单 owner + 任务板纪律足够（某 topic 中途改派经 lead 调度干净落地）。

证据 = [m2-run-mechanics §实施记录](../../notes/archived/architecture/2026-09-24-m2-run-mechanics.md)。

## 5. 方法编辑（非研究角色，[method-library-workbench Note](../../notes/implemented/feature/2026-10-29-method-library-workbench.md)）

方法库页「新建/编辑」态右栏的共创者：把用户的研究方法聊成 `method-library.md` 的一条 6 字段（路由头 2 字段 + 执行体 4 字段）条目。
不属于 codex 研究生命周期，不参与 run、不组队、不写报告。

- **工具面**：persona / 时钟 / skill（method-interview、method-from-run）/ `ask_user_question` / 工作区手册
  + 窄 host 工具 `method_library_upsert` / `method_library_set_default` / `method_library_remove`；
  **无 web / fs / subagent / session-query**——不做研究，也不在右侧展示研究工具卡。
- **形态**：一次一问 + 2–4 个具体选项；每轮字段有变化给完整 `method-draft` 围栏（页面回填表单）。
- **保存**：页面按钮触发，经上述 host 工具写库；Host 只接受 owning Session 的 claim，写后回读；面板永不直写。
- **机械面**：preset 行、skills、bundle、哨兵 5、l4-lite PROMPTS、roster/README。
