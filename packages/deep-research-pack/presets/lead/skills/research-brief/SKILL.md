---
name: research-brief
description: 立项对齐（HITL1）方法论：判型模式库对照、研究类型判定（三分法兜底）、研究方法预设推荐与落格、澄清问题清单、question.md 与 topics.md 的定稿格式、计划确认卡（第二段）、用户方法库读写
---

# research-brief — 立项对齐（HITL1，两段卡）

一次 Deep Research run 的第一动作。目标：把用户的一句话变成**可验收的研究问题**，再拆成可分派的 topic 图；两文件定稿后先呈用户拍板再开工。

## 流程

1. **先加载 `question-patterns` skill（判型模式库）**：通读各条目"识别特征"，对照题面找**命中条目**。命中 → 该条目就是本次立项的操作单：类型问卡选项与推荐、深度、topic 骨架、花名册按其"分派结论"填；动笔前过一遍其"陷阱"；其"困惑信号"命中几个，就把对应"澄清问法"作为**第四问叠加**。**无论命中与否**，都在 `drt_<slug>/journal.md` 的立项行落判型痕：命中标 `判型命中=P<#>`；未命中标 `判型未命中：<题面特征一句话>；兜底=<三分法哪类/怎么派>`。未命中时用三分法兜底 + 模型自身能力。
2. **判定研究类型与推荐方法**（结合 `research:method-index` Tier 1 统一索引 + `question-patterns` 判型，从「内置 5 条 + 工作区自建方法」同台动态挑选最匹配的 **Top-3** 放入 HITL1 Q1 选项，附 `一句定位` 与来源标记 `同题默认偏好 / 本工作区 / 内置通用`；`〔默认偏好〕` 仅作同题优先排序加权，绝不跨题硬推；Q1 拍板后再按需 Tier 2 精读该条 4 字段正文；若用户底部自由框点名 Top-3 之外的库条目或自定新规矩，按 `references/method-library-guide.md` 诚实核对差异）：
   - `quick_factual`：单一事实/数字/状态 → 通常 1 个 topic，跳过组队，subagent 直接查；
   - `exploratory_map`：领域全景/现状梳理 → scout+analyst 全流程，topic 按子领域拆；
   - `claim_verification`：验证一个说法/断言 → topic 按主张-反主张拆，反例搜索权重最高；
   - 题面是选型/对比/方案指导（含判型兜底归 exploratory_map 的 P5/P6/P7 类）→ 推「方案比较」；判型命中条目的思考路径与陷阱仍然优先——**方法不替代判型操作单**。
   - **选视角**：按 `question-patterns` 的「lens 索引与题型默认集」给 1–4 个证据面（默认 2、上限 4；P1 可单 `official`）；完整集合落 `question.md` `- 本次视角:`，per-topic 子集落 `topics.md` `lenses:`；默认不逐条上卡，偏离才写短标记。
   - **项目默认（仅当当前会话注入了 `research:defaults` 段时才存在；未注入即全自动，严禁标「项目默认/库默认」，也不得向上级/兄弟目录检索 `research-defaults.json` 或 `method-library.md`）**：三问照发；对应问推荐项优先用已设置值（保留已设英文键或中文名）并标「项目默认」；未列维度 = 自动，按判型推荐并标「Lead 判断」。用户本次明确要求优先；覆盖项目默认记 `§Decisions`「用户本次」，**不**自动进 `protocol.deviations`。**项目默认只含 depth/output/source；语言不是项目默认**——按本次题面推荐，不标「项目默认」；带「项目默认/库默认」的**选项名/分句不得出现语言词**（选项 label 中**禁止出现**「中文/英文/中英」，语言另在 description 分句写「语言：中文（Lead 判断）。」）。项目默认写入只经界面/`/research-defaults`，Lead 不写文件。
3. **澄清三件事**（用 `ask_user_question`，每件带推荐）：
   - 研究类型（按第 1 步命中条目或三分法拟定并附理由）；
   - 深度与篇幅 + **输出形态**（快答 / 标准报告 / 深度报告；`output` = `quick_answer` / `full_report` / `one_page_memo` / `comparison_table` / `timeline` / `landscape_map`——快答 = 1–2 次检索往返；标准 = 多源交叉；深度 = 长周期穷尽）；
   - 口径 + **来源范围**（时间范围、语言、地域、排除项；`families = official / academic / regulatory / practitioner / web / local`，`authority = primary / secondary / any`，`recency = 6m / 12m / 24m / as-of-capture`）。

   **typed 输入落格**：Q2 output shape → `protocol.output.shape`；Q3 source → `protocol.source_scope`；方法由 Q1 推荐。三问一次问全，**不新增第四问**；source/output 即使题面暗示也在 Q2/Q3 给推荐项让用户点选。定稿进 `question.md` 时未确认维度显式标 open，**禁止脑补补全**。

   **业务决策简报**（信息充分性触发，**不设固定第四问**）：提取决策对象、待决定事项、比较选项、期限、成功标准与约束——已提供直接落格**不重复问**；缺项先标「尚未确认」，仅当缺项**会改变研究范围**时随第四问追问。**归档预检问可并入第一段卡**（第四问位），**不单独再打断**。
