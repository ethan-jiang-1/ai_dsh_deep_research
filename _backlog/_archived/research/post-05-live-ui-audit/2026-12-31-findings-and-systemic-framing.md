---
topic: post-05-live-ui-audit-findings
intent: 收拢 0.5.0 后一次真实端到端实跑逐页巡检的全部发现，并把它们归到少数可体系化处理的结构性根因（尚未落修复）
---

# 发现与体系化归因（2026-12-31）

> 上级题名页：[README.md](README.md) · 滚动事实记录：[2026-12-31-live-audit-log.md](2026-12-31-live-audit-log.md)
> 后续：E1–E5 实验与修复落地见 [2026-12-31-experiments-and-fixes.md](2026-12-31-experiments-and-fixes.md)（F02/F04/F10/F01 根因/F05/F06 已修并验证；F03 未复现）。下表是**初版发现快照**，判定以那个文件为准。
> 实跑原始证据（gitignored）：`runtime/post05-ui-audit/`（85 张截图/快照、遥测、脚本）；bundle：`runtime/instances/post05-ui/workspace/drt_cb-policy-2025/`。

## 0. 一句话

这一轮**真的把完整 e2e 跑完了**（HITL1 三问 → 计划确认 → 约两小时的团队执行 → HITL2 → present →
`RUN-SETTLED`）。界面主干没有难看的大破版，**真正响的是验证链**：按文档操作，这一场在 HITL1
第一次代答就被 `hitl-answer` 自己判红；续跑中又被 `run-e2e` 的 TIMEOUT 假唤醒塞进「继续」；
到 HITL2 又被 `evidence-audit` 把合法 gap 卡判 5 个 CRITICAL。**三个独立门都假红** → 本轮认为
「先别再补一个个 UI bug，先把判据/验证链与真实语义对齐」是更稳的下一步。

## 1. 实跑事实（先确认跑到了哪）

| 项 | 值 |
|---|---|
| 实例 | `post05-ui`（`runtime/instances/post05-ui/{home,state,workspace,runs}`，端口 3752） |
| 题面 | 2025 年全球主要央行（美联储、欧洲央行、日本央行、中国人民银行）政策利率变化及原因对比 |
| 会话 | `session-000a1a83-0ee0-47c1-b425-62ddc31f5b95` |
| bundle | `drt_cb-policy-2025` → 根 |
| HITL | HITL1 三问 3 题 → 计划确认 1 题 →（执行）→ HITL2 交付审阅 1 题（`timeout:-1` 活等待）→ 定稿 |
| 交付 | `final/v1.md` + `final/readable-v1.md` 同版；`deliverables/presented` 1 次；`RUN-SETTLED` |
| 结果 | 证据 119 份（113 条 + 6 条 gap 记录）、12 个独立域名、final 链 114/114；Critic R2 PASS |
| 用时 | 13:00 起 → 15:13 settled（含 13:40–14:55 的停顿与 14:36/14:55 的 transport 故障/重试） |

**没跑的边界**：只跑了这一场、一个题面；没有重跑（rerun）或归档后回看；没有在 0.5.0 后重验英文 / print /
390px / 深色全矩阵（上一轮已做过）；没有跑 `run-accept`（post-delivery node-gate 已红，见 F10/F11）；
HITL 的代答是「代理模拟」（`hitl-answer`），不是真人。

## 2. 发现总表（12 项）

层 = 界面 / 衔接 / 底层；影响是本轮实跑看到的后果（不是已裁定卡级）。

