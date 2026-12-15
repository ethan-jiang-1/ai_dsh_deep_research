---
topic: preference-entry-and-hub
intent: 系统梳理 V7 整体交互流程背后的四层数据平面、三维正交状态机（Stage × Liveness × Health）、源码机制缺口（M6–M13，含统一方法 Meta 索引与 Top-3 召回）以及「Agent 犯错 / 人犯错 / 断断续续被打断」全周期容错与恢复设计。
---

# 整体交互、底层数据与断续容错系统设计（V7 底座规范）

> 所属课题：[preference-entry-and-hub（已定性）](README.md) ｜ 上位架构：[2026-12-15-v7-architecture.md](2026-12-15-v7-architecture.md) ｜ 交互规范原型：[prototype-v7.html](prototype-v7.html) ｜ 执行卡：[2026-12-15-v7-final-ux-architecture-closure.md](../../settled_issues/2026-12-15-v7-final-ux-architecture-closure.md)（`已结`）
> 权威基线对照：[data-model.md](../../../../docs/contracts/data-model.md) · [client-ui.md](../../../../docs/contracts/client-ui.md) · [state-and-recovery.md](../../../../packages/deep-research-pack/content/generic/state-and-recovery.md) · [nodes-contract](../../../../packages/deep-research-pack/presets/lead/skills/nodes-contract/SKILL.md)

---

## 1. 为什么不能只按“单会话快乐路径”设计交互

把“按钮放哪、抽屉怎么开”的局部博弈往深里挖，会发现深研插件真正困难的地方在于：**它不是一个单会话、单次请求、内存一气呵成的聊天 UI，而是一个跨越多次会话、多种角色、多份异步文件且随时可能被打断的分布式工作流。**

在真实运行里，用户的操作随时可能遇到三类常态逆境：
1. **断断续续被打断**：发完首问还没建出 bundle 就断网或点 Stop；HITL1/HITL2 挂起超时落定后跨天回来；研究跑一半合盖休眠、触发 0.6 上下文压缩、重启进程甚至换目录打开，留下没有活跃会话绑定的半截 `drt_<slug>/`；或者交付 `v1` 后又同 bundle 重开 `v2`。
2. **Agent 犯错**：写坏 `protocol.json`、`review/readiness.json`、`review/claims.json` 或八字段证据卡；Critic 审查反复 `FAIL`；工具连续失败 8 次触发熔断；未过审或未拍板就抢调 `present` 被单调守卫拦截；写完 `final.md` 忘调 `present` 就半途停嘴；立项预检读了旧 bundle 造成串台。
3. **人犯错与反悔**：选错工作区；手改坏 `research-defaults.json` 或方法库出现多默认冲突；开题三问点错选项、手滑折叠问答卡、或到计划确认时临时改主意；研究跑了一半才发现漏给约束（分不清“改本场”还是“改下场默认”）；交付后误删盘上 `final/vN.md`、误归档会话，或方法库编辑一半误切页签。

只要底层数据、状态机与容错恢复没有围绕这三类逆境系统性对齐，再漂亮的界面在真机使用中都会出现**“假绿灯（明明停了还说在跑）”“假消失（配置坏了悄无声息）”“死胡同（半截档案接不上）”**或**“串台污染（改了下场默认却漂进正在跑的这一场）”**。

---

## 2. 四层底层数据平面与权威优先级

对照 [data-model.md](../../../../docs/contracts/data-model.md) 与包内真实实现，系统运行依赖 **4 个物理载体分离、异步演进的底层数据平面**：

