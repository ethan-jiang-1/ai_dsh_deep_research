---
topic: post-040-live-ui-audit-findings
intent: 记录 DSH 0.4.0-rc.2 升级与近期 Sousa 界面调整后的真实端到端逐页巡检，先固定证据与问题，再归类到少数体系性根因
---

# 0.4.0 后真 e2e 逐页巡检：发现与初步归因（实跑已收口）

> 上级题名页：[README.md](README.md)
> 基线：`9c7033ce`（DSH `0.4.0-rc.2`、pack `0.5.4`）；隔离实例 `runtime/instances/dsh040-ui-audit`，端口 `3744`。
> 本轮不是修复任务：先实跑、留证、归类；修复方案待用户看完报告后拍板。

## 0. 本轮实跑到了哪

- 题面：用 `quick_factual` 快速核查 WMO、NOAA NCEI 与 Copernicus 对 2025 年全球平均气温的官方结论及口径差异（5–8 条证据）。
- 会话：`session-1fac5a6e-265b-4847-98a2-c19cd55c38e7`；bundle：`drt_2025-global-temp-records`。
- 已发生的阶段：新建隔离通道 → 建 Lead 会话 → HITL1 三问（2 次点击、3/3 题）→ 原生 `subagent` 并行派 2 个 `research-worker` → 取证 6 张有效卡 + 2 张缺口卡 → Critic 轻量审查 PASS → Lead 按 Critic 意见修订 final 后 Critic 复审 PASS → HITL2 定稿 → `bundle_freeze_delivery` 冻结 `final/v1.md` → `present` 成功 → `run-e2e` 报 `RUN-SETTLED`。
- 收口时的真实状态：`presentCalls=1`、`final/v1.md` 在场；但 `run-accept` 拒绝落 `delivered.json`/`acceptance.md`。`node-gate` 门 A 红（`review.md` 缺 `topic × lens` 覆盖表）、`evidence-audit` 绿、`silent-zone-audit` 红（Lead 在静默区写了 1 条可见文本）。`run-e2e` 最终 exit 1。
- 迁移验证：旧 0.3 实例的标准升级启动路径连续 3 次被 120s 冷启动预算截断；改用“复用当前 profile”的捷径后，旧 home/旧 workspace 在 3745 成功打开旧会话并读终稿，但旧会话触发 1 个 `changes.summary` 404（F13）。未做归档后回看与 rerun。HITL2 的 `hitl-answer` 手工执行成功，没有第二次 `not-in-scope`。
- 证据根：`runtime/dsh040-ui-audit/`（截图、DOM、脚本、日志）与 `runtime/instances/dsh040-ui-audit/`（实例 home/state/workspace/runs）。这些目录是 gitignored 运行态，不进提交。

## 1. 发现总表