| ID | 层 | 影响 | 一句话 | 状态 |
|---|---|---|---|---|
| F01 | 底层·启动 | 高 | 代理沙箱里 `ps` EPERM → `run-driver up` 自愈把自家 listener 判成 foreign，拒绝重建 | 已实证根因 |
| F02 | 底层·验证 | **高（阻断）** | `hitl-answer` 的 Recommended 后缀对账必红：答案落地仍 exit 1，`run-e2e` 当场停 | 已实证（连中 4 次） |
| F03 | 底层·验证 | 中 | `hitl-answer` 首次点会话行 10s timeout；诊断还错报「侧栏零可见行」 | 1 次，重试即过 |
| F04 | 底层·e2e | 高 | 正常 RUNNING >5min 被 watch-run 报 TIMEOUT → `run-e2e` 发「继续」塞进 next-turn inbox → 耗尽 wake 预算 | 已实证，见 2 条排队「继续」 |
| F05 | 界面·状态 | 中 | 状态页加载中 chip 写「未开始」（同时写「正在读取研究状态…」） | 截图 |
| F06 | 界面·状态 | 中 | 未绑定空白会话活动流空态仍写「研究中」（`idle` prop 从没被传） | 截图 + grep |
| F07 | 界面·搜索 | 低 | 搜到已在「进行中」的 run 会在「研究档案 1」再复制一行（取 question 不是标题） | 截图 |
| F08 | 底层·隔离 | 中 | 实例 workspace 嵌在宿主仓里 → 「已编辑 6 个文件」把巡检代理的 `_backlog` 改动算成 lead 的 | 截图 + `git status` |
| F09 | 界面·文案 | 低 | 旧布局词「左卡」；相邻的 `已定稿 v2`（protocol）与 `当前 plan v1` 两套版本号容易被读成矛盾 | 截图 |
| F10 | 底层·门禁 | **高（阻断）** | `evidence-audit` 不认 gap 卡：5 个合法 gap 卡被报 CRITICAL/MAJOR →「CRITICAL=0 才进 HITL2」永不可满足 | 已实证；本轮判假阳性后继续 |
| F11 | 底层·门禁 | 中 | node-gate 拍板前「预期红」把「还没到交付段」与「已可检出的实质坏项」混在同一个 exit 1；交付后仍红 | 实跑输出 |
| F12 | 界面·状态 | 低 | 交付后仍出「v1 已交付 · 当前工作稿」，但实测 `final.md` 与 `final/v1.md` 字节完全相同 | sha256 相同 |

### 2.1 值得同时记的正面证据

- HITL1 三问 / 计划确认 / HITL2 / 已交付四个状态的界面、tab 名（`状态 · 待拍板`）、顶栏胶囊、
  侧栏行、状态页阶段轨道、证据/信源矩阵、终稿读者/审计/核查清单/专注阅读：均能渲染，全程无 console
  error，测量样例无横向溢出 / 无不可点元素（`020`, `021`, `110`, `135`, `140`–`142`）。
- **折叠态 HITL 点真的成立**（上一 Note 自己标了“未在真浏览器断言”）：1440 手动收起 & 900 自动收起下
  `research-sidebar-hitl-dot` = 7×7，落 36×36 按钮右下角，aria-label 读「展开侧栏 · 1 场研究等你拍板：<标题>」。
  1440 和 900 两路都量到（`120`, `121`, `hitl-dot` 遥测）。
- `Primary+Shift+S/G/D` 三条快捷键在 Web macOS 实测可用（新的 S/G/D 版本；不是旧 U/G/D）。
- 折叠态 0 个 HITL 时不渲染 dot（未专项截图，但 020 截图的 DOM 无 dot）。
- `研究状态` 的加载 → 载入数据切换、`交付后 研究报告 1` 的侧栏归档，路径与客户承诺一致。

## 3. 逐项证据

### F01 `run-driver up` 自愈被 `ps` EPERM 判成“foreign listener”

- 现状：dev 通道 08:55 起，09:54 之后有 8 个 host 侧 lib 文件漂移 → `run-driver probe` 正确 `NOT-RUN`。
  `run-driver up` 自愈重建中止：「端口 3083 的监听者 44504 不属于本通道 owner（run-driver.pid=11770）」。
- 但 `pgrep -P 11770 → 11822 → 44419 → 44504`，`lsof -p 44504` 的 cwd = research-workspace，**是自家人**。
- 根因：`tools/channel/run-driver.ts:159 parentPidOf()` 用 `spawnSync('ps')` 读 ppid；
  本代理沙箱下 `spawnSync('ps')` 返回 `EPERM`（实测 `error: spawnSync ps EPERM`）→ `pidDescendsFrom` 恒 false →
  `stopChannelForRebuild` 把 owner 子孙当 foreign，**拒绝发信号**。
- 对照：`port-reclaim.ts` 早在 2026-12-05 就为 `ps` EPERM 加了 `lsof` 强锚点回退；BUG-871 新加的归属判断
  没有复用它 → 同一类「沙箱下进程看不全」的第二次。
- 误说话术：「不属于本通道 owner」把「读不到 ppid」说成了确定的「不是」。

### F02 Recommended 后缀对账：**答案落地 ≠ 命令通过**

- `ask_user_question` 的 option label 是 `对比评估 (Recommended)`（本轮 session log 的 tool/call args 实读）。
- vendor `QuestionComposer.tsx::submittedLabel`（vendor commit `e729f269dc`，2026-11-17「drop recommendation suffix
  from submitted answers」）**有意**把后缀剥掉再记 answer：`selected: ['对比评估']`；`（推荐）` 同理。