| 平面 | 物理载体 | 权威职责与写入机制 | 关键状态耦合与快照边界 |
|---|---|---|---|
| **① 工作区定制面** | `<workspace>/research-defaults.json` + `<workspace>/method-library.md` | “下一次开题的推荐起点与方法知识库”；唯一写路径 = `/research-defaults` 命令（仅写前者 3 轴基线，不再放只读方法行）与 `mutateMethodLibrary`（`flock` 文件锁 + `LibraryEntry.meta`/`sections` 回读校验，仅写后者）；`guards` 硬拦裸 `write/edit/apply_patch` | **协议提交点（Protocol Commit）+ 两级渐进披露**：① 本场 `protocol.json` 锁定（`approved`）前它是活输入，Host 只注入内置+自建的 Tier 1 轻索引（`name/kind/summary/whenToUse/isDefault`）供按题选 Top-3，拍板后按需读 Tier 2 执行四字段；② 协议锁定后本场只认 bundle 快照，工作区定制面不得再动态串扰在跑会话 |
| **② Run Bundle 事实面** | `<workspace>/drt_<slug>/`（及 `archive/`、`_abandoned/`）下 `run.md`、`protocol.json`、`question.md`（含 `§Decisions` / `§研究方法`）、`topics.md`、`plan.md`（+ `plan/vN.md`）、`leads.md`、`evidence/*.md`、`findings.md`、`review.md`、`review/claims.json`、`review/readiness.json`、`final.md`、`final/{vN,readable-vN}.md`、`delivered.json` | **研究事实与断点续跑唯一正本**（D17/D28：文件即接口、在场即完成、三位置只作操作桶，跨会话续跑不依赖聊天记忆） | 所有工件读取统一经 `readArtifact` 输出五态（`ok / absent / empty / unreadable / invalid`），严禁把读失败或空文件静默折成“未到此步 / 0 份” |
| **③ DSH Session 事件面** | `SessionEvent` journal + Host `sessionProjections`（`researchRun` / `agentTeam` / `subagentCatalog` / `methodLibraryOperation`）+ `research:run-anchor` | **交互与在飞执行事件正本**（`ask_user_question` timed 挂起、`turn/start`–`turn/end`、`deliverables/presented`；7 个 preset/worker 在 `thresholdRatio: 0.6` 自动压缩后靠 `research:run-anchor` 保住 `slug/phase/hitl/delivered/readiness` 离散锚点） | 客户端 `follow` 初始历史受限于尾窗（`DEFAULT_MAX_MESSAGES = 50`）：`pending` 靠尾窗事件折算，`passed` 靠盘上文件事实锚定（`deriveAnchors` 混合折算） |
| **④ 驾驶舱派生观察面** | `DefaultsStore` · `StatusFeedState`（`BindingTrust` + 轮询扫描） · `FinalAvailabilityStore`（60s TTL 三态 `available/missing/unknown`） · `SidebarPartition` · `RunsCatalog`（`owned/orphan`） | **只读投影（D18）**：永不直写研究事实、永不越权自动发消息（一切续跑、追问、纠偏均通过 `inputActions` 预填草稿，由人回车确认） | 当事件面与盘面短暂脱节（断流、停机、孤儿目录、误删终稿、写半截）时，观察面负责诚实降级并给出确定性恢复出口 |

### 关键架构律：协议提交快照边界（Protocol Commit Snapshot Isolation）

整个用户交互必须沿**「协议提交边界」**切成两半，而不是简单按 `blank` 切：
- **协议锁定前（Pre-Commit：`S0` 输入活跃 + `S1` HITL1 问卡挂起 `2A/2B`）**：工作区默认与方法库还是“本场起点候选”。在 `writeSlug === null && !hitl.pending`（覆盖空白首屏及首问断网未建 `drt_*`）时，输入栏旁 `DefaultsButton` 对已设 3 轴或异常配置显性可见，点开原生 `DefaultsModal` 修正；一旦 HITL1 问卡挂起隐藏了 `InputBar`，右栏 `InheritedBaselineCard`（2A）接管基线展示、坏配置告警与 `DefaultsModal` 入口。
- **协议锁定后（Post-Commit：`S2` 之后，一旦 `writeSlug !== null` 且离开 `intake/hitl1`）**：本场契约已写死进 `drt_<slug>/protocol.json`、`question.md §研究方法` 与 `topics.md`。此时：
  1. `DefaultsButton` 返回 `null` 彻底隐身（杜绝“改了管这次还是下次”）；
  2. 用户在本场对话中发话或点图谱节点「针对此路追问/纠偏」，100% 属于**本场 Steer（修订 `plan.md` / `§Decisions`）**；
  3. 用户切进左栏「方法与档案 › 开题默认」改设置，100% 只影响**下一场新开题**，Host `defaults/index.ts` 已停止对本会话重注工作区动态默认，绝不反向漂移进正在跑或暂停待续的旧场。