| ID | 层 | 状态 | 一句话 | 证据 |
|---|---|---|---|---|
| F01 | 衔接·浏览器自动化 | 根因已定位 | DSH 0.4 中文预览说明的「继续」未被 `hitl-answer` 自己的弹窗处理识别，首个浏览器被遮罩挡住，HITL 首答失败 | e2e2 + hitl-1 日志；代码；手动共享关闭后成功 |
| F02 | 底层·运行态 / e2e | **已实证** | Lead 派完原生 worker 结束回合时 `turnOpen=false` 但 `liveSubagents` 仍活跃；`watch-run` 报 `TIMEOUT`，`run-e2e` 真发了一条「继续」 | 06:09:39 watch 状态；06:10:24 日志；session seq 206–210 |
| F03 | 界面·状态投影 | 已实证 | 同一时刻侧栏写「未完成 · 点此继续」，状态页却写「研究推进中 / 组队」；用户会被引导去干扰一场仍在跑的 run | `040-status`、`070-collapsed` 截图；watch 状态 |
| F04 | 界面·推理脉络 / 底层映射 | 已实证（交付后复核） | 原生 worker 路径按契约 `task_id=—`、不进 Team 任务板；图谱仍只按 plan `task_id`/`agentTeam` 映射，正常 run 的 4 个节点全部「未映射」、Team 0 任务 | `plan.md`、`team-assembly/SKILL.md`、`ResearchGraphTab.tsx`；`041-graph` 截图 |
| F05 | 底层·启动 | 旧类未清 | 冷启动首次 `run-driver up` 在 120s 总预算处 exit 1；同命令立即重试 exit 0（上轮 F13 同类） | 首次 boot 日志；重试呈交块 |
| F06 | 界面·方法库 | 已实证 | 「读取已完成研究」把仍在飞、未交付的 `drt_2025-global-temp-records` 列出来；源过滤只按 `drt_*` 目录名，不按交付态 | `051-new` 截图；`method-library/store.ts` `loadRunNames` |
| F07 | 界面·研究档案 | 行为已实证，口径待定 | 活跃 run 同时出现在「进行中」与「研究档案」；异常态下研究档案计数从 0 变 1 并挂「冲突/进行」chip；「补位/全部」等内部设计词仍直接露出 | `070-active` / `070-archives-open` / `070-archives-all`；`041-status` |
| F08 | 衔接·交付/验收 | **已实证** | `present` 已成功、`run-e2e` 报 `RUN-SETTLED`，但 `run-accept` 因两道真红拒绝落 `delivered.json`；UI 仍显示「已交付 / 研究报告」 | `run-accept` 日志；`node-gate` 门 A；`silent-zone-audit`；`132-delivered-status` |
| F09 | 验证链·工具顺序 | 已实证 | `run-e2e` 先跑 `node-gate` 再跑 `evidence-audit` 且不 `--write`；门 A 要求 `audit.md`，而 `run-accept` 预检红时也不写，形成操作顺序依赖 | `run-e2e` 门日志；手工 `evidence-audit --write` 后门 A 只剩覆盖表 |
| F10 | 界面·终稿状态 | 旧类未清 | `final.md` 与 `final/v1.md` 字节相同，状态页仍写「v1 已交付 · 当前工作稿」 | `shasum -a 256` 两文件同值；`132-delivered-status` |
| F11 | 界面·改动归属 | 旧类/边界 | 「已编辑 7 个文件」把巡检代理写入的 `_backlog` 文件算作 Lead 改动 | `130-after-present` / `132-delivered-status` 对话区 |
| F12 | 衔接·并发写 | 已实证 | `hitl-answer` 在 HITL2 后写 `question.md`/`journal.md`，Lead 紧接着编辑同一文件两次触发 `file changed since it was read` | `health.lastTurnError`；session seq 599；Lead 重读后成功 |
| F13 | 底层·旧实例迁移 | **已跑通（复用当前 profile 的捷径）；1 个 404** | 复制 0.3 旧 home/旧 workspace，在 3745 以当前 0.4 打开：旧会话可列出/打开、终稿可读；但冷启动原路径仍 3 次被 120s 截断，旧会话打开时 `api/changes.summary` 404 | `200-migration-landing` / `201-migration-old-session`；`dsh040-migration-up-retry3.log` |
| F14 | 验证链·自动交付 | **代码级已确认** | `run-e2e --auto-hitl2` 在代答前跑 `runGates` 但忽略返回值；`hitl-answer` 交付闸只看 readiness，不看 node-gate/silent-zone，门红仍可自动定稿 | `tools/channel/run-e2e.ts:310-311`；`planAfterWatch`；`hitl-answer` 交付闸 |

## 2. 逐项证据

### F01 · `hitl-answer` 与 0.4 中文预览说明

**现象**：`run-e2e` 首次在 HITL1 停下：`HITL 代答 → exit 3`。日志先是目标会话行点击 10s 超时，随后报「侧栏零可见行」；但独立浏览器在同一时刻能看到会话行。

**直接证据**：
- `runtime/dsh040-ui-audit-e2e2.log`：`第 1 轮 → HITL-PENDING · answer` → `HITL 代答 → exit 3`。
- `runtime/instances/dsh040-ui-audit/runs/2027-01-01T06-00-29-738Z/hitl-1.log`：`目标会话行点击失败（TimeoutError: locator.click: Timeout 10000ms exceeded.`；随后 `侧栏可见行样本 …（侧栏零可见行）`。
- `runtime/dsh040-ui-audit/shots/000-landing.png`：新浏览器上下文里仍有「预览版说明」模态，按钮是「继续」，会话行在其后可见。
- `runtime/dsh040-ui-audit-hitl1-manual.log`：在共享 `dismissPreviewNotice` 关掉遮罩后，同一 `hitl-answer` 命令 exit 0，2 次点击、3/3 题、盘侧与意图对账通过。

**根因**：`tools/channel/hitl-answer.ts` 自己维护了一份「测试须知」关闭循环，只认 `Continue / 我知道了 / Got it`，不认 0.4 中文预览说明的「继续」；而 `checks/lib/shared/web-ui-nav.ts` 的共享 `dismissPreviewNotice` 已经包含「继续」。这是同一浏览器启动知识的两份实现漂移。0.4 的预览说明是版本化 onboarding（`ui-settings-models` 的 `welcomeNoticeVersion`），新浏览器上下文必须显式确认；它不是包内 UI。

**未完全归因**：同一条命令随后又出现一次 `not-in-scope`（零可见行），当时独立浏览器 1600×2600 能直接找到该行。先记为同族第二次现场，不把「零可见行」的诊断文案当作事实；待 HITL2 再观察是否复现。

**第二次失败的新证据**：`hitl-answer` 只固定等 6s 就开始扫行，不等待“会话行已渲染”的谓词；当前同操作测量会话行出现时间为 0.85–2.5s，但第二次失败发生在主机 load≈43 的窗口（06:04:54）。`sidebarMissVerdict` 只根据“扫到几行/是否搜索”判 `not-in-scope`，没有“页面还没就绪”这一态，所以零可见行不等于会话不在范围。最小安全改法是共享 `dismissPreviewNotice` + 用行谓词等待（或明确的 ready 信号）+ 诊断二分；不要只补一个「继续」标签。HITL2 手工执行成功，未再复现。