- 我们的 `checks/lib/channel/ask-drive.ts::intentReconcile` 却拿 `pickTargetLabel` 的原 label（含后缀）
  当 expected → 每道带推荐徽标的题必 mismatch → `hitl-answer` 在「盘侧复核通过」之后 exit 1。
- 实跑连中 4 次：三问卡 3 题（research_type / depth_output / scope_language）、计划确认 `hitl1_plan`、
  HITL2 `hitl2_delivery` 都是同一条。
- 后果：**`run-e2e` 把「答案已落地」当「代答未落地」收尾**；无人值守链在 HITL1 第一张卡直接断。
- 单测之所以绿：它把带后缀的 label 手写进 batch（`tests/run/channel/ask-drive.spec.ts:340-345`），
  与真 UI 语义（vendor 已剥后缀）相反 → fixture 是自证、不是真语义。

### F03 `hitl-answer` 第一次点会话行超时 + 诊断取样还是旧 DOM

- 第一次 `hitl-answer` exit 3：`目标会话行点击失败（TimeoutError: locator.click: Timeout 10000ms exceeded...）`；
  紧接着诊断打印「侧栏零可见行」（实际行在，随后 1 分钟重试就点进去了）。
- 同一份诊断的 sample 仍用 `span[class*="_root_"]` 的行扫描形状（本轮 screenshot 里 row 是
  `div[role=treeitem][data-row-key=...]`、新 CSS module 的 `hitlCard` 类）→「零可见行」这个信号本身不可信。
- 本轮只有一次、未能复现；影响是中等的“第一跳不稳、且失败时会指错方向”。它放大了 F02（两者叠加→卡死）。

### F04 正常在跑被 `run-e2e` 当「无状态变化」→ 发「继续」→ 塞进 inbox

- `watch-run` 只在 `HITL-PENDING`/`RUN-SETTLED` 退出；超时打 `STATE: TIMEOUT`。它**从不输出 RUNNING**。
- `planAfterWatch({state:'TIMEOUT'})` 不看 `turnOpen=true` / `health.stalled=false`，直接 `wake`。
- 实跑：`[run-e2e] 第 1 轮 → TIMEOUT · wake（本轮无状态变化，发一次「继续」唤醒）`；session log 出现
  `agent/inbox/spliced target=next-turn`，内容「继续」（seq 220 @13:10:52、seq 250 @13:16:17），
  当时 scout / analyst 正在跑（`turnOpen=true`、`quietMs` 几秒）。
- 界面上的直接后果：composer 上方「2 条排队消息：继续 / 继续」，直到我们通过 `删除排队消息` 取消。
- 再后果：wake 预算 2→0 → 第三轮判 `stop-timeout`，**run 还活着时 e2e 退出**。任何 >15 分钟的正常研究都会撞。
- 实测 run 在 transports 故障以外的正常执行也近 1 小时；`--max-minutes 40` + 5 分钟 chunk 的默认剧本对真实
  run 完全不成立。

### F05 加载中的状态页写「未开始」

- 点「查看当前研究进度」后 1.2s 的截图：`未开始 | 正在读取研究状态… | 正在扫描 run 文件…`；同屏头部是「调研中」。
- `ResearchStatusTab.tsx` 的 `focusPhase`: `trust.kind==='bound' && face !== null ? 'running' : 'idle'` —
  首帧 `face === null` 也落 `idle`；business brief 这一路已经按 BUG-728 做了 loading 分支，但 badge 没跟。
- 证据：`090-status-top.png`、`100-transport-recovered-status.png`（大 bundle 时 1–2 秒在屏）。

### F06 `idle` 是死参数 → 未绑定会话的空态仍说「研究中」

- 从「开始」guide 进空白会话的「研究状态」：`未开始 / 尚未确认 / 本会话尚未绑定研究 run` 都对；
  底部空态还是 `（研究中，暂无可见动作）`（`071-guide-idle-status-click.png`）。
- `StatusActivitySection` 有 `idle` prop 与 `statusNoActivityIdle:（尚未开始研究活动）`（注释说 BUG-751），
  `grep idle={` / `statusNoActivityIdle` 全仓：**没有任何调用方传 `idle`** → 修了渲染却没接线。

### F07 搜索把已在「进行中」的 run 再放进「研究档案」

