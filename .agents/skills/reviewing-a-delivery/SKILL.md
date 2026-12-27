---
name: reviewing-a-delivery
description: Use when preparing delivery, when a cross-surface diff (pack, docs, scripts, notes 中的多面) needs adversarial review, or when the user asks for a review — the semantic self-review layer between mechanical gates and user acceptance, re-reading the live diff against intent, current docs, and evidence selection.
---

# 交付前对抗自审（语义自审层）

本技能是 **guidance，不是 checklist**：按实际 diff 与风险选择检查深度；相关技能：
[`.agents/skills/writing-a-gate`](../writing-a-gate/SKILL.md)。

## 这一层补的是什么

交付判断四角色（判据正本 = [evaluation §完成判断四分离](../../../docs/testing.md)）各
证明不同的东西：**机械检查**（门禁/契约测试——只证明它执行的断言通过）、**语义自审**
（本技能——意图-实现-文档-证据是否说的是同一件事）、**用户批准**（Plan 呈批/验收——
产品取舍归它）、**显式交互**（HITL 等）。本技能承担其中 agent 可自主完成的角色——收尾
绕过它，质量把关就全部压给用户。

## 触发

- 条目收尾前（[guides/dev-loop.md §0](../../../docs/guides/dev-loop.md) 反馈门③，位于 §4 收尾之前；毕业复查时）；
- 用户点名 review / 对质量有疑问时；
- 改动跨面（同时触及 pack、docs、scripts、notes 中多面）时必做；
- **独立上下文 Evaluator 与盲修熔断**：改动涉及高风险等级、跨面契约、门禁/验证机制或评测语料时，不得只做同会话自审，必须另起隔离上下文子代理对照工作树 diff 与实测日志做对抗复核；条件允许时优先使用异源/跨厂商模型独立复查，仅单厂商可用时须在证据账本「显式未覆盖」注明同厂商复核局限；同一失败断言连续两轮无法给出现实根因即触发熔断停止盲改，退回架构或人工确认。

## 从什么开始

重读**当前**工作树与 diff（`git status` + `git diff`）、本次授权与验收记录、受影响面的 owner；有 RFC 时一并对照。review 的对象是现在这个 diff。

