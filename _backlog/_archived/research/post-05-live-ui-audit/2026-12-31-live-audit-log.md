---
topic: post-05-live-ui-audit
intent: 记录 0.5.0 后界面调整的端到端实跑逐页巡检：时间线、实机证据、发现候选与证据分级（滚动更新）
---

# 0.5.0 后端到端实跑界面巡检 · 滚动记录

> 上级题名页：[README.md](README.md)

## 1. 本轮巡检的定调（2026-12-31）

- **用真 run，不做纯合成夹具**：起隔离 e2e 实例（`tools/channel/run-e2e.ts`），让 lead 走完
  HITL1 → 执行 → 交付（HITL2 默认停在等人拍板），期间在活界面逐页看。
- **先发现问题，不现场改代码**：本轮只记录与定性，不落修复。最后再想**体系化**的解决方向
  （同一根因归并、护栏/结构在哪），不走「一个 BUG 一条补丁」。
- **三层都看**：界面本身（视觉/文案/布局）→ 状态衔接（空态/在飞/HITL/交付/刷新/恢复/窄屏/双语）→
  底层支持（投影 API、会话日志、文件事实与 UI 是否一致、探针是否假绿）。
- **滚动汇报**：每有确证发现就追加到本文件；候选与确证分开，证据不足的留状态。

### 环境事实（起跑时）

- 时间：2026-12-31 中午（Asia/Shanghai）。HEAD `50f60a2d`。
- 触发这轮巡检的近期界面调整（`git log`，从近到远）：
  - `50f60a2d` fix(pack,checks,mcp): converge quick policy and harden effect-wrap gate（12:42）
  - `6224d202` release: 0.5.0（10:09）
  - `3bd72a8b` feat(cockpit): retire blank-screen inbox/recent runs and add collapsed-sidebar HITL indicator (plan 3A)（09:54）
  - `e6701f81` feat(cockpit): non-DSH UX polish Wave 1 (surface prune, hub header fix, context-aware guide)（08:57）
  - `494198de` feat(cockpit): rebrand to Sousa and reorganize sidebar/hub navigation（02:17）
- 已有 dev 通道：`:3083`（starts 2026-12-31T00:55Z，早于后面 4 个提交 → 期待漂移自愈）；开发 GUI `:3080`。
- e2e 隔离实例：待起（`runtime/instances/<instance>/`）。

## 2. 巡检记录（按时间追加）

### 12:57 立题

- 新建本题名页与滚动记录；巡检从真实 e2e 启动开始。
- 前情（已归档研究，不重复其已修项）：`cockpit-ui-ux-full-audit`（53 项，Wave 1–4 已落地）、
  `non-dsh-ux-polish`（12 项收敛 Wave 1 已落地）、`sidebar-hub-navigation-reorg`（已落地）。
  本轮关注的是这些改动之后**新暴露**的、以及实机 run 才能看见的衔接/底层。

### 13:05 · 起跑前置就撞上的底层支持问题（F01，待定性）

- 现场：dev 通道 `:3083` 在这次界面改动（09:54 之后的提交）之前就起了，按合同应先 `run-driver probe` 发现
  host 侧漂移，再 `run-driver up` 自愈；`probe` 正确报 `NOT-RUN`（漂移 8 个 host 侧 lib 文件）。
- 但 `run-driver up` 的自愈重建**中止**：
  `run-driver: 自愈重建中止：端口 3083 的监听者 44504 不属于本通道 owner（run-driver.pid=11770）——拒绝向无关 PID 发信号`。
- 三路核实 44504 确实是本通道的子孙：`pgrep -P 11770 → 11822 → 44419 → 44504/44507`；
  `lsof -p 44504` 的 cwd = `research-workspace`；owner 文件写 11770，吻合。
- 根因方向：`tools/channel/run-driver.ts:159 parentPidOf()` 用 `spawnSync('ps', …)` 读 ppid；
  在 DSH 代理的 `workspace-write` 沙箱里 `spawnSync('ps')` 返回 `EPERM`（实测 `error: spawnSync ps EPERM`），
  于是 `pidDescendsFrom` 恒 false → 把自家 listener 当 foreign 拒绝 → **文档承诺的代理自愈路径在标准沙箱下失效**。
- 对照：`checks/lib/harness/port-reclaim.ts` 早在 2026-12-05 就为 `ps` EPERM 做了 `lsof` 强锚点回退
  （`notes/archived/process/2026-12-05-dev-tab-blackbox-and-lock-diagnostics.md`），
  BUG-871 新增的 owner 归属判断没有复用该回退 → 同类「沙箱下看不全进程」问题第二次出现。