- 搜 `央行` → 上方仍是「进行中 1」的 session 行，下方又出现「研究档案 1」；取的是 research question
  不是 session 标题，还带「进行」chip；搜前是「研究档案 0」。
- `partitionSidebarArchives` 的 `all` 本就包含 covered 的 run（`isDelta=false`），
  `archiveExpanded = isSearching ? all.length > 0` 又强制展开 → 搜索态没有独立的「搜索结果」分区。
  `082-sidebar-search-query.png`。

### F08 `workspace/changes` 是全仓视角 → 「已编辑 6 个文件」把巡检记录算成 lead 的改动

- 13:36、15:12 的 transcript 「已编辑 6 个文件 +128 -14」的第一条是
  `../../../../_backlog/research/post-05-live-ui-audit/2026-12-31-live-audit-log.md +61`。
- 那是**我们**（巡检代理）在宿主仓写的文件；e2e 的 workspace 是
  `runtime/instances/post05-ui/workspace`（在宿主 git 仓里，`.gitignore` 只忽略 runtime/ 而不是它的 depths）——
  `git status` 只有 `_backlog/research/*`，lead 根本没碰它。
- → 「隔离实例」对 git 型功能（workspace/changes）**不是真隔离**；用户工作区若本身是 git 仓，
  「已编辑」也会带上整仓（可能与本 run 无关）的改动，是一种归属撒谎。证据：`110`, `131`, `135` 的 文件卡。

### F09 布局腾挪后留在原地的话术/版本号

- zh-v55 `statusMethodIndexHint`：`统一方法索引…已按本题在左卡推荐前 3 项` — 现在协议卡在上方不在「左」。
- 同屏 `协议卡 已定稿 v2`（protocol.json version） vs `推理脉络 当前 plan v1`（plan.md version）—
  两套版本号并列无区分词，容易被读成互相矛盾。
- 都是低危，但说明「布局移动了，引用布局方位的文案没跟着扫」。

### F10 `evidence-audit` 把合法 gap 卡当 CRITICAL

- 15:10 跑 `evidence-audit --write`：`CRITICAL 5 · MAJOR 22 · INFO 77`，5 个 CRITICAL **全是** gap 卡。
- 例子：`evidence/t2-gap-coverage.md` 等前文 `source_url: none` / `publisher: none`；
  `evidence-tool.ts` 明文：kind 'gap' 是**显式缺口卡，免引文与免抓取 URL**；`formatGapCardMarkdown` 正是
  写 `none`（自检 `isGapCardText` 通过）。`review.md readiness: PASS` 也把这些当合法「显式缺口记录」。
- 但 `checks/lib/gates/evidence-audit-core.ts` 没有 gap 分支（`isGapCardText` 没被 import），
  把 `none` 当 URL 去溯源 → 「伪造链接/未溯源」CRITICAL + `publisher=none 非注册域` MAJOR + `source_url 未抓取` MAJOR。
- → run-ops 的「CRITICAL=0 才带审阅建议进 HITL2」对**任何按契约写 gap 卡的 run** 不可满足；
  本轮人若照章办事会在合法 gap 上无限打回。我们判定 5 个为假阳性后继续，`audit.md` 里仍有这 5 个 CRITICAL。
- 副症状：lead 的最终答复自己写道「审计留痕中的 5 条 CRITICAL 均来自 gap 卡…本 run 不声称 CRITICAL=0」——
  产品话术已经开始为工具的假阳性做辩解，说明这是可感知的断口。

### F11 node-gate 拍板前的「预期红」把实质项淹没

- HITL2 前 `node-gate` exit 1：既有「present/版本记账未到交付段」这类**预期**缺席，也有
  `T1/official 的格既无「N 卡」计数也无 evidence 引用（无法核）`、`lens 格为空/— 但没有 gap/n-a 解释` …
  这类**已可判断的坏项**。run-ops 教导「门②/④/A/C 拍板前红是预期态」，人容易一并跳过。
- 交付后 `node-gate` 仍 exit 1（门A 仍列这些矩阵项 + audit.md CRITICAL 5）；也就是说按现行门，
  **本场从头到尾就是红的，没有任何一个时点能绿**。把「预期红」与「真红」放在同一条 exit 1 里，
  是「红惯了」的温床。

### F12 交付后 `final.md` 与 `final/v1.md` 字节相同，仍标「当前工作稿」