---

## 3. 三维正交状态模型（取代旧版一维假设）

过去原型之所以总在边缘场景漏风，是因为只用了一维字段（例如 `blank === true` 或 `focusPhase === 'running'`）推导界面。任何时刻驾驶舱的真实呈现，必须由以下 **三个正交维度** 交叉决定：

1. **研究阶段（Run Lifecycle Stage）**：
   - `S0` 空白首屏（尚未发出有效问题，`blank === true`）
   - `S1` 立项未锁（已发首问，`intake` / HITL1 2A 三问 / HITL1 2B 计划确认，`protocol.json` 未锁定）
   - `S2` 协议已锁推进中（组队 / 侦察 `leads.md` / 挖掘 `evidence/*.md` / 综合 `findings.md` + `final.md` / 审查 `review.md`）
   - `S3` 交付审阅（HITL2：`final.md` + `final/readable.md` 待拍板）
   - `S4` 已交付（`present` 见证 `final/vN.md` + `final/readable-vN.md`，左栏入「研究报告」）
   - `S5` 同 bundle 重开（`reopenedAt != null` 或 `rerunPending`，回归左栏「进行中 · 重跑中」）
   - `S6` 归档或停放（`archive/` / `_abandoned/` 或会话已归档）
2. **执行器活性（Executor Liveness）**：
   - `L1` 在线推进（主会话 `running === true` 或 `activeMembers.length > 0`）
   - `L2` 等人拍板（HITL Pending，含 timed 超时落定 `"pending":true` 仍可随时补答唤醒）
   - `L3` 已暂停 / 停靠待续（`running === false` 且 `activeMembers === 0` 且未交付：用户点 Stop、Agent 半途停嘴、或重开历史未完结会话）
   - `L4` 异常停机 / 熔断（上游 `MALFORMED_RESPONSE`/`CONTENT_REFUSED`、`TOOL_FAILURE_CIRCUIT_OPEN` 8 连败熔断、`turn/end: interrupted` 或 30min `dangling`）
   - `L5` 无会话孤儿态（`Orphan On-Disk`：盘上有未完结 `drt_*`，但原会话丢失、被归档或跨机打开）
3. **数据健康度（Artifact & Config Health）**：
   - `H1` 正常可读
   - `H2` Agent 自动自愈中（推进期 Critic `FAIL` ≤ 3 轮静默返工；`post-execute` 当步修补工件格式）
   - `H3` 损坏 / 冲突 / 缺失需人工介入（`research-defaults.json` 坏/未知键、方法库多默认冲突、`protocol`/`readiness`/`claims` `invalid`/`conflict`、终稿 `final/vN.md` 盘上 `missing`、Critic > 3 轮超界升级 HITL2）

---

## 4. 源码深挖核出的 8 处状态/数据/容错与方法缺口（M6–M13）

在两对象 IA、DSH 三栏协同与异常显性化（M1–M5）基础上，顺着真实状态、断续链路与 10–30 条方法规模核查 `packages/deep-research-pack/`，确立 **8 项同轮闭合的底层与方法契约（M6–M13）**：