### F02 · 原生 subagent 活跃时被当成 TIMEOUT 并注入「继续」

**现象**：Lead 在 14:08 派完两个 `research-worker` 后按原生通道结束当前回合（`turn/end`，`reason.kind=completed`），两个 worker 仍在后台跑。06:09:39 的 `watch-run` 输出：
`turnOpen=false`、`liveSubagents=[worker-official, worker-quant]`、`health.stalled=false`、`quietMs≈58s`。它仍以 `STATE: TIMEOUT` 退出。`run-e2e` 随后按 `planAfterWatch(TIMEOUT)=wake` 发了一条「继续」。

**直接证据**：
- `runtime/dsh040-ui-audit-e2e4.log`：`第 1 轮 → TIMEOUT · wake（本轮无状态变化，发一次「继续」唤醒）`。
- `runtime/instances/dsh040-ui-audit/home/sessions/.../session.v4.jsonl.zstd` 的 seq 206–210：`turn/end` 后立刻出现 `agent/inbox/spliced target=next-turn`（内容「继续」），随后 `turn/start`、`user/message`「继续」。
- `runtime/dsh040-ui-audit/shots/070-collapsed.png`：对话区真实出现一条用户消息「继续」。
- 醒来后 Lead 看到两个 worker 仍在跑，调用 `wait_agent({timeout_ms: 600000})`；watcher 下一轮才因 `turnOpen=true` 判 `RUNNING`。

**为什么是体系性问题**：0.4 删掉 workflow 引擎后，正常路径变成「Lead 派原生 subagent → 无本地工作时结束回合 → worker 完成通知再唤醒」。`watch-run`/`run-e2e` 的活性模型仍以 Lead 单回合的 `turnOpen` 为中心；`liveSubagents` 非空且 `stalled=false` 的组合被当成超时。结果不是“慢”，而是**主动往一场正在跑的研究里塞用户消息**，消耗 wake 预算并污染对话。

**本轮补的重放证据**：把本轮父会话日志截到 `seq ≤ 204`（`turn/end`，注入「继续」之前），用 `runStateOf` 重放得到 `turnOpen=false`、`liveSubagents=[worker-official, worker-quant]`、`runSettled=false`、`health.stalled=false`。候选谓词 `turnOpen || liveSubagents.length > 0` 判为 RUNNING；说明修复只需要把已有 `liveSubagents` 纳入 `watch-run` 的 RUNNING 条件，不需要新协议。证据：`runtime/dsh040-ui-audit/c1-prefix.ts` 与 `runtime/dsh040-ui-audit/tmp/c1-prefix.zstd`。

### F03 · 侧栏「未完成 · 点此继续」与状态页「研究推进中」并存

**现象**：在上述 Lead 回合已结束、两个 worker 活跃的窗口，侧栏行写「未完成 · 点此继续」，点开对话可见「研究已记录」；右栏「研究状态」却写「研究推进中——组队」「活跃：worker-official · worker-quant」，对话区还写「已完成，用时 8分10秒」。

**证据**：`runtime/dsh040-ui-audit/shots/020-after-hitl1.png`、`030-initial`、`040-status`（或后续 `041-status`）；`watch-run` 的 `turnOpen=false/liveSubagents` 状态。Lead 醒来并 `wait_agent` 后，侧栏又回到「正在收集与核验资料…」。

**判断**：这是 F02 同一活性模型在 UI 投影上的第二个出口。危险在于侧栏文案是**行动召唤**（「点此继续」），会把用户引导成再发一条消息，恰好复制 watcher 刚犯的错。需要把「Lead 回合开着 / 仅 worker 活跃 / 真停摆 / 等 HITL / 已交付」分成不同运行态，而不是只用 `turnOpen` 推「未完成」。

**落地接缝**：状态页已经通过 `useStatusFeed` 的 `subagentCatalog`/成员状态显示「研究推进中——组队」；侧栏行用父会话 `running`，顶栏胶囊用 `sessionRunning || hasOpenTurn(events)`，两者都没消费子代理活跃。数据是可得的：父会话 `subagentCatalog` 给出 childId，子会话 `running` 给出忙闲；或扩展 `researchRun` 投影，折 `subagent/catalog` 与 `subagent-settled` 的 inbox 通知。先修 watcher 是安全的；UI 传播需要定“等待队员”的文案与是否扩投影字段。

### F04 · 推理脉络的 plan↔Team 映射与原生 worker 路径脱节

**现象**：本轮有 2 个 worker、6 张有效证据卡、1 个 Critic，状态页「队员动态」能看到 worker-official/worker-quant/critic-1；推理脉络却一直显示：

- `Team 0 任务 · 完成 0`
- `已映射 0 · 未映射 4`
- 「图谱无法判断 4 个 plan 节点的进度（未映射 4）：plan 的 task_id 还没回填、指向的任务已不在当前 Team 板，或被多个节点声明」