- 实测 sha256 相同（`c53f4f…0316`，两者一致）；`readable.md` 与 `readable-v1.md` 只差一行 canonical 指向（`final.md` vs `final/v1.md`），正文一致。
- 状态页却显示 `v1 已交付 · 当前工作稿`（+ `报告已交付`）——「工作稿」表示还有未交付的新改动，
  但此处只是同一份的副本。矛盾来自 `run-version.ts:259` 只看 `draftPresent = hasFinal`，
  不比较内容 / 不区分「同版」。
- 上一轮红蓝以「final.md ≠ final/v1.md 防撒谎不变量」为由没动它；本轮真实数据证明前提不成立
  （普通交付后它们本来就相同）。建议重新审视。

## 4. 体系化归因（不是 12 个互相独立的 bug）

### A. 验证链的“真相”不是来自产品真实语义（F02 / F03 / F04 / F10 / F11）

它们相互独立成 bug，但共享一个结构缺陷：**判据自己有一份关于真世界的假设，没有从产品/真运行提取的样例**。

- F02 的单测 fixture 与 vendor 的真实 `submittedLabel` 相反；
- F04 的 watch-run「状态」没有 RUNNING，被 `run-e2e` 当 TIMEOUT 处理；
- F10 的 evidence-audit 不知道自家 `evidence-tool.ts` 的 gap 卡契约；
- F11 的 node-gate 用同一个 exit 1 承载「尚未到段」和「确实坏」；
- F03 的「侧栏可见行」诊断自己还在用旧 DOM 形状。

共同后果都是**系统把「好的」判红，把「还要再看」判成已经知道**——而人是会照着红字改事情方向的。
上一轮 `cockpit-ui-ux-full-audit` 已记过「最小合成夹具与真实载荷脱节」，这次发生在**协议语义**层。

**体系化处理方向**：不要一条条补 `intentReconcile`、watch、gap、gate 的 if。
先搭一条「**真实语义样例 → 契约断言**」的单一回路：
1) 把这次真实 session log 的 `ask_user_question` 往返（args 的原 label + result 的 selected）剪成一条
   recorded fixture，进 unit 测试；断言是对「vendor 真实语义」的（suffix 归一由**一个** helper 做，
   `pickTargetLabel` 与 `intentReconcile` 共用；不要再手写带后缀的 expected）。
2) `watch-run` / `run-e2e` 换成一个 `runStateOf` 源的真状态：`RUNNING` 是一等状态；
   只有 `health.stalled` 或 `turnOpen=false` 才允许 wake；TIMEOUT 不再等于「发继续」。
3) gap 卡在 `evidence-audit` 里是「显式缺口」这一独立类（不是 evidence 的坏 URL），
   gate A 的「红」拆成 `expected-not-yet` 与 `actual-red` 两轴。
4) 「同一个缺陷类上一次修过」的复用：移植 `port-reclaim` 的 `ps` EPERM 回退，而不是再写一份。

**验收**：一条隔离实例上的真 `run-e2e`（可把模型调用换为本地 replay）能自己走完 HITL1→HITL2 并在
零人工 revive 下 **exit 0**；同时 `pnpm test` 中 F02/F04/F10 的三条新测试是真的由本 run 的 transcript 生成。

### B. 异步「不知道」没有自己的状态（F05 / F06 / F12）

- 读盘未完成 → phase 就落 `idle`（未开始）；未绑定 → activity 用「研究中」；交付后工作稿与已交付同文仍标「当前工作稿」。
- 单看是三处文案；共性是 **ViewModel 只有「是/否」两态，没把 loading / unbound / same-as-delivered 建模**。
- 代码里其实已多次各自打补丁（BUG-728 给 brief 加了 loading、BUG-751 给活动流加了 idle 参数），
  但真正的共享状态层没有改，所以「修了一个节点，兄弟节点没跟上」。

**方向**：把「读面阶段」收到一个纯 union（`loading | unbound | bound` + `delivered | delivering` 等）里，
所有 badge / 空态文案只从该 union 消费；禁止在组件里用 `face === null` 推断「未开始」。
补一条「恢复延迟 2s 的夹具」的截图测试。

### C. 边界（进程边界 / 工作区边界）读不全也当确定（F01 / F08）

- F01：`ps` 在沙箱里读不到 ppid → 不是「未知」而是「foreign」；
- F08：`workspace/changes` 用宿主仓的 git 状态而不是 workspace 根 → 把巡检者的改动归到 run。
- 共同点：**“边界外”的观察失败被当成了“确定不在”**。代码已有 `port-reclaim` 的 EPERM fallback、
  `final-availability` 的 unknown 三值等好先例，但新接缝没有复用。