| 编号 | 所在模块与源码证据 | 真实运行中的故障表现 | 根治修法 |
|---|---|---|---|
| **M6 · 快照隔离与开题断流窗口** | [defaults/index.ts](../../../../packages/deep-research-pack/src/defaults/index.ts)（L81–94）、[StartCard.tsx](../../../../packages/deep-research-pack/src/client/start-and-chrome/StartCard.tsx)（L318）、[DefaultsButton.tsx](../../../../packages/deep-research-pack/src/client/defaults/DefaultsButton.tsx) | ① 首问发出后 `blank` 立刻翻 `false`；若首回合因断网/Stop/Key 错中断而未建出 `drt_*`（右栏未展开），仅靠 `blank === true` 的胶囊会让坏默认告警消失。② `defaults/index.ts` 每回合按 `cwd` 动态读盘注入 `research:defaults`：运行中修改「开题默认」会在下一回合（尤其 0.6 压缩后）串扰在跑旧场！ | ① 客户端 `DefaultsButton` 改按 `writeSlug === null && !hitl.pending` 显性（`hitl.pending` 期间交由右栏 2A 承接）；协议锁定后（`S2–S6`）返回 `null`。② `defaults/index.ts` 读取当前会话 `researchRun` 投影：一旦已绑定 `writeSlug` 且离开 `idle/intake/hitl1`，**停止向该会话注入工作区 `research:defaults`**，物理守住快照隔离 |
| **M7 · 2B 计划卡状态误判 + 30s 扫描盲窗** | [hitl-fold.ts](../../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts)（L174–223）、[research-projection.ts](../../../../packages/deep-research-pack/src/lib/events/research-projection.ts)（L88–98）、[ResearchStatusTab.tsx](../../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx)（L175–179、L402–415）、[useStatusFeed.ts](../../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts)（L394–396） | ① `research-brief` 在 HITL1 2B 写入 `question.md` + `protocol.json` 后发计划确认卡（选项 `按计划开跑/修订计划/放弃`）。但 `askKindOf` 与 `hitlKindFromArgs` 只认 `id === 'research_type'` 或 `研究类型` 为 `hitl1`，导致 2B 计划卡被误判成 `unknown` / `other`！由于此时 `question.md` 已在盘，`deriveAnchors` 把 2B 判成「中途确认（第 3 锚）」，`focusPhase` 掉进 `hitl_other`，`ProtocolCard` 被降到底下且 `hitlPending=false`！② `useStatusFeed` 的 bundle 扫描 `useEffect` 只依赖 `activeTrust`；写 `run.md` 触发首扫时 `protocol.json` 还没写出来，2B 问卡弹出时右栏最多要干等 `REFRESH_MS = 30_000`（30 秒）才能看见立项蓝图 | ① 为 2B 计划确认卡约定结构化 `id: "hitl1_plan"`，并在 `hitl-fold.ts` 与 `research-projection.ts` 同步把 `id === 'hitl1_plan'` 与 `/按计划开跑\|修订计划\|run as planned\|revise plan/i` 归入 `'hitl1'`。② `useStatusFeed.ts` 在 `hitl.pending` 翻转或观察到当前绑定 bundle 控制文件（`protocol.json`/`question.md`/`topics.md`/`plan.md`/`review.md`/`readiness.json`/`final*`）的写 `tool/result` 完成时立即防抖触发一次补扫 |
| **M8 · 2B 视角展示缺数据源** | [content/templates/run/protocol.json](../../../../packages/deep-research-pack/content/templates/run/protocol.json)、[protocol-fold.ts](../../../../packages/deep-research-pack/src/lib/run/protocol-fold.ts)、[evidence-matrix.ts](../../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts) | V7 提出在 2B `ProtocolCard` 表层展示本次采用的「分析视角（可悬停/展开口径）」，但当前 `protocol.json` schema 与 `ProtocolContract` 根本不含 `lenses` 字段；视角实际住在 `topics.md`（`lenses: [...]`）与 `question.md`（`- 本次视角:`） | 新增纯折算 `resolveRunLenses(evidenceMatrix, questionText)`：优先取 `topics.md` 去重 `lenses`，缺席回退 `question.md` `- 本次视角:`，`topicsState === 'unreadable'` 时显性标读取异常可重试（零 Schema 破坏） |
| **M9 · 停机与熔断后的“假绿灯”** | [ResearchStatusTab.tsx](../../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx)（L209、L323–328）、[useStatusFeed.ts](../../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts)（L117–118）、[health.ts](../../../../packages/deep-research-pack/src/lib/run/health.ts)（L100–147）、[guards/index.ts](../../../../packages/deep-research-pack/src/guards/index.ts)（L288–297） | ① `activityRunning` 只判断 `focusPhase === 'running' && !streamFailure.dead && stalledBanner === null`，**未检查 `useSessionStatus` 里主会话的真实运行布尔 `sessionRunning`**！一旦点 Stop（`turn/end: interrupted`）、Agent 半途停嘴或重开未完结会话，右栏仍亮脉冲点与「后台深度查证，无需守候」长达 30 分钟。② 连续 8 次工具失败触发 `TOOL_FAILURE_CIRCUIT_OPEN` 后，Lead 发说明并正常 `turn/end`，`health.ts` L128 会把 `lastTurnError` 擦成 `null`——而熔断恰恰卡在那里等人类发消息触发 `agent/pre-step` `failureStreak.reset` 才能解锁！ | ① `ResearchStatusTab` 从 `useStatusFeed` 消费主会话实时状态，`activityRunning` 硬绑定 `focusPhase === 'running' && (sessionRunning === true \|\| activeMembers.length > 0) && !streamFailure.dead && stalledBanner === null && error === null && !unbound`。② 主会话与队员均静止时立即显示 **「已暂停 / 待续接」** 或 **「工具熔断 / 异常停靠」** 卡，`health.ts` 保留 `TOOL_FAILURE_CIRCUIT_OPEN` / `PRESENT_PREREQ_UNMET` 阻塞记忆，并提供一键预填「继续推进 →」（发送即顺带复位连败熔断） |
| **M10 · 跨会话孤儿半截 bundle 死胡同** | [RunsView.tsx](../../../../packages/deep-research-pack/src/client/research-hub/RunsView.tsx)（L167–253）、[binding-trust.ts](../../../../packages/deep-research-pack/src/lib/run/binding-trust.ts)（L32–40） | ① 重启/换机/会话丢失后，半截 `drt_<slug>/` 不在左栏，只在 `RunsView` 里标成 `orphan`（无 `ownedSessionId`、无 `finalPath`），卡片底部只剩「复制路径」按钮，用户找不到一键续跑入口。② 用户新开会话发「继续 `drt_<slug>`」时，Lead 先只读 `run.md/question.md`（`boundBy === 'read'`）；若 Lead 发出“恢复范围确认”问卡，`binding-trust.ts` L37 `if (hitl.pending) return suppressed` 会把恢复问卡误当新开题预检直接屏蔽右栏！ | ① `RunsView` 对 `orphan` 且未完结的档案（`in_progress` / `reviewed_*` / 未 present）主按钮改为 **`在新会话中续跑 →`**（切/建同工作区空白 Lead 会话并 `inputActions` 预填标准恢复指令，不自动发送）。② `binding-trust.ts` 仅在 `kickoffSeen === true`（HITL1 / `research-brief`）时才抑制挂起期的 `read` 绑定，让续跑会话的恢复确认与 HITL2 保持 `bound(read)` 可信 |
| **M11 · 控制工件写坏的当步自愈盲区** | [guards/policy.ts](../../../../packages/deep-research-pack/src/guards/policy.ts)（L611–711） | `inspectWrittenArtifact` 已对 `evidence/*.md`、`leads.md`、`findings.md`、`review/claims.json`、`final/brief*.json` 做写后 `additionalContexts` 即时修法，但唯独漏了 `protocol.json` 与 `review/readiness.json` | 在 `inspectWrittenArtifact` 复用同源 `decodeProtocol` 与 `parseReadinessDeclaration`，Model 写坏 `protocol.json` 或 `readiness.json` 的当步立即收到精准字段修正提示 |
| **M12 · 人犯错后的本场 Steer 与下场默认分离闭环** | [DefaultsPanel.tsx](../../../../packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx)、[ResearchGraphTab](../../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx)、[rerun-triage](../../../../packages/deep-research-pack/presets/lead/skills/rerun-triage/SKILL.md) | 历史版本把“改下场默认”按钮放进运行态，导致用户以为点了就能改正在跑的这一场，真正管本场的“对话 Steer / 图谱追问 / 交付后分诊”反而语义模糊 | 通过协议提交边界彻底分工：① 协议未锁前默认走 `DefaultsModal` 调下次起点；② 协议锁定后一切中途补约束、纠偏方向统一走底部纯净 `InputBar` 与图谱节点预填「针对此路追问/纠偏」；③ 交付后不满、误删终稿或误归档走 `rerun-triage`、`FinalAvailabilityStore` 降级与已归档抽屉恢复 |
| **M13 · 统一方法 Meta Format、Top-3 召回与按钮解耦** | [library-fold.ts](../../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts)、[research-defaults.ts](../../../../packages/deep-research-pack/src/lib/workspace/research-defaults.ts)（L398–408 `defaultsButtonState`）、[config-tables.ts](../../../../packages/deep-research-pack/src/lib/shared/config-tables.ts)、[method-library-tool.ts](../../../../packages/deep-research-pack/src/method-library-tool.ts)、[DefaultsPanel.tsx](../../../../packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx)、[method-interview SKILL.md](../../../../packages/deep-research-pack/presets/method-editor/skills/method-interview/SKILL.md) | 内置 5 条有判型规则，工作区 `method-library.md` 只有四字段执行体 + 死板全局 `〔默认偏好〕`，长到 10–30 条后既无法按题动态选 Top-3，全量塞入又撑爆上下文；`DefaultsPanel` 第一行「方法」被迫只读造成割裂，`defaultsButtonState` 会因健康 `〔默认偏好〕` 返回 `kind: 'method'` 点亮胶囊 | ① 统一 6 字段：`library-fold.ts` 劈分为 `LibraryEntry.meta (summary/whenToUse)` + `LibraryEntry.sections (4 字段)`（保持 `protocol.json` 与 `library_fields_sha256` 零破坏、兼容老 4 字段条目；双路径写库、`method-draft.ts`、方法库 UI 与 `method-interview`/`method-from-run` SKILL 同步生成 6 字段）；② 立项注入 Tier 1 轻索引，HITL1 Q1 按题召回 Top-3 + 底部自由补充（`〔默认偏好〕` 降为 `同题默认偏好` 加权），选中后再读 Tier 2 执行体；③ 移除 `DefaultsPanel`/`DefaultsModal` 只读方法行，并让 `defaultsButtonState` 退役 `kind: 'method'`（仍保留库读错/多默认冲突进入 `kind: 'invalid'` 告警） |