**证据**：
- `runtime/dsh040-ui-audit/shots/041-graph.png`、`041-status.png`。
- `runtime/instances/dsh040-ui-audit/workspace/drt_2025-global-temp-records/plan.md`：W1.1/W1.2/W2.1/W3.1 的 `task_id` 全为 `—`。
- `packages/deep-research-pack/presets/lead/skills/team-assembly/SKILL.md`：`research-worker`「不进 Team 任务板」；`content/templates/run/plan.md` 明写这类节点的 `task_id` 仍写 `—`。
- `packages/deep-research-pack/src/client/research-graph/internal/ResearchGraphTab.tsx`：plan↔任务映射读 `agentTeam` 投影与 plan `task_id`；`subagentCatalog` 只用于成员 chips，不参与 plan 映射。

**为什么是体系性问题**：0.4 迁移把同质取证从 workflow/Team 任务板迁到原生 `subagent`，但图谱的映射数据源没有跟着迁移。正常路径必然产生 `task_id=—`、Team 0、未映射 4；界面把这种正常态渲染成「映射缺口」告警。它不会阻止交付，却会让用户以为研究图坏了；也让「推理脉络」无法承担它承诺的“节点进度”观察面。需要决定映射源是 `subagentCatalog` 的 activation/label、Lead 的 cell 分派，还是保留 Team 任务板作为可选镜像；这不是单改一条文案。

**落地可行性**：`plan-core.ts` 的 `PLAN_COLUMNS` 已支持可选列；新增 `worker`/`cell` 字段需要同步 `PLAN_COLUMNS`、`PlanNode`、plan 校验、图谱映射、模板与技能。图谱已有 `subagentCatalog` 与 `WorkerChips`，可把 `worker` 名精确匹配到子会话；另一条更小的路是把 worker 节点明确标成“原生 worker 执行、不提供任务级映射”，不再报缺口。前者是产品信息量更大、改动更大；后者是诚实降级、改动小。需要用户拍板“是否必须显示 worker 节点进度”。

### F05 · 冷启动 120s 总预算仍把“一条 up 自愈”截断

**现象**：第一次 `run-e2e --prompt-file ... --instance dsh040-ui-audit` 在起通道处 exit 2：`run-driver up 未绿（exit 1）`。启动日志显示 profile 重建完成、web 监听已起，但 120s 总预算到点后 `start-channel: cancelled by SIGTERM`。随后单独重跑同一条 `run-driver up`，exit 0、GREEN。

**证据**：
- `runtime/dsh040-ui-audit-e2e.log`、`runtime/instances/dsh040-ui-audit/runs/2027-01-01T05-50-03-066Z/run-driver-up.log`。
- `runtime/instances/dsh040-ui-audit/state/run-driver-boot.log`：`boot-run: research profile 组合不完整或缺席——重建…` → `boot web…` → `start-channel: cancelled by SIGTERM`。
- `runtime/dsh040-ui-audit-up-retry.log`：重试 exit 0、`浏览器面：GREEN`。

**归类**：上轮 `post-05-live-ui-audit` 的 F13（启动总预算把 profile 重建 + 冷启动算在一起）在 0.4 上仍存在；本轮是第二次独立现场。不是 0.4 新引入，但属于用户会撞到的“启动不成功、重跑才行”。先留证，不在本轮修。

### F06 · 方法库「读取已完成研究」列出未交付 run

**现象**：方法库 → 新建 → 方法来源面板的「从研究沉淀」下，出现 `drt_2025-global-temp-records`；此时它还在飞、没有 `final/`、没有 `delivered.json`。

**证据**：`runtime/dsh040-ui-audit/shots/051-new.png`；`packages/deep-research-pack/src/client/method-library/store.ts` 的 `loadRunNames()` 只过滤 `entry.type === 'directory' && entry.name.startsWith('drt_')`，不检查交付/验收；后续 `selectRunSource()` 才判断 `delivered.json`/`acceptance.md` 并标不合格。UI 标题却写「读取已完成研究」。

**判断**：即使选中后会被标“不合格”，列表层已经把在飞 run 当成已完成来源；用户会先被误导再被拒。应把“可读 run 目录”与“可沉淀方法”的资格分成两层，并让文案/过滤同源。属 P2 级体验/语义问题，不阻断研究。

### F07 · 「研究档案」与「补位」在异常态下的重复和内部词

**现象**：
- 活跃 run 运行中，左栏已显示「进行中 1」；同时「研究档案 0 / 补位 / 全部」常驻，空态占位也出现。
- 当状态页发现 `final.md` 哈希与 `review/readiness.json` 不一致时，侧栏研究档案计数变成 1，出现带「冲突」chip 的同一 active run；点开研究档案后，模式从「补位」变「全部」，内容是该 run 的完整研究问题，不是会话标题。
- 搜索「气温」时，同一 active run 仍以研究档案结果出现，并带「进行」chip。

**证据**：`runtime/dsh040-ui-audit/shots/070-active.png`、`070-archives-open.png`、`070-archives-all.png`、`070-search.png`、`041-status.png`。

