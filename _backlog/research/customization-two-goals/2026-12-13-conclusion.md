---
topic: customization-two-goals
intent: 2026-12-13 续挖的结论——研究目的仍成立，但两个目标的现状与 2026-12-11 的判断有三处根本修正；含决策表、最小验证与「什么会改变结论」。事实与锚点在 2026-12-13-evidence.md。
---

# 结论：两个目标都还在，但缺的不是入口，是一页地图与一次收口

> 读法：本篇是本题**唯一当前声音**。事实与锚点在 [2026-12-13-evidence.md](2026-12-13-evidence.md)；2026-12-11 的七篇已移入 `process/`，只作为改口记录，不再是做法。
> 状态：已定性（2026-12-13 用户确认「照办」Owner 7 项拍板，已产出 2 张待落地 Issue 卡；按 0.4.14 复核完结）
> 产出的卡：[研究思路显性化（Goal B，已结）](../../_archived/settled_issues/2026-12-13-research-thinking-explicitness.md) · [运行态极简定制闭环（Goal A，继行）](../../issues/2026-12-13-runtime-customization-closure.md)

## 0. 用语（一个声音的前提）

| 词 | 本题只指 |
|---|---|
| 打法 | 一条方法条目：内置五条之一，或用户库条目（不再用「偏好」指它） |
| 四字段 | 库条目的四个字段（找来源 / 怎么核实 / 报告怎么写 / 不承诺）；界面上的四个输入格叫**四格** |
| 视角 | lens，证据面；不再用「透镜」 |
| 思路 | 「换一个行业要改的那份内容」的集合名，跨文件，不是单个文件 |
| 引擎 | 不随行业变的部分：角色、派发、证据门槛、两次人工停靠、门禁 |
| 链 | 只指文件链：原话 → `question.md` §研究方法 → 派发摘句 → critic 核查 |
| 回读 | 把链念给人看的那一步；不叫「链」 |
| 偏好 | 只指已归档的「偏好层」研究；不再指打法 |

弃用词：钉子（原型词，改说「这句话点到的角色」）、四句、透镜。

## 1. 研究目的仍然成立

两个目标都还是真问题。但它们都不是「还没有」，而是：**已经有几条原生路径，彼此不是同一套，也没有任何一页把它们写在一起**。

- 目标 A（运行态极简定制）：缺的不是入口，是**回读**——使用的人说完一句，没有任何东西告诉他这句话挂到了哪一格。
- 目标 B（开发态把研究思路写明）：缺的不是家，是**一页「换行业要改哪几处、哪几处有对钉、哪几处没有」**。

## 2. 目标 A：今天已经有四条路，护栏不对称

| # | 路径 | 触发 | 护栏 |
|---|---|---|---|
| A1 | 主对话显式动词（看/存/改/删/设默认） | 说一句 | **无**（Lead 的通用 `write`/`edit`） |
| A2 | `/method`、`/lens` 原生命令面 | 斜杠 → fuzzy 选 → 填草稿 | 不写盘、不自动发送 |
| A3 | 方法库页 Method Editor 访谈 → 页面保存 | 点按钮 | preset 闸门 + hash + claim + 回读 + 锁 |
| A4 | 库里的〔默认偏好〕 | **零动作** | Host 行自动注入 `research:defaults` |

三条判断：

1. **最轻的路不是页面，是「库默认 + 主对话动词」。** 原研究说「极简表面已经有了：工作台里的方法库」——只对了四分之一。
2. **同一份库，两条写路径，护栏不对称。** `method_library_upsert` 有四道闸；Lead 的通用写一道也没有。库是用户数据，这件事本身值得一页说明。
3. **原型走的是第五条路，产品里没有。** 「说一句 → 看见回读 → 点头入库」在产品里不存在；原型还越了三处线（当场克隆内置、绕过「一次一问」、把三个下拉摆成可点旋钮）。

## 3. 目标 B：家有三层，最便宜的一层原研究没看见

| 层 | 载体 | 代价 | 关键限制 |
|---|---|---|---|
| 第 0 层 | 工作区 `AGENTS.md`（`agent-instructions`，五个 preset + 两个 worker 都挂，`projectRootMarkers: []` → 只看 cwd 一层） | **零代码、已生效**；手册首段已写「项目自己的 AGENTS.md 由 DSH 注入；冲突时项目指令优先」 | 常驻注入（不是渐进披露）；每链 22,528 字节；touch 驱动刷新（外部编辑要等一次成功的 read/write/edit 或 resume）；不是技能（无 catalog 路由、无按需加载、无 `/name`）；**persona 是 system section，仍优先于它** |
| 第 1 层 | 技能根 | 一行 config（`bundledSkillDir`）或几十行 provider 代码 | 原研究的机制判断成立：preset 里挂的 provider 落该 preset 层、最近层胜出、层内 rank 决胜 → Lead 的 custom(300) 赢 bundled(600)，行业内容盖不掉引擎技能 |
| 第 2 层 | 包内 `presets/<role>/skills/`、`content/lenses/`、`content/generic/`、`content/templates/run/` | 改包 + 发版 | [presets.md](../../../docs/contracts/presets.md) 的四槽 / 三层 / 生长协议已经是显性分类法，只是它按**寿命**分，不按**换行业**分 |