按[开发环语义触发](../../../docs/guides/dev-loop.md#13-语义变更的验收准备)核对实际改动：旧性质是否在新实现执行，全部受影响入口/消费者是否实际经过守卫；逐项指向运行结果，未执行者写明缺口。共享 helper 的单测只证明 helper，全部消费者参与须由对应真实入口证据支持；证明边界见[五关](../../../docs/testing.md#22-五关与四账)。

## 阻塞判据（任何一条答不上 = 未完成，不许收尾）

1. **意图对齐**：实现回答的是本次授权与验收记录的问题吗？每条验收判据都能指出对应的实际证据（命令 +
   结果），还是只靠"应该没问题"？
2. **docs 同 diff**：改过的语义面，对应合同文档已同步（一个事实一个家）；没有第二份手写
   副本漂移；生成物（overlay / 工作区种子）是重生成而非手改。
3. **断言有效性（双编辑抗脆标尺）**：新断言/新门禁既须在目标回归上真会失败（反证跑过吗），也须在等价内部重构（如拆 helper/换私有状态名/改 CSS 类结构）下保持全绿（不绑死源码正则与私有状态名）？**证据选型**对吗
   ——测试场景是否抓住本次改动的面，还是只是跑过而已（任务型路由表是正本）？
4. **完成判断四分离**：挂载（L1）、行为证据、安装形态（L2）、交付批准四件事分别观察了吗？
   未跑项与通过项分列了吗（"未跑" ≠ "通过"）？值级改动显式写"值级不可证"了吗？
5. **记录判据**：Note 触发判对了吗（先过[收件三问](../../../notes/README.md#何时写一篇)：边际价值 /
   规则而非清单 / 表面）？写的是规则还是交付清单——清单不进 notes；毕业时正文改写了吗（计划体
   删干净了吗）？门禁两处同步了吗（gates 数组 + evaluation 台账）？

## 高风险语义扫描（按 diff 涉及面选查）

判据正本 = DSH SDLC 参考卷 `06 §4`（11 条高风险语义检查）。**逐条给出本仓判据句 + 实例
——条款名不给判据，读者无法判"何时适用"**。按 diff 实际涉及面选查，不必条条都查
（本技能是 guidance 不是 checklist）；但**涉及该面却跳过**要在报告里写明没查。

**接口与并发（1–2）**

1. **error / cancellation / ownership / disposal**：接口的失败与取消路径，以及"谁负责释放"。
   本仓实例：子进程（playwright、`dsh` 挂载）、临时目录、端口、浏览器上下文——
   `checks/AGENTS.md` §释放到静默 是它的机械侧（kill 后 await 退出码；孤儿进程 = 脚本缺陷）。
   查：新起的资源有没有对应的释放点，释放点是否在**失败路径上也走到**（早退/throw 绕过）。
2. **race / reentry / detach / quiescent disposal**：async setup、callback、teardown 的交叠。
   本仓实例：`watch-run` 盯场与 run 本体对同一 bundle 的读写交叠；`run-dashboard` 只读投影
   与落盘之间的快照时刻；smoke 脚本的 retry 与"等显式状态"（`checks/AGENTS.md`）就是为
   消解这类交叠而立的纪律。查：并发写同一 session log / bundle 时有无丢失更新；
   detach 的异步任务在进程退出前是否被 await。

**边界与授权（3–4）**

3. **consumer-specific 泄漏 / 多余 public API**：单一内部使用者的行为泄漏进通用服务，
   或反过来为单个内部 consumer 造出多余 public 面。本仓实例：`src/lib/` 折算纯函数是
   client 与脚本共用面——只被一方使用的逻辑不该留在这里；preset patch 行不该长出仅
   一个角色用的字段。
4. **default / option / compatibility path / defensive copy 是否有当前 consumer 或明确决定**：
   没有使用者的兼容分支是负债。本仓实例：`grandfather` 注释、`reReviewOn` 声明、
   grandfathered 存量条目——**每个都须能指出"谁还需要它"或"哪条决定保留了它"**；
   参考卷口径同源（无 consumer 的 option 应删，除非有明确决定）。

**模型可见面与拒绝路径（5–6）**

5. **模型实际看到的 prompt / tool schema / result / diagnostic / transcript**：
   金标准只许重写不许放宽；run 通道缓存重启了吗。本仓实例：`presets/<role>.patch.yml` 的
   persona/skills/工具行、`src/lib/` 中进入 model 上下文的部分、`cordis.patch.yml` 声明行；
   机械侧 = `snapshot-replay.entry`（研究角色组装面录制语料）。
6. **denial 在直接与替代调用路径都到达最终 operation**：拒绝不能只堵一条路。
   本仓实例：工具权限/密钥检查若只在一条调用链上做，另一条（如 client 侧直调、
   mcp 通道）就绕过了。查：新增的拒绝/守卫是否有第二个入口未覆盖；
   机械侧近亲 = `client-keys` 的 `RESEARCH_TOOL_KEYS` 族收口。

**状态与计量（7–8）**

7. **derived state / cache / UI echo / replay 来自 authoritative success point**：
   派生值不能各自推导同一事实。本仓实例：`docs/` 合同页是**当前状态唯一家**（原地只放极短链接指针，不复述推理正文），
   `notes/` 是**唯一 ADR 理由正本**（不设第二套中央决策索引）；`tools/record/research.overlay.yml` 是**生成物**
   （源 = pack patch 行，手改即漂移，由 `overlay-fresh` 咬）；`client` 观察面显示的
   run 状态必须来自 `runStateOf` 单点而非各自重算。
   查：新增的缓存/回显/replay 面，其值是否取自唯一的权威成功点。
8. **byte/size limit 覆盖 wrapper 与 metadata 后的最终结果**：上限按**字节**不按字符，
   且要算上包装层与元数据。本仓实例（CJK 语境高发）：`doc-budgets` 用 **UTF-8 字节**而非词数
   或物理行数——避免 CJK 词数不可靠或行数顶格逼出千字单行（`checks/doc-budgets.json` §_note）；
   凡是按字符数设限的地方，CJK 下字节数会超。
   查：新增/改动的上限断言是否覆盖了 wrapper 与 metadata 之后的结果。

**入口与证据（9–11）**

9. **shipped entry path**：Loader / bin / worker / subprocess / built artifact 走的是
   真入口路径。本仓实例：L2 安装验收 = `npm pack → 干净 profile → plugin add → 真会话`
   （`docs/testing.md:14`）；`gates.e2e` 用**真实 verify 入口**注入而非单测门禁函数；
   `client-load.entry` 经真 DSH web 装载。查：新证据是否走真入口，还是走了测试专用旁路。
10. **assertion 在目标 regression 上真会失败 + negative control 经真实 runner 被拒**：
    正本 = [`.agents/skills/writing-a-gate`](../writing-a-gate/SKILL.md)（先想红再写绿）。
    本仓实例：`gates.e2e` 的零注入对照组 + 注入组双轨；新门禁必须同 diff 带反证；
    改断言迁就实现不是修法（`guides/dev-loop.md §0` 硬边界②）。
11. **proposed Note 被实现时同 diff 移动并改写为 present-tense shipped reality**：
    计划体不许留在 implemented。本仓实例：交付后的 RFC 迁 `implemented/` + **正文
    改写**（删未来时态）；机械侧 = `note-graduation-rewrite` +
    `note-status` + `proposed-pointer-live`。查：本次实现的条目，其 RFC 是否同 diff 移动
    并改写（只改路径不改正文 = 未来计划伪装成当前事实）。

**本仓特有的五条（参考卷无直接对应，保留）**

- **生成物链**：pack 源 → overlay → 安装镜像 → 工作区种子，链条上每一环同步了吗
  （生成物是重生成而非手改；机械侧 = `overlay-fresh` / `pack-workspace-fresh`）；
- **UI/UX 布局与物理证据**：任何宣称修复遮挡、裁切、溢出、压扁、打印对比度或宿主样式覆盖的 diff，
  是否附带真实 Chromium 几何/活 DOM 选择器命中证据（`client-load.entry.ts`）——
  **严禁**以源码 `readFileSync` CSS 正则测试宣称闭环；
- **旧 Note 与 `rejected/` 一致性**：本次决定是否让同机制旧 Note 的现在时结论变假，或触碰/满足了受影响合同挂链（及全仓 `notes/rejected/`）中某篇否决件的重启条件？被取代的 `implemented` 须同 diff 处置（局部取代 = 两篇互链并更新仍有效的事实；完整取代 = 吸收后删或搬进冻结层并重录封印；**没有第三态**——`> 历史注记：` 已随 2026-11-30 对齐退役，规则 = [notes/README §主动清理](../../../notes/README.md)）；被部分或全部复活的 `rejected/` 须同 diff 收窄或删除（同步清活 `docs/` 入链）并在新 Note 互链——只改新篇不改旧篇 = 旧结论继续打架。
- **live 文档**：计数、时变状态、变更叙事有没有混进"只写 now"的层
  （机械侧 = `count-free` / `doc-now-only`；本轮实证：`discipline-map` 写错 fixtures
  组数、`testing.md` 声称未跑过的形态数——**计数是陈旧的高发处**）。
- **抑制与豁免注释真实性**：新增或触碰的 `oxlint-disable-next-line`、`@ts-expect-error`、`@silent-catch:` 与 `type-escape-baseline` 条目，其理由是否与源码事实一致（有没有拿“假理由”掩盖陈旧闭包、缺失依赖或本可消除的强转）？格式、长度与 `@silent-catch:` 归属由 `wide-suppress` / `semantic-guardrails` 机械把守；**理由是否说真话**属语义判断，由本层核对。

## 证据账本（非平凡交付）

在交付报告 / issue 执行记录 / commit body 附下面这张表；字段可短，但**不能留白**：

| 证据 | 层 | 覆盖的失败类 | 负控（见过红） | CI/收尾 |
|---|---|---|---|---|
| `tests/...` | unit / contract | 例：语法矩阵 / 同源 codec / 状态交错 | 是（注入什么）/ 否（理由） | `pnpm test` |
| `checks/smoke/...` | 装配 / 真入口 | 例：安装形状 / 浏览器装配 | 是 / 否 | CI job / 本地 |
| `snapshots/...` | 组装转录 | 模型可见漂移 | diff 人审 | job / 本地 |

- **够了判据**：七问（会红 / 真入口 / 验世界 / 模型可见钉住 / 最低层 / skip 可见 / 可重复）
  逐条写 ✅/❌；失败类选层可查 [类级守卫方法](../../../_backlog/methods/class-level-guards.md)。
- **显式未覆盖**：哪类失败没证、为什么现在不做、留下什么 issue/trigger；没有就写「无」。
- **未跑**：与「已跑绿」分列；skip 不算 pass；值级改动写「值级不可证」。
- 这是 `docs/testing.md` §完成判断四分离在**一次交付**上的纸面，不是新门禁；缺表 = 交付
  证据链不完整，不能拿「机械全绿」冒充语义自审或用户批准。

## 产出与边界

- Findings 分 **blocker / suggestion** 两档；blocker 全消或如实上报（含未跑项）才能进收尾；
- 报告只列**实际查过的**面，没查的面写明没查；
- 执行顺序：机械层先跑（`pnpm verify` / `pnpm test`），本层做语义判断，产品取舍交还用户
  呈批——语义判断不可机械化，这是本层以技能而非门禁存在的理由。