**口径待定**：`docs/contracts/client-ui.md` §2.1 允许「补位」露出“读取失败/审查异常目录”，所以冲突态被露出**可能是设计**；但界面没有解释为什么“进行中”的 run 同时算“研究档案”，且「补位/全部」是内部设计词。上轮 F07（搜索全量重复）曾被判“设计如此”，本轮在**打开抽屉**而非搜索的路径又观察到同一重复，建议重新定口径：档案面到底只放“未被进行中/研究报告覆盖的目录”，还是兼做异常收件箱？若兼做，应换名并解释 chip。不是简单的文案改动。

**为什么打开就变「全部」**：`ResearchSidebarBrowser.tsx` 在 `delta.length === 0 && all.length > 0` 时自动 `setArchiveMode('all')`，让空抽屉有内容可看。这解释了「研究档案 0」点开后变成「研究档案 1 / 全部」；不是偶发渲染。问题是这个“空态回退”把已覆盖的 active run 重新塞进档案面，和“默认补位”承诺冲突。

### F08 · 交付成功 ≠ 验收成功：两道真红与界面“已交付”并存

**现象**：`bundle_freeze_delivery` 冻结 `final/v1.md`、`present` 成功、`run-e2e` 报 `RUN-SETTLED`；但 `run-accept` 预检拒绝，没有写 `delivered.json`/`acceptance.md`。界面此时已经显示「研究报告 1」「报告已就绪」，状态页写「已交付」「报告已交付」。

**`run-accept` 的两道真红**：
1. `node-gate` 门 A：`有 lens 的 run 缺 topic × lens 覆盖表（表头须含 topic 与 lens）`。`topics.md` 的 T1 声明 `lenses: [official, quant]`，`review.md` 没有该表。
2. `silent-zone-audit`：`MAJOR seq201 turn1 正在等待派发的检索任务完成。` 这是 Lead 在 HITL1 与 HITL2 之间的可见文本，违反静默区零播报合同；它在 `继续` 注入之前就已存在，不是本轮自动化造成的。

**通过的项**：`evidence-audit` CRITICAL 0（6 份证据、17/17 URL 溯源、50/50 摘录回溯、23/23 final 链）；`protocol-audit` PASS；`path-hygiene`、`secret-scan`、日期 sanity 均 PASS。把 `evidence-audit --write --sessions <实例 sessions>` 补跑后，`node-gate` 的 audit.md 项消失，只剩覆盖表。

**证据**：`runtime/dsh040-ui-audit-run-accept.log`；`runtime/dsh040-ui-audit-node-gate-after-write2.log`；`runtime/dsh040-ui-audit-e2e5.log`；`runtime/dsh040-ui-audit/shots/132-delivered-status.png`；session seq201（静默播报）、seq 542/578（freeze/present）。

**为什么是体系性问题**：`present` 是交付见证，`run-accept` 是操作侧验收；两者在数据上是不同事实，但 UI 只消费前者。Lead 的终局自述虽然提到「audit.md / delivered.json 由操作侧 run-accept 落盘」，但只泛称待办，同时写「Critic 三轮 PASS、bundle_preflight CLEAN」，没有把这两道红带出来。用户看到的是完成态，操作侧看到的是红。这个断层会把“已交付”误读成“已验收”。至少应把验收红项作为交付后可见状态/操作侧回执的一部分；是否让 UI 区分 delivered/accepted 是产品口径问题。

**为什么 Critic 会提交 PASS**：`packages/deep-research-pack/src/review-readiness-tool.ts` 的 `review_submit_readiness` 只校验 review 非空、判定行、final 哈希与 claim 覆盖，不校验 `topic × lens` 覆盖表；覆盖表 parser 只在 `checks/lib/gates/review-contract.ts`，产品包不能直接引用。Critic persona 的产出要求也只写“按 CRITICAL/MAJOR/MINOR 列位置与修复建议 + 判据清单”，没有显式写覆盖表。于是 Critic 可以提交 PASS，Lead 可以 HITL2/present，直到交付后 node-gate 才发现。要在提交期拦截，需要把纯 parser 收进 pack 的 review 领域，让 `review_submit_readiness` 与 node-gate 共用；这是跨层重构，但证据已足够。

### F09 · `run-e2e` 与 `run-accept` 的 audit.md 顺序依赖

**现象**：`run-e2e` 在交付后按 `node-gate → evidence-audit → silent-zone-audit` 的顺序跑门，且不调用 `evidence-audit --write`。`node-gate` 门 A 要求 `audit.md` 在场；`run-accept` 又在预检红时不写 `audit.md`。因此一个证据链干净的 run，第一次跑 `run-e2e` 也会先因 `audit.md 缺席` 红；必须先单独跑 `evidence-audit --write` 才能让门 A 只判内容项。

**证据**：`runtime/dsh040-ui-audit-e2e5.log` 的三门顺序与 exit 1；`runtime/dsh040-ui-audit-run-accept.log` 的 `audit.md 缺席`；`runtime/dsh040-ui-audit-evidence-write2.log` 的 CRITICAL 0 与 `audit.md` 已写；`runtime/dsh040-ui-audit-node-gate-after-write2.log` 只剩覆盖表红。