两条判断：

1. **原研究说的「原生缺口」有第三条补法。**
   它说「`customSkillDirs` 不跟工作区走，默认根会压过引擎技能，所以运行态继续写 `method-library.md`」。前两句是机制事实，结论下早了。
   `SkillProvider.list(options)` 拿得到 `options.cwd`，rank 由 provider 自报，层内按 rank 决胜。一个几十行的 provider 就能既跟工作区走、又排在引擎之后。
2. **换一条内置打法的同钉面是「四处有对钉 + 三处没有」。**
   有对钉：research-brief 表（正本）、`config-tables.ts`、测试里的手写期望表、显示投影与两份 locale。
   没有对钉：run 门 `METHOD_PRESETS` 闭集、critic §4「不兑现形态」行、两份 run 模板里的枚举注释。
   原研究列的清单既多算了 manual 与 lens（换打法不用动），又漏了这两处无对钉。

## 4. 基座够不够好：显性化做到了，渐进披露只做到一半

**隐性知识显性化——做到了，而且有机械面。**

- 常驻面有预算门禁：T0 下放触发 10,000 码点、硬顶 12,288；Lead persona 3,200。
- 「内置打法」这一份事实有唯一解析器 + 三方对钉。
- critic §4 与内置清单是「可观察面 ↔ 审查面」的对偶。
- 判型库自带增长协议（晋升门槛、休眠、只写增量）。
- 方法访谈自带坏答清单。

这五条正是 DSH 自己 `docs/AGENTS.md` 那套「一个事实一个家」的本仓投影。

**渐进披露——三条对，两条不对。**

- 对：lens 走 `content/lenses/` 按需读；细则走 T0 指针下放 `content/generic/`；技能本身按需 `skill()` 加载。
- 不对一：**单文件技能正文没有上限。** `research-brief` 11,321 码点、`question-patterns` 9,545 码点，都超过 `dsh-base` 出厂的工具结果裁剪阈值 8,192（head 4,096 + tail 1,024）。压缩一旦触发，被裁掉的恰好是**方法预设表、判型→打法映射、共同底线、用户方法库、领域示范**（research-brief）与 **P7/P8、lens 索引、题型默认集、增长协议**（question-patterns）。
- 不对二：**目录 bundle 的 `references/` 一次都没用。** 15 个技能全是单文件；frontmatter 只用 `name` + `description`，而 `whenToUse` 恰恰不进模型目录——路由必须写进 `description`。上游范式（短 `SKILL.md` + `references/` + `templates/`，8,192 字符软上限）就摆在那里。

已有的缓解让这件事不至于致命：「恢复、重派、续跑只认 `question.md` §研究方法，不认方法名」——方法表被裁掉也仍能跑。但那意味着**方法表在长 run 的后半段事实上不在上下文里**。

## 5. 决策表（2026-12-13 已拍板，按 Owner 推荐照办）

> **0.4.14 复核增量**：① `lead.patch.yml` persona 已压至 `2,249 / 3,200` 字符（余量 951 字符，足以承载回读与窄写库指引）；② `config-tables.ts` 中的 `DRAFT_INSTRUCTION` / `DISTILL_INSTRUCTION` 在 `src/client/` 已零调用方，仍在 `research-brief` 与 `library-fold.spec.ts` 互钉占字数；③ `defaults/context.ts:158-163` 读取 `method-library.md` 失败时使用空 `catch` 静默吞错。两份大技能体积（`11,321` / `9,545`）与三处无对钉维持不变。