- 影响：代理按 run-ops §0 标准动作 `run-driver up` 无法自愈（只能人工停机/离线重建）；
  且错误信息把「ps 读不到」说成「不属于本通道 owner」，会误导人向无关 PID 的风险方向想。
- 当前处置（仅恢复巡检环境，不是修复）：**暂不手工杀通道**；巡检先走 `run-e2e` 起的新隔离实例
  （全新 home/state、当前代码，无漂移）。dev 通道的丰富旧 bundle 随后再决定是否离线重建后再看。

### 13:06 · 真 run 的 HITL1 代答把 e2e 驱动误红（F02，已实测复现）

- e2e 首轮走到 `HITL-PENDING`（三问卡）→ `hitl-answer` 第一次 exit 3：
  `目标会话行点击失败（TimeoutError: locator.click: Timeout 10000ms exceeded...）`，
  随后诊断打印「侧栏零可见行」（其实行在，只是诊断取样用的是旧 `span[class*="_root_"]` 形状——见 F03）。
- 重跑 `hitl-answer` 即成功答完 3 题（盘侧复核 3/3、answer 落地），但 **exit 1**：
  `⚠ 意图未达成——Q「research_type」pick=recommended 目标「对比评估 (Recommended)」，实际落地「对比评估」`
  （depth_output、scope_language 同样；随后计划确认卡 `hitl1_plan` 同样）。
- 根因已对源码：vendor `ui-user-questions/src/client/QuestionComposer.tsx::submittedLabel` 自 2026-11-17
  （vendor commit e729f269dc “drop recommendation suffix from submitted answers”）**有意**把
  `(Recommended)`/`（推荐）` 后缀从提交的 answer value 去掉；转录里的 `ask_user_question` 参数
  仍带后缀（实读本轮 session log 的 tool/call arguments 确认）。
  而 `checks/lib/channel/ask-drive.ts::intentReconcile` 用原 label 当 expected → 必然 mismatch。
  单测里手工把 `定稿（Recommended）` 写进 batch，绕开了真 UI 的这条语义 → 绿是假绿。
- 后果：**答案已落地**，但 `hitl-answer` exit 1 → `run-e2e` 把这一轮当"代答未落地"结束：
  `[run-e2e] HITL 代答 → exit 1` 后收尾 exit 1（settled=false）。无人值守的端到端链在 HITL1
  第一张卡就被自己的对账判据卡死；人工重试不能解决（每次都 exit 1）。
- 本轮处置（仅续跑巡检）：手工重跑 `hitl-answer` 两次把三问卡、计划确认卡答完（答案确实落地，
  盘侧复核通过）；后继 `run-e2e --attach` 继续盯场到下一张卡。**不修**（本轮只记录）。
- 值得对照：HITL1 现场（真 run）看到的首个「三问卡」与「计划确认卡」界面本身无渲染缺口；
  问题是**验证工具的真 UI 语义与单测 fixture 脱节**（"工具自证"不是真语义）。

### 13:02–13:08 · HITL1 两张卡实机界面观察（未发现新 UI 缺陷）

- 三问卡：题干 + 3 个 radio 选项 + 「推荐」徽标 + 说明，`1/3` 页码、跳过/下一题。文案可读。
- 计划确认卡：一行摘要被折叠为一行并带展开箭头；选项 1「按计划开跑」带推荐徽标；`1/1`、跳过/提交；
  头部有「564 秒后继续工作」倒计时和「慢慢回答」。
- 已答后会话 transcript 把选择题答录为折叠块（「已调用工具并向用户提出了问题」），
  显示 3 题的问题与已选项。

### 13:10–13:15 · run-e2e 把「正常在跑」误判成 TIMEOUT，往在飞 run 里塞「继续」（F04）

- 续跑用 `run-e2e --attach <session> --max-minutes 55`；它每轮给 `watch-run --timeout-min 5`。
  `watch-run` 只在 `HITL-PENDING`/`RUN-SETTLED` 时退出，**没有 RUNNING 状态行**；5 分钟到了就打印
  `STATE: TIMEOUT`。`planAfterWatch({state:'TIMEOUT'})` 不看会话其实仍在 `turnOpen=true`，
  直接判 `wake` →
  `[run-e2e] 第 1 轮 → TIMEOUT · wake（本轮无状态变化，发一次「继续」唤醒）`。
- 实测该「继续」被 `run-kickoff` 送进活会话：session log seq 220 `agent/inbox/spliced`
  `target=next-turn`，内容 `继续`，时间 13:10:52——**恰在 lead 正常等待 scout 时**（scout 在跑、
  turnOpen=true、无 stalled）。随后 wake 预算 2→1。
- 后果链：任何超过 5 分钟的正常研究 → 每 5 分钟一次「继续」污染；两轮预算耗尽 → 判 `stop-timeout`，
  在 run 还活着时就退出（`settled=false`）。`--max-minutes 40` 的文档剧本对「正常长 run」不成立。