---

## 5. 三大类逆境的端到端容错与恢复走查表

### A. 断断续续被打断（8 个真实场景）

| # | 打断场景 | 底层数据与状态机事实 | 用户界面如何诚实反应与无损恢复 |
|---|---|---|---|
| **A1** | 发出首问后未建 `drt_*` 即断网 / 点 Stop / Key 错 | `blank === false`、`researchRun.slug === null`、`turn/end: error/interrupted` | 不属于已锁协议；工作区默认仍完整可查；底部提示保留草稿重发或修正默认后重提 |
| **A2** | HITL1（2A/2B）挂起超过 timed 窗口，跨天回来补答 | `hitl-fold` v5 谓词识别 `"pending":true` 仍挂起；`sidebar-partition` 将 `hitl_pending` 置顶左栏「进行中」带琥珀点 | 随时点回该会话，左栏 `QuestionComposer` 仍在可答态（支持 `answer_to_pending_question`），右栏同步就位 |
| **A3** | 2A 提交后 Lead 刚写盘 `protocol.json` 弹出 2B 卡 | M7 修复：`hitl1_plan` 归入 `hitl1` 且写完控制文件立刻触发防抖补扫（不再干等 30s） | 2B `ProtocolCard` 毫秒级直出三句承诺 + 方法 + 视角（M8）+ 并行支线，左卡守 ≤200 字瘦卡 |
| **A4** | 推进期用户主动点 Stop 或合盖休眠导致回合暂停 | `sessionRunning === false`、`turn/end: interrupted` | M9 修复：立即熄灭假绿灯，右栏变为「已暂停 · 盘上已收 N 份证据安全」，一键预填「继续按盘上进度推进 →」 |
| **A5** | 上游流畸形 `MALFORMED_RESPONSE` / `CONTENT_REFUSED` 或 30min 悬空 | `streamFailureOf` / `runHealthOf` 识别 `dangling` 或终局错误 | `StatusRecoveryBanners` 展示冷静双键自救卡（不误报证据丢失）：「重新同步进度」 + 「向主理研究员询问进展 →」预填 |
| **A6** | 长跑触发 0.6 上下文压缩（Compaction）后继续推进 | 7 个 preset/worker 已隔离挂载 `compaction-basic (0.6)`；`research:run-anchor`（`required: true`）保住离散 `slug/phase/hitl/delivered/readiness` | Lead 压缩后不丢当前 `drt_<slug>` 阶段、不重复开题、不泄露工作区后改的新默认（M6 快照隔离） |
| **A7** | 重启 / 换机 / 会话丢失，盘上留下半截 `drt_<slug>/`（孤儿档案） | `RunsView` 判定 `orphan` + `in_progress` / `reviewed_*`；bundle 文件完整在盘 | M10 修复：`研究档案` 卡片主按钮为 **`在新会话中续跑 →`**，切空白会话并预填 `继续研究 <slug>…`，`bindingTrust` 不误屏蔽恢复确认问卡，按 `state-and-recovery.md` 五问从断点接续、不重做已完成节点 |
| **A8** | 交付 `v1` 后再发消息补研究（同 bundle 重开 `v2`） | `research-projection` 识别交付后更晚回合的实质写 → `reopenedAt != null`（记账写不误翻） | 会话自动从左栏「研究报告」移回「进行中 · 重跑中」，未新 `present` 前不以旧 `v1` 充新交付 |