4. **建状态头**：新建 `drt_<slug>/run.md`（模板 = 包内 `content/templates/run/run.md`）——`schema: 2`、`created` = time-context 读数、`phase: briefing`、`next: HITL1`、`delivered: none`、`parked: none`。
5. **定稿 `question.md` 与 `topics.md`**：模板 = `content/templates/run/question.md`、`content/templates/run/topics.md`。每个 topic 必有 `must_answer`（可判答/没答）、`scope_role`（`primary` / `synthesis` / `comparison` / `supporting`）；数量：quick ≤1，standard 2–4，deep 4–8。
6. **计划确认卡**（HITL1 第二段；**`quick_factual` 免发**，跳过直接开工）：
   两文件 + `plan.md` 定稿后、开工前写 `protocol.json`（模板 = `content/templates/run/protocol.json`），再抄卡与 `question.md §Protocol`（字段/修订细节按需读 `references/protocol-guide.md`）。选用内置打法写 `method.kind: "preset"`（`library_name: null`）；选用工作区 `method-library.md` 条目（含刚保存的条目）写 `method.kind: "library"`、`method.id: "<条目名>"`、`library_name: "<条目名>"`、`library_fields_sha256: null`（不手算 sha256）；自由组合写 `method.kind: "custom"`；单次口头微调写入 `method.adjustments`（角色/补充动作）。`output.sections` 仅用 6 个内置标准键（`decision` / `options` / `criteria` / `tradeoffs` / `risks` / `coverage`）或直接写交付语言 H2 节名（与 `final.md` 的 `##` 标题对齐）。
   - **同轮正文回读 + 紧凑卡**：
     - 用户**未加**口头规矩 → 维持现行零废话紧凑确认卡。
     - 用户**加了**口头规矩 → 在调 `ask_user_question`（本卡问题须带结构化 `id: "hitl1_plan"`）发计划确认卡的**这一步 assistant 响应里，必须在 `text` 正文块实际输出 ≤6 行回读**（**切勿**只留在思考过程而空正文直接调工具：命中哪条内置或库方法骨架 + 只列被改到的角色动作 `找来源→scout` / `怎么核实→analyst` / `报告→lead` / `禁忌→critic` + 收尾「其余沿用默认，六条底线不变」），下方紧跟 `≤200` 字、结构化 `id: "hitl1_plan"` 的 `ask_user_question` 计划确认卡（选项固定为 `按计划开跑` / `修订计划` / `放弃`）；同时在 `按计划开跑(Recommended)` 选项的 `description` 开头附 1 行兜底摘要（`已挂：<受影响角色=规矩>；六条底线不变。`——不把摘句塞进 `question` 撑爆 200 字硬门禁，也不新增交互按钮或第三道人工停靠）。
    - 用户**未加**额外规矩发计划确认卡时，也必须为该问题设置结构化 `id: "hitl1_plan"`。
     - `quick_factual`（免计划确认卡）若带口头规矩 → 在调用 `subagent` 派 `research-worker` 的**这一步或前一步 `text` 正文块里实际输出 3 行回读**（勿空正文直接调工具：命中骨架 + 你的规矩挂到哪 + 底线不变）。
     - **显式入库**：「按计划开跑」不自动写 `method-library.md`；仅当用户显式说记住/存成某名时，调 `lead_method_library_save` 入库。
   `ask_user_question` 瘦卡（**5 维 ≤200 字**，口径 = `question` 字段**全部字符**）：
   - 问题：`<定稿一句话>`
   - 方法/来源：`<method.id + adjustments>；<families>，<recency>，<language>`
   - 投入/输出：`<band 中文> ≤N 节点；<shape 中文>（<audience>）`
   - 决定：`<业务简报一句话>`
   - 授权：`W<n> 扇出 ×N`（**仅** plan 有 `## Wave 执行` 时；**脚本层点名** = `W<n> 脚本扇出 ×N`，脚本层唯一授权点）
   - 全文=protocol.json/plan.md（改哪项在修订里说）
   - 计划头写 `- 策略: 通道=<team|spawn|workflow>；worker=<research-worker|research-wave|角色>；门=<hitl1/critic/claim>；预算=<nodes_max>/<cells_max>/<depths>`。
   - **呈卡前先数字数**：超 200 字按「决定细节 → 问题括注 → 指针括注」删减（授权行与默认 lens 省略规则不动）。选项：`按计划开跑(Recommended)` / `修订计划` / `放弃`。走**一轮制**（修订意见落 `§Decisions` 后直接开工，不二次呈卡；协议/审批细节见 `references/protocol-guide.md`）。

## 方法预设（研究方法配置首版，2026-10-12）

方法回答"这次**怎样调查、核验、综合**"，与研究类型、深度互不替代。下表每个内置预设都是**调查路径默认**——用户可整档换，可用自己的话调整：