- 本轮处置：手动 `job_kill` 拦下 attach 循环（不再继续喂「继续」），改用一条
  `watch-run --timeout-min 45 --interval 30` 等 HITL2。**不修**。
- 关联：这跟 F02 一样是「e2e 工具链自身判据不可信」——不是界面问题，但会让「按文档跑一次端到端」
  一直红（先 HITL1 意图对账误红，再在长 run 的 TIMEOUT 假唤醒后耗尽预算）。

### 13:30–14:57 · 状态页加载态、未绑定态文案、搜索重复行（F05–F08，均为轻量候选）

- **F05 · 状态页加载态被标成「未开始」**：点「查看当前研究进度」后会先出现
  `未开始 | 正在读取研究状态… | 正在扫描 run 文件…`（截 `090-status-top.png` / `100-…-status.png`）。
  同一页的头部却是「调研中」。`focusPhase` 在 `face === null` 时直接落 `idle`；
  `deriveBusinessBrief` 已经按 BUG-728 的纪律区分 `loading`（并写「首帧尚未落定…」），
  **但 phase 徽标这一路没跟**。用大 bundle 时 1–2 秒都能看见，慢盘会更久。
- **F06 · 未绑定空白态的「研究活动流」仍写「研究中」**：从「开始」引导页点进研究状态（本会话尚无
  run），得到「未开始 / 尚未确认 / 本会话尚未绑定研究 run」是对的；但底部空态仍写
  `（研究中，暂无可见动作）`（`071-guide-idle-status-click.png`）。
  `StatusActivitySection` 已有 `idle` prop 与 `statusNoActivityIdle:（尚未开始研究活动）`（注释写明 BUG-751），
  **全仓 grep 没有任何调用方传 `idle`** → 这个修复是死路径，文案仍说“研究中”。
- **F07 · 侧栏搜索把已在「进行中」的 run 再复制一行到「研究档案 1」**：搜 `央行` 后，
  上方「进行中 1」的 session 行还在，下方又出现「研究档案 1」，行文取的是 research question（不是 session 标题）
  并带「进行」chip；搜索前它是「研究档案 0」。计数/分区把已被 covered 的 run 也算进档案；
  `partitionSidebarArchives` 的 `all` 本来就含 covered 项，搜索时又强制展开 `archiveExpanded = all.length > 0`。
  （`082-sidebar-search-query.png`）— 建议定性：搜索态应有独立「搜索结果」分区，或至少不在「档案」下复读。
- **F08 · run 的「已编辑 7 个文件」把宿主仓的 `_backlog` 改动算进本 run**：13:36 的 transcript
  `已编辑 7 个文件 +352 -0` 里第一条是 `../../../../_backlog/research/post-05-live-ui-audit/2026-12-31-live-audit-log.md +66`
  （这是巡检代理写的记录，不是 lead 写的；`git status` 只有我们改的两个 backlog 路径）。
  其余 4 条是 drt_bundle 的 final/journal/plan。原因方向：e2e 实例 workspace 嵌在宿主仓
  `runtime/instances/…`（.gitignore 忽略 runtime，但 git 层仍把仓里未忽略的改动算进来），
  `workspace/changes` 是全仓视角而非 `dsh workspace` 视角 → 测试实例的“隔离 workspace” 对 git 型功能不是真隔离；
  同时 "已编辑" 把外部人的改动写成 lead 的改动。**这是 host repo 与测试实例的边界**，生产场景只有
  用户工作区就是 git 仓时才成立（那也会看到整个仓的改动，语义可辩）。
- **F09 · 「统一方法索引…已按本题在左卡推荐前 3 项」中的「左卡」**（zh-v55.ts:74）——现在协议卡在
  上方（未在左），这是旧布局遗留措辞；同一屏还有 `已定稿 v2`（protocol version）与推理脉络
  `当前 plan v1` 两个不同版本号相邻，用户可能误以为矛盾。均属轻量文案面。
- **环境注记（非产品缺陷）**：13:36–14:55 期间 LLM transport 失败（`DeepSeek Messages transport failed`）：
  transcript 出现「本轮运行失败」+ 5/5 重试耗尽 + 三个 claim 复核子智能体 `TRANSPORT` 失败，
  之后 lead 重派了 critic-claims-1b 并进入 turn 3；UI 对失败/重试的呈现正常（有「子智能体执行失败」）。
  这打断了 13:40–14:55 的盯场（watch-run 45 分钟超时），不是界面缺陷。

### 15:09–15:12 · HITL2 到达、操作侧门禁与折叠态 HITL 点