**附带教训**：`evidence-audit --write` 若不带 `--sessions <实例 sessions>`，会落到默认 dev home，找不到隔离实例会话，报 CRITICAL 17（`runtime/dsh040-ui-audit-evidence-write.log`）。这不是证据链坏了，是工具默认作用域与隔离实例不一致。`run-e2e` 已正确传 `--sessions`，手工操作者需要知道同一条。

**归类**：这是验证工具的顺序/作用域问题，不是研究内容缺陷。它放大了 F08：操作侧必须记住一套隐含顺序，才能看到“真正剩余的红”。

### F10 · 「已交付」与「当前工作稿」并存（旧类 F12）

**现象**：状态页写「v1 已交付 · 当前工作稿」，但 `final.md` 与 `final/v1.md` 的 SHA-256 完全相同（`0b0cb0a5983c…`）。用户会以为还有未交付的新改动。

**证据**：`shasum -a 256` 两文件同值；`runtime/dsh040-ui-audit/shots/132-delivered-status.png`。

**判断**：上轮 `post-05-live-ui-audit` 的 F12 原样复现；不是 0.4 新引入。它需要产品口径：是只看“有 final.md”就标当前工作稿，还是比较内容/版本；若是同版副本，应显示「同版」而不是「当前工作稿」。本轮不修。

### F11 · 改动归属：巡检代理的 `_backlog` 写入被算进 Lead 的「已编辑」

**现象**：交付后对话区「已编辑 7 个文件」里包含 `_backlog/research/README.md`、本报告与题名页；Lead 自己只改了 bundle 文件。它们被算进 Lead 的改动，是 `workspace/changes` 的 repo-root 语义（工作区嵌在宿主 git 仓内）。

**证据**：`runtime/dsh040-ui-audit/shots/130-after-present.png`、`132-delivered-status.png`；上轮 F08 同形。

**判断**：这是旧类/上游边界，不是 0.4 新 bug；但用户可见的归属错误仍然真实。对“研究工作区位于 git 仓内”的用户，界面会把同仓其他改动算进研究。可选的体系化处置是 e2e 实例移到仓外/独立 git 根，或产品层按 workspace 子树限定 `workspace/changes`。本轮只记录。

### F12 · HITL 代答写 provenance 与 Lead 编辑同一文件冲突

**现象**：`hitl-answer` 在 HITL2 成功后写 `question.md` 与 `journal.md` 的「代理模拟」行；Lead 紧接着用旧读结果编辑 `question.md`、`journal.md`，两次得到 `file changed since it was read — re-read the file`。Lead 重读后成功，没有数据丢失。

**证据**：`health.lastTurnError` 两次变化；session seq 599 的失败与后续重读/成功；`runtime/dsh040-ui-audit-hitl2-manual.log` 的 provenance 写入。

**判断**：这是两个写者的并发协议问题：自动化必须在答案落地后写账，Lead 在答案后立即继续写账。当前靠工具“读后写”保护与 Lead 重试恢复；但每次自动代答都可能多一轮工具错误。需要决定是让 Lead 在 HITL2 后先重读、让 provenance 写在一个串行点、还是给 bundle 写一个短锁/版本令牌。不是 UI 文案问题。

### F13 · 旧 0.3 实例迁移 UI：旧会话可读，但标准启动路径仍被 120s 截断

**做了什么**：复制旧 `post05-e5` 的 home（v2 `workspace.json` + 旧会话日志）到 `runtime/instances/dsh040-migration-ui/home`，保留旧 workspace 打开，用当前 0.4 在 3745 起通道；只删除复制 home 里的 stale locks，未动旧 home 与旧通道。

**标准路径失败**：连续 3 次 `run-driver up` 都在 120s 总预算处 `exit 2 / NOT-RUN`；boot 日志显示 profile 重建进行中，pack 构建在截止前刚完成，随后 `start-channel: cancelled by SIGTERM`。当时主机 load average≈43。

**绕开启动预算后的结果**：把当前实例的 `profiles/deep-research` 复制进迁移 home（跳过旧 profile 重建；旧会话日志、旧 workspace、v2→v3 workspace store 仍保留），`run-driver up` exit 0、浏览器面 GREEN。随后：
- 首屏侧栏显示「研究报告 1」和旧标题「2025 年全球平均气温是否创新高」；
- 旧 0.3 会话可打开，`final/v1.md` 审计版可读，读者/审计/核查清单工具栏与专注阅读入口在位；
- 没有 pageerror、没有崩溃；旧会话的 `environment/change` 缺失没有阻止读取；
- 但打开旧会话时出现 1 个 `HTTP 404 /api/changes.summary?sessionId=…&seq=637`，对应的「已编辑文件」摘要卡没有出现。它不影响 final 读取，但属于旧会话读面的残余 404；可能与旧日志缺少 0.4 `environment/change` / changes 端点语义有关，需上游或后续确认，不在本轮定根因。