### B. Agent 犯错（6 个真实场景）

| # | Agent 犯错场景 | 底层硬防线与自动/半自动兜底 | 观察面与人工兜底出口 |
|---|---|---|---|
| **B1** | 写坏 `evidence/*.md`、`leads.md`、`findings.md`、`claims.json`、`brief*.json`、或 `protocol.json` / `readiness.json`（M11） | `guards/index.ts` 在 `tools/post-execute` 注入 `additionalContexts` 让模型当步用 `edit` 自修，不篡改审计日志 | 若仍留盘坏件，`readArtifact` 五态 + `collectStatusNotices` 显性告警（绝不假称 0 份或通过），附重试扫描按钮 |
| **B2** | Critic 审查打出 `FAIL`（≤ 3 轮 vs > 3 轮） | `NODES.md` 规定 ≤3 轮静默返工；`>3` 轮触发回边超界停循环，未决清单升级 HITL2 | 推进期 ≤3 轮：`StatusRecoveryBanners` 渲染温和琥珀卡 `Critic 严谨复核自愈中`（不误亮红灯）；超界直入 HITL2 人工终裁 |
| **B3** | 模型陷入工具死循环，连续 8 次工具失败 | `ToolFailureStreakTracker`（第 4 次 warn 日志、第 8 次 `tools.guard` 硬拒绝 `TOOL_FAILURE_CIRCUIT_OPEN`） | M9 修复：`health.ts` 不吞熔断错误，右栏显性标「工具连续失败已熔断，等待你确认后解锁」，预填续接话术发一句即自动清零计数 |
| **B4** | 模型跳过 Critic 或 HITL2 抢调 `present`（或试图直接 present `final.md`） | `validatePresentGuard` 同步单调阻断，逐项列缺口（缺 `vN`/`readable-vN`/Critic `PASS`/`§Decisions` HITL2 行） | 未 `present` 绝不进「研究报告」，只停在「进行中 / 待拍板」并给出 `StatusNotice` |
| **B5** | 模型写完 `final.md` 或读完回执但半途停嘴忘调 `present` | `run.md`/`final.md` 在盘但 `deliverables/presented` 缺席；`sessionRunning === false` | M9 熄灭假绿灯，状态页显性提示“工作稿已落盘但尚未完成确认交付”，可一键预填催办或进入 HITL2 |
| **B6** | 立项预检时误读工作区旧 `drt_*` 或 Critic/Method-Editor 跨权改文件 | `bindingTrust` 抑制立项预检误绑；`isCriticRestrictedTarget` / `isMethodEditorRestrictedTarget` / 禁止裸写 `method-library.md` 与 `research-defaults.json` 硬拦截 | 状态页在预检期如实显示“本场尚未开始，未串用历史报告”；模型被守卫拒绝不会锁死循环（守卫错不计入 8 连败） |