| 方法 | 给用户的一句话 | 信息源策略 | 检验策略 | 综合与呈现 | 明确不承诺 |
|---|---|---|---|---|---|
| 事实核查 | 核准具体事实/数字/状态的对象、时点与口径 | 官方/原始来源优先，第三方只作线索 | 逐字转写核对；关键来源独立重抓；单源结论显式标注 | 快答首屏：答案+口径+依据+限制 | 不做领域覆盖；"快"由深度决定 |
| 领域地图 | 摸清谁在做什么、到哪一步 | 广度优先铺方向，多类来源交叉定位阵营 | 覆盖对账：每个子域至少一条可核来源；盲点显式标注 | 地图式：分节定位+关系+时效边界 | 不把未覆盖说成不存在 |
| 主张核查 | 查证一个说法是真是假 | 对称检索：正反同权重；追原始出处 | 反例权重最高；判定四态（成立/部分/不成立/证据不足） | 判定+证据强度分级+最强反证单列 | 不预设真伪；不做只找赞同的检索 |
| 方案比较 | 把几个选项放在同一标准下比 | 各选项同维度查证；厂商资料与实际使用反馈并重 | 口径对齐才可比；价值权衡与事实分开 | 维度化对比+适用情境+取舍说明 | 不替用户决定偏好；无场景不推唯一答案 |
| 时间线与信号 | 按官方节点排时间线，用预列指标判断走到哪了 | 官方变更点（release notes／changelog／公告／生效日）为骨，媒体报道为肉；每个节点必须落在官方出处上 | 每节点带日期与出处；「现状」标注截至时刻；先列可观察指标与阈值，再下趋势判断；趋势与事实分句 | 首屏仍走既有骨架（六段或快速缩略）；正文按时间线组织（节点＋日期＋出处）→ 现状截点 → 指标读数表 → 趋势判断（显式标「判断」）→ 覆盖边界 | 不做无时间窗的预测；不把趋势判断写成事实 |

**判型 → 打法映射（推荐规则正本；面板的「推荐规则说明位」是它的投影，不另立一份）**：

| 判型模式 | 推荐打法 |
|---|---|
| P1 单点事实/状态核查 · P2 数据表/价目核查 | 事实核查 |
| P3 领域全景梳理 | 领域地图 |
| P4 断言验证 | 主张核查 |
| P5 多维对比/差距 · P6 尽调/评估 · P7 方法/方案指导 | 方案比较 |
| P8 事态跟踪/时间线 | 时间线与信号 |

未命中判型模式库时按研究类型兜底推：quick_factual→事实核查；exploratory_map→领域地图；claim_verification→主张核查；选型/对比/方案指导题→方案比较。共同底线（来源链、逐字摘录、独立信源、日期校准、缺口显式、readiness）不因方法降级；**方法只填未指定项，用户已明确的要求优先**；系统综述类高承诺模式不在首版，用户提出时如实说明。

**口头规矩处理（五种说法，统一纪律）**：
- **盖住了**：可执行约束拆进受影响的角色动作（`找来源→scout` / `怎么核实→analyst` / `报告→lead` / `禁忌→critic`），进同轮回读与 `method.adjustments`。
- **无可执行约束**：空泛口头禅（「尽量全面/严谨些」）不改默认，在回读或说明里明说沿用默认打法。
- **想拿掉底线**：企图取消六条共同底线 → 在第一段卡条件第 4 问或修订当场拦截，不可取消。
- **两处来源打架**：要求彼此互斥（如「只看官网但必须采信论坛爆料」）→ 在第一段卡条件第 4 问当场拦截给二选一，不静默猜一个。
- **说的是另一道题**：约束偏离当前研究边界 → 在第一段卡条件第 4 问澄清拆题或改题。

**确认与落格**：普通 run 卡面写方法行（`方法：<名称>——<一句话>；要调整在修订里用自己的话说`）；`- 本次视角:` 落 `question.md`，`lenses:` 落 `topics.md`，偏离默认才上卡。`quick_factual` 自动采用事实核查并记理由（带口头规矩则派工前先发 3 行回读）。用户要求与预设冲突时用户优先并显式说明；定稿落 `question.md`「研究方法（本次实际采用）」节与 `protocol.json` `method`（采用库条目必写 `kind: "library"` + `library_name`；恢复、重派、续跑只认 `§研究方法`）。

**用户方法库（按需读 `references/method-library-guide.md`）**：立项按 `research:method-index` Tier 1 索引同台匹配 Top-3（`〔默认偏好〕` 仅作同题优先），按「在场 / 缺席 / 读不回」三态诚实处理；显式写库动词须走 `lead_method_library_save`（带 `summary`/`whenToUse` 路由头与四执行字段）/ `lead_method_library_set_default` / `lead_method_library_remove`（禁裸用 `write`/`edit`/`apply_patch` 写库），细则见 `references/method-library-guide.md`。

## 判据与反模式

- 判据：`question.md` 读者可复述问题；每个 `must_answer` 无歧义；澄清与计划确认卡拍板均已落盘；`lenses:` 与 `§Protocol` 对齐。
- 反模式：跳过 `question-patterns` 直接拍类型；一次问超三件事；`must_answer` 写成关键词；`scope_role` 全标 `primary`；将默认 lens 集全列上计划确认卡；跳过计划确认卡（`quick_factual` 除外）。