- **HITL2 界面**：页签变「状态 · 待拍板」；顶部 `未交付 · HITL2 待审`、`分屏审阅终稿`、
  `交付审阅——报告已成稿，等你拍板`；`回边与改稿说明` 折叠；侧栏行变「终稿待审阅 · 点此查看」；
  顶栏胶囊「等你确认」。卡片 3 选项（定稿/补研究/改说法）+ 推荐徽标。`110-hitl2-chat.png` /
  `110-hitl2-status.png`。**未见排版/遮挡问题。**
- **折叠态 HITL 点实测通过**（前一份 Note 自己标了「未在 Chromium 真浏览器断言」）：
  1440 手动收起 & 900 自动收起两种形态下 `research-sidebar-hitl-dot` 都在，
  7×7、落 36×36 按钮右下角（x36,y44）；aria-label =「展开侧栏 · 1 场研究等你拍板：<标题>」。
  `120-hitl2-collapsed-1440.png` / `121-hitl2-900-autocollapsed.png`。**这是一个正面证据**。
- **F10 · 按文件里的 HITL2 门禁流程，这一场会被卡死**：跑 `evidence-audit --write` 得
  `CRITICAL 5 · MAJOR 22 · INFO 77`；5 个 CRITICAL **全部**是 gap 缺口卡。
  gap 卡是 `evidence_write_card kind: 'gap'` 的合法形态（`evidence-tool.ts` 明文 “gap 显式缺口卡，
  免引文与免抓取 URL”，生成 `source_url: none` / `publisher: none`）；但 `evidence-audit-core.ts`
  里**没有任何 gap 卡识别**（`isGapCardText` 没被它使用），把 `none` 当 URL 去溯源 →
  `伪造链接/未溯源` CRITICAL + `publisher=none 非注册域` MAJOR + `source_url 未抓取` MAJOR。
  同时 `review.md readiness: PASS`（critic 认可 gap 卡是“显式缺口记录”）。
  → run-ops 的「CRITICAL=0 才带审阅建议进 HITL2」对**遵守契约写 gap 卡的任何 run** 都不可满足；
  操作者若照章办事，会在合法 gap 上无限打回。我们将其判为**假阳性**后继续了 HITL2（仅为巡检续跑；
  该 run 的 audit.md 里 CRITICAL 不是伪造证据）。
- **F11 · node-gate 拍板前的「预期红」把两类问题混在一起**：`node-gate` 在 HITL2 前 exit 1；
  除了正常的 present/版本记账缺席之外，门A 还列出大量实质问题
  （`T1/official 的格既无 N 卡计数也无 evidence 引用（无法核）`、`T… 的 lens 格为空/— 但没有 gap/n-a 解释` …）。
  run-ops 说「门②/④/A/C 拍板前红是预期态」，人很容易把**红里夹着的实质项**也当预期跳过。
  需区分「尚未到交付段（预期 N/A）」与「已可检出的坏项」两种红，别共用同一出口。
- 继论：`hitl-answer` 在 HITL2 再次 exit 1（`hitl2_delivery` 同样被 Recommended 后缀对账误红），
  answer 已落地、provenance 已写。

### 15:12–15:13 · 交付落地、交付后界面与 F12

- HITL2 选「定稿」→ lead 写 `final/v1.md` + `final/readable-v1.md` 并 present（`presentCalls=1`）→
  15:13 `STATE: RUN-SETTLED`（turnOpen=false，finalWritten=true）。侧栏变成「研究报告 1」（进行中消失）；
  顶栏胶囊变「报告已就绪」；右边是「终稿」页（读者版 = 默认，四种视图）；状态页显示
  「已交付 · v1 已交付 · 当前工作稿」+「读终稿 →」。`131`–`135`、`140`–`142`。
- 交付后 `node-gate` **仍 exit 1**（门A 的矩阵项 + audit.md CRITICAL 5）；`evidence-audit` 同样。
  → 「全绿交付」这次从未出现；未跑 `run-accept`。
- **F12**：`sha256(final.md) == sha256(final/v1.md)`（`c53f4f…0316`），
  `readable.md` 与 `readable-v1.md` 也只差 canonical 指向那一行（正文一致），但状态页仍写
  「v1 已交付 · 当前工作稿」→ 「工作稿」暗示还有未交付改动，实际没有。
  `run-version.ts:259` 只看 `hasFinal`，没有比较内容/同版。上一轮「final.md ≠ final/v1.md 防撒谎」的
  前提在本场真实交付后不成立，值得重新看。
- 顺带注意到：`final/v1.md` 的「执行说明」写着「脚本层 sandbox-unavailable，全部经对话层 subagent 与
  Team 任务板完成」。这不是界面故障，但说明本轮 e2e 的「沙箱」并没有提供脚本层能力（未测边界）。