### C. 人犯错与反悔（6 个真实场景）

| # | 人犯错 / 反悔场景 | 底层保护机制 | 一站式纠偏与逃生路径 |
|---|---|---|---|
| **C1** | 发题前才发现选错了工作区，或手改坏了 `research-defaults.json` / 方法库多默认冲突 | `parseDefaults` / `resolveMethodDefaultState` 检测到异常立刻锁定面板写操作、保留坏文件证据并显性报警 | `writeSlug === null && !hitl.pending` 胶囊与 2A 右栏双端 fail-loud 告警（Host `defaults/context.ts` 同步注 1 行诊断），点开原生 `DefaultsModal` 可重试或二次确认清除恢复自动；切工作区同步刷新所有面板作用域 |
| **C2** | 2A 三问点错了选项，Top-3 方法里没自己想要的那条，或不小心折叠/忽略了问答卡 | `QuestionComposer` 仅本地切换草稿，未提交前可翻页重选；timed 超时仍可从悬浮问卡或重新打开回复；底部纯文本栏支持点名任意库条目或补规矩 | 可靠翻页 `1/3 ↔ 2/3 ↔ 3/3` 修改；点名 Top-3 之外的方法（库中有则 Tier 2 按需加载，库中无则按 `method-library-guide.md` 诚实列差异并确认），绝不假装命中 |
| **C3** | 到 2B 计划确认卡才发现方法/深度/范围想大改或不想做了 | `protocol-guide.md` 规定修订走一轮制（写 `§Decisions` 升 `protocol v2` 直接开工），放弃则中止不派团队 | 点「修订计划」填一句话直接修正，或点「放弃」零团队污染退回首屏 |
| **C4** | 研究跑到一半才发现漏给条件，或想纠正某条支线方向（误找默认按钮） | 协议锁定后输入栏零「开题默认」控件，且 Host 冻结动态默认重注（M6），彻底防止本场/下场混淆 | 直接在对话输入栏发话 Steer，或在右栏「推理脉络」点任意节点「针对此路追问 / 纠偏」预填草稿 |
| **C5** | 交付后对报告不满意、或手动误删了盘上 `final/vN.md` | `rerun-triage` 三手段分流（补研究 `vN+1` / 原位改表述 / 另起 bundle）；`FinalAvailabilityStore` 三态探测到 `missing` | 终稿缺失时左栏自动将报告从「研究报告」降级回「其他对话」带警示标且豁免 7 天自动清理，状态页提供「重新检查」 |
| **C6** | 方法库编辑了半截误点切页，或左栏误把未完成会话点了归档 | `ResearchHubPanel` `canLeaveMethods` 离场二次确认；`sidebar-partition` 保留「已归档」抽屉与未归档恢复动作 | 切页前拦截未保存草稿（D4）；误归档可在左栏已归档抽屉一键恢复回队列 |