| # | 要决的 | 选项 | 拍板结论（2026-12-13） | 落点与理由 |
|---|---|---|---|---|
| D1 | 行业内容住哪一层 | (a) 工作区 `AGENTS.md` + `method-library.md`；(b) 自写 cwd 跟随 `SkillProvider`（rank=700 > custom 300）；(c) `bundledSkillDir` 进主包 | **先 (a) 补实证验证，暂不预写 (b)，否决 (c)** | 遵守不预建空层纪律；在 [Goal B 卡](../../_archived/settled_issues/2026-12-13-research-thinking-explicitness.md) 补 `<cwd>/AGENTS.md` 进组装请求的自动化验证，并把升级到 (b) 的触发条件写进权威地图 |
| D2 | 目标 A 的成功画面与回读落点 | (a) 写完即生效；(b) 聊成四字段；(c) 说一句 → 看回读 → 确认开跑 → 一句话存库 | **采纳 (c)：同轮正文回读 + 紧凑确认卡（`≤200` 字）** | 摘句进 `ask_user_question.question` 会爆 200 字硬门禁；回读放在同轮 Lead 正文（≤6 行），`quick_factual` 带口头规矩则派工前发 3 行回读；点头开跑不自动存库，并接通 `protocol.json` `method.kind: "library"`（见 [Goal A 卡](../../issues/2026-12-13-runtime-customization-closure.md)） |
| D3 | 两处无对钉要不要纳入对钉 | (a) 纳入机械对钉；(b) 只写文档 | **(a) 全纳入对钉** | `METHOD_PRESETS`（`protocol-core.ts`）、`adversarial-review` §4、run 模板枚举三处全部对钉到 `methodPresetsFromSkillFile()`，并清理 `method-presets.ts` 过时头注（见 [Goal B 卡](../../_archived/settled_issues/2026-12-13-research-thinking-explicitness.md)） |
| D4 | 「当场克隆内置」与「不能照抄」怎么裁 | (a) 区分空白新建与内置起步，只改差异；(b) 保持禁止 | **(a) 消除冲突，仅禁零修改纯改名克隆** | `useDraftState.ts` 已预填内置四格，同步修正 `method-interview/SKILL.md` 与 `coach-prompts.ts`，并清掉零调用方的 `DRAFT_INSTRUCTION` / `DISTILL_INSTRUCTION` 死代码 |
| D5 | 要不要拆技能正文 | (a) `question-patterns` 拆成一模式一文件；(b) 用 DSH 原生 `references/` 把大技能压到 ≤8,192 | **(b) 用 `references/` 压回 ≤8,192 + 立守卫，暂不拆 P1–P8** | P1–P8 未到 >12 条/>500 行的原触发线；将 `method-library-guide.md`、`protocol-guide.md`、`growth-protocol.md` 拆入 `references/`，并增设全包 `SKILL.md ≤ 8,192` 与 `references/` 双向接线守卫（见 [Goal B 卡](../../_archived/settled_issues/2026-12-13-research-thinking-explicitness.md)） |
| D6 | 两条写库路径要不要收敛 | (a) 只写文档；(b) 给 Lead 挂免 UI-claim 窄写库工具 + guard 拦裸改 | **(b) 推翻原只写文档倾向，升级为 preset 隔离窄工具 + R1 守卫** | 利用 DSH `ctx.tools` preset 分层，为 `lead.patch.yml` 挂共享 `mutateMethodLibrary`/`foldLibrary` 锁与校验的安全窄工具，同时用 `guards/policy.ts` 拦截通用 `write`/`edit` 直改库，并修 `defaults/context.ts` 静默 `catch`——零填表体验 100% 保留、格式与锁不变量拉齐（见 [Goal A 卡](../../issues/2026-12-13-runtime-customization-closure.md)） |
| D7 | 两张 Issue 实施顺序 | (a) 先 A 后 B；(b) 先 B 后 A | **(b) 先落 Goal B，再落 Goal A** | `research-brief/SKILL.md` 现已 11,321 码点，先落 Goal B 压回 ~7,200 码点并立好 8,192 守卫与机械对钉，Goal A 方可带着护栏稳态落地 |

## 6. 最小验证（待执行；本轮无凭据、未跑）

一次真实行业 run 的端到端，用来判定 D1 与 D2：

1. 选一个与内置五条都不同的行业题（药监或竞品定价），在工作区写一份行业打法。
2. 同时放两处：`<workspace>/AGENTS.md` 一节（第 0 层）与 `method-library.md` 一条四字段（现成路径）。
3. 跑一次 run，只看三件事：Lead 立项时有没有采用、派发摘句里有没有它、critic §4 能不能判「没兑现」。
4. 收工后核 `protocol.json`：`method.kind` / `library_name` / `library_fields_sha256` 各是什么。
5. 判据：三条都成立 = 第 0 层够用，不必写 provider；任一条不成立 = 记下缺的是「读不到」还是「读到了不跟」。

## 7. 什么会改变结论

- **上游升 pin**：技能根秩、分层规则、`tool-result-pruner` 阈值、skill-filesystem 的 `Config` 任一变化，都要重核 §3 与 §4（触发 = [bumping-vendor-pin](../../../.agents/skills/bumping-vendor-pin/SKILL.md)）。
- **一次真实 run 的证据**：`method.kind` 若真的出现 `library`，§2.3 的「协议层不可机检」判断作废。
- **第 0 层实测**：若工作区 `AGENTS.md` 在研究会话里读不到（cwd 不在会话根、预算截断、刷新没触发），第 0 层从「已生效」降为「理论可用」，D1 倾向改为 (b)。
- **判型库继续长**：条目过 12 或行数过 500 时，D5 的 (a) 从「未到触发」变成「到触发」。
- **门禁面变化**：若有人给 `METHOD_PRESETS` 或 critic §4 补了对钉，D3 自动结案。