**证据**：`runtime/dsh040-migration-up.log`、`dsh040-migration-up-retry.log`、`dsh040-migration-up-retry2.log`、`dsh040-migration-up-retry3.log`；`runtime/dsh040-ui-audit/shots/200-migration-landing.png`、`201-migration-old-session.png`；`runtime/dsh040-ui-audit/shots/201-migration-old-session.json`（errors/failed 字段）。

**结论**：旧 0.3 会话的**读取/呈现迁移**已通过（在复用当前 profile 的捷径下）；**标准升级启动路径**仍被 F05 的 120s 预算阻断，不能写“标准迁移通过”。旧会话的 `changes.summary` 404 是一个单独的兼容残余，需在 C4/C8 之外单列观察。

### F14 · `--auto-hitl2` 可越过已知红门自动定稿

**代码事实**：
- `tools/channel/run-e2e.ts` 在 `plan.action === 'answer'` 且 `deliveryCard` 时先 `runGates(...)`，但没有检查返回值，随后无条件调用 `hitl-answer`（第 310–311 行）。
- `hitl-answer` 的交付代答闸只读 `review/readiness.json` 的 PASS/FAIL 与最终稿哈希绑定；它不跑 `node-gate` 的覆盖表检查，也不跑 `silent-zone-audit`。
- 因此只要 Critic 的 `review/readiness.json` 是 PASS，`--auto-hitl2` 就会自动选「定稿」；即使 `node-gate` 门 A 因 review 覆盖表红、或静默区有播报，也会照常交付。我们本轮因未开 `--auto-hitl2` 而停在 HITL2，但代码路径已经存在。

**证据**：`tools/channel/run-e2e.ts` 的 `if (deliveryCard) runGates(...)` 与紧随其后的 `hitl-answer` 调用；`checks/lib/channel/run-e2e.ts` 的 `planAfterWatch`（`deliveryCard && !autoHitl2` 才 stop-human，否则 answer）；`tools/channel/hitl-answer.ts` 的 `deliveryAnswerGuard` 调用只接 readiness/binding。

**判断**：这是 C4 最危险的一条自动化路径：门已经跑了，但结果没有成为交付的前置。修复应把“门红/未跑”变成自动代答的硬阻断，而不是只把红写进日志。它不需要真模型复现，代码级即可证明；但落地时必须补一条“红门下 `--auto-hitl2` 不得调用 hitl-answer”的反证测试。

## 3. 初步体系化归因（尚未定稿）

### S1 · 原生 subagent 的活性/所有权没有单一模型

F02、F03 是同一根因的两面：0.4 迁移把执行从 workflow/Team 任务板改为 Lead 的原生 `subagent`，但运行态仍以 Lead 回合是否打开为中心。`watch-run`、`run-e2e`、侧栏、状态页各自从 `turnOpen`/`health`/`liveSubagents` 拼状态，没有共享一个「run 是否仍在推进」的判定。结果是**正常结束 Lead 回合以等 worker** 被误判为超时，自动化发「继续」，界面也劝用户「点此继续」。

后续要回答的不是“给 watch-run 加个 if”，而是：`run` 的活跃度由谁定义？`liveSubagents`、`subagent/settled` 通知、`wait_agent`、`goal-round-driver`、`turnOpen` 谁是主事实？所有观察面是否消费同一个投影？

### S2 · 浏览器启动知识有两份 owner

F01 是共享 `dismissPreviewNotice` 与 `hitl-answer` 私有弹窗循环的漂移。DSH 0.4 把预览说明改成版本化 onboarding，中文按钮是「继续」；共享助手已适配，私有循环没跟上。更一般地，任何在 `hitl-answer` 里重写的浏览器首屏处理（遮罩、侧栏定位、固定等待）都可能再次落后。后续要决定是否把“打开通道→关 onboarding→定位会话→等可操作”收成一个浏览器会话适配器，而不是在每个脚本里各写一份。

### S3 · 运行生命周期词表与过滤没有单一事实

F06、F07（以及此前审计的 F09/F12 类）共同说明：界面把“目录存在”“有 final.md”“已交付”“审查异常”“仍在飞”混成不同组件里的各自判断。方法库标题写“已完成研究”，列表按目录名；研究档案按覆盖/异常分区但用“补位/全部”；状态页又按 `turnOpen` 推“未完成”。需要把 run 的**交付态、活性态、异常态、覆盖态**分开建模，再让标题/过滤/排序/计数同源。

### S4 · 启动预算是阶段总和，不是分阶段预算

F05 是旧 F13 的复发。冷启动 profile 重建、web 启动、probe 验证共享 120s；任一阶段变慢就把整条 up 截断。后续要决定分阶段预算、可恢复的启动状态，还是只把重建与 boot 拆开；先记录，不在本轮修。

### S5 · 图谱的 plan 映射数据源未随执行引擎迁移

F04 是 0.4 迁移的“读侧/观察侧”遗漏：写侧已切到原生 subagent，读侧仍要求 Team 任务板。后续要决定 plan 节点到 activation 的映射由谁产出、是否保留 Team 任务板镜像、未映射时的默认呈现是否应从“缺口告警”改为“原生 worker 路径的正常未知”。这不是一个图谱 bug，而是迁移面的完整性。