**方向**：给「进程归属/工作区归属」做共同的 tri-state 读取原语（known/unknown，不猜），
e2e 实例的 workspace 要么给出 git 根锚点（=workspace 的 repo，而不是外层 repo），
要么在 `workspace/changes` 里只限 workspace 子树。

### D. 布局改过，引用布局的文案/搜索投影没跟着扫（F07 / F09）

- 「左卡」在旧布局里是对的；搜到「进行中」的 run 再进「研究档案」是因为在“搜索强制全量展开”的分支里
  covered 的 run 也被列出。
- 需要的是「布局定位词」的扫法（如词表 + 可用性测试），不是单独改一条文本。

## 5. 建议的下一步：先选一个**结构性方案**，再谈谁修

下面的方向都还没有拍板，也没开 issue；按“先弄清，再决定怎么稳妥”的节律留在这里。

- **方案 I（推荐）· 先修“可验证性”**：把 A 的 4 个语义接缝先打一次结：
  recorded-real-ask fixture + 统一推荐后缀normalize + runState 的 RUNNING + gap 分类 + `ps` EPERM 回退。
  做完后再用同一条 `run-e2e` + `--max-minutes` 验收；然后才轮到 F05–F09/F12 的界面/文案。
  理由：不改判据，任何「修好了」的结论都不可信（本轮被三个假红挡了整条链）。
- **方案 II** · 先修界面状态（F05/F06/F12）＋ gap 的假阳性，快速把用户看得到的地方弄对，
  但 e2e 仍会按文档流程红、`run-e2e` 仍不能无人值守 → 问题会再回来。
- **方案 III** · 逐项开 issue 修：本轮明确不建议——F02/F04/F10 不是三个 bug，是一条“判据与真实语义不同源”的链。

建议的**验收**（拍板后）：用这次的真实 run 做固定 fixture：在没有模型、没有网络的隔离实例里，
`run-e2e` 能从 HITL1 的答案到 HITL2 的答案走完并 exit 0；`evidence-audit` 对 gap 卡不报 CRITICAL；
`node-gate` 的「预期未到段」与「真红」可区别；最后 0 手工 step、0 额外 queue。

## 6. 未定性 / 需要再看

- F03 为什么第一次点击超时（只有 1 次现场，`hitl-answer` 的 `locator.click` 错误被截到 90 字符，
  没有完整 call log）——要先补齐诊断，别直接归因「竞态」。
- F04 的「继续」进了 next-turn 后 lead 会不会把它当用户指令改变研究（我们删了两条排队清查，
  未能看到它若发出后会发生什么）；这一点只能从 lead 的行为脚本读，不宜再制造一次真 run。
- F08 的「全仓变化」是 e2e 实例位置特有还是普通 git 工作区也如此（本轮只观察到 e2e 位置；
  由 `workspace/changes` 语义外推，仍需普通用户工作区实测）。
- F12 「当前工作稿」是纯语义上认可（“当前的工作文件”），还是应只看内容差异；需一次产品口径判断。
- HITL2 前的 gate A 内容有没有真实「无法核」格——由 critic/run 证据本身决定，不属本轮界面巡检结论。

## 7. 证据目录（都在 gitignored runtime）

- `runtime/post05-ui-audit/shots/000…142`：空白首屏 / HITL1 三问与计划确认 / 运行中状态 / 推理脉络 /
  方法库 / 默认弹窗 / 设置 / 折叠侧栏与 HITL 点 / HITL2 / 交付后状态 / 终稿读者·审计·核查清单·专注阅读。
- `runtime/post05-ui-audit/shots/*.json|txt`：对应文本与遥测；`runtime/post05-ui-audit/*.ts`：复跑脚本。
- `runtime/instances/post05-ui/runs/…`：run-e2e 日志（`hitl-1.log`, `run-driver-up.log`, `summary.json`）；
  `runtime/post05-ui-e2e*.log` / `runtime/post05-ui-watch*.log`：手工续跑与盯场日志。
- session log：`runtime/instances/post05-ui/home/sessions/<group>/session-000a1a83-…/session.v4.jsonl.zstd`
  （seq 220/250 的「继续」、seq 186 的 journal 冲突、ask args/answer 批）。
- bundle：`runtime/instances/post05-ui/workspace/drt_cb-policy-2025/`（`audit.md`, `review.md`, `final/*`）。