## 4. 正面证据与已排除

- HITL1 三问卡真实渲染（`010-session-hitl1.png`）；手动 `hitl-answer` 在共享遮罩关闭后 2 次点击、3/3 题、盘侧与意图对账通过，说明卡片交互/答案语义本身可走通。
- HITL2 交付审阅卡真实出现（`100-hitl2.png`）：三选项、推荐项预选、1/1 题；手工 `hitl-answer` exit 0，盘侧 1/1 实质作答、意图对账通过，并写入代理模拟 provenance。状态页页签名翻为「状态 · 待拍板」，顶部横幅与阶段轨道同步。
- 方案 3A 的折叠态 HITL 点在 1440×900 与 900×760 实测存在：`research-sidebar-hitl-dot` 7×7，落在 36×36 重开钮右下角，aria-label 为「展开侧栏 · 1 场研究等你拍板：<标题>」；没有 HITL 时不渲染。
- 状态页对 `final.md` 哈希与 readiness 签名不一致的检测是**正确的**：`审查未定——声明与 review.md 冲突`、`final.md 内容哈希 … 与 review/readiness.json 过审签名不一致`；没有把修订中的工作稿冒充审查通过。
- 方法库：我的库空态、内置参考 5 条、详情四字段、8 视角弹窗、新建来源面板均能渲染，零 console error；默认弹窗的「深度 / 输出 / 来源 / 权威 / 时效」与即时保存提示也正常渲染（`060-defaults.png`、`061-defaults-output-menu.png`）。
- 文件页签能显示 workspace 根与 `drt_*` 目录（0.4 WorkspaceFiles 绝对路径读面在本轮可用）；终稿页签的「读者 / 审计 / 核查清单」、证据卡页签（从来源引用打开）、章节目录、专注阅读入口、下一版优先项预填都能渲染。证据卡页签显示 A 级、一手信源、原文摘录与「打开原文」。
- 所有逐页脚本的 console error / pageerror 为 0，HTTP 4xx/5xx 为 0（除未触发的 git 变更面）；终稿审计版、证据卡、状态页、图谱、方法库、默认弹窗、设置、窄屏都没有破版或横向溢出。
- 证据链本身干净：`evidence-audit` CRITICAL 0（6 份有效卡、2 份缺口卡、17/17 URL 溯源、50/50 摘录回溯、23/23 final 链）；`protocol-audit`、`path-hygiene`、`secret-scan`、日期 sanity 均 PASS。
- 1100×760 与 390×844 的空白首屏无横向溢出；390 窄屏为抽屉式侧栏，布局干净。
- 设置弹窗仍为「通用设置 / 模型 / 远程连接」三栏；通用设置底部仍有上游已知的「版本与更新」空标题，模型页可打开、远程连接页显示 localhost 无法跨设备登录的提示（D1=A 决策，非本轮新缺陷）。

## 5. 待继续验证（本轮不提前下结论）

1. HITL2 已完成，手工 `hitl-answer` exit 0；没有复现第二次 `not-in-scope`。首答的 F01 已用共享关闭验证，第二次失败的精确原因仍未完全归因。
2. 终稿读者/审计/核查清单、证据卡、交付后状态与图谱已看；HTML/brief、rerun 版本切换、归档后回看、专注阅读的完整退出路径尚未专项操作。
3. 交付后推理脉络仍 4/4 未映射、Team 0 任务；F04 从“进行中暂时态”确认为“交付后仍存在”。
4. 0.3 旧实例的**读取迁移**已通过（复用当前 profile 捷径；旧会话可打开、终稿可读）；标准升级启动路径仍被 120s 截断，旧会话有 `changes.summary` 404，不能写成“标准迁移完全通过”。
5. `run-accept` 的两道红（review 覆盖表缺失、静默区 1 条播报）是真实门禁结果；UI 已显示“已交付”，但没有展示验收红。这是产品口径与验证链的待拍板点，不在本轮直接改。
6. `watch-run` 的 `health.lastTurnError` 非空但 `stalled=false` 时仍判 `RUNNING`：本轮 Lead 在两次 `file changed` 后都自行恢复，暂不列为独立缺陷；若再次出现“有错误且无后续活动”的长静默，再作为独立观察。
7. HITL2 卡片上的「跳过」是上游通用问询行为；本轮未测试“跳过并提交”后 Lead 如何解释空答案。若允许它成为交付审阅的默认出口，可能与“必须显式定稿”的语义冲突，需单列口径。

## 6. 下一步

本页只负责“事实与证据”。下一步另落一页 [2027-01-01-systemic-synthesis.md](2027-01-01-systemic-synthesis.md)，把 F01–F14 收敛成少数体系性根因与待拍板选项；在用户拍板前不改产品代码、不逐项开 bug 卡。若需要卡，按体系性根因成组开，而不是 F01…F14 一条条修。
