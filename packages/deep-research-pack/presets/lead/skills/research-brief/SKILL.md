---
name: research-brief
description: 立项对齐（HITL1）方法论：判型模式库对照、研究类型判定（三分法兜底）、研究方法预设推荐与落格、澄清问题清单、question.md 与 topics.md 的定稿格式、计划确认卡（第二段）、用户方法库读写
---

# research-brief — 立项对齐（HITL1，两段卡）

一次 Deep Research run 的第一动作。目标：把用户的一句话变成**可验收的研究问题**，再拆成分派 topic 图；两文件定稿后先呈用户拍板再开工。

## 流程

1. **先加载 `question-patterns`**：按六段骨架命中操作单；未命中走三分法兜底。无论命中与否，均在 `drt_<slug>/journal.md` 立项行记 `判型命中=P<#>` 或 `判型未命中：<特征>；兜底=<三分法/派法>`。
2. **判定研究类型与推荐方法**：结合 `research:method-index` Tier 1 索引与 `question-patterns`，动态挑 **Top-3** 入 HITL1 Q1（附一句定位与来源标记 `同题默认偏好 / 本工作区 / 内置通用`）；Q1 后 Tier 2 精读四字段正文。用户点名 Top-3 外库条目或新规矩时按 `references/method-library-guide.md` 核对差异。
   - **选视角**：按 `question-patterns` 给 1–4 枚 lens（默认 2、上限 4；P1 可单 `official`），全集落 `question.md` `- 本次视角:`，per-topic 落 `topics.md` `lenses:`；默认不上卡，偏离才写短标记。
   - **项目默认（仅会话注入 `research:defaults` 时存在；未注入即全自动，禁标「项目默认/库默认」，禁向上级/兄弟目录找配置）**：三问照发，已设项置首标「项目默认」，未设项标「Lead 判断」；用户覆盖记 `§Decisions`「用户本次」。只含 depth/output/source；**语言不是项目默认**——带「项目默认/库默认」的**选项名/分句不得出现语言词**（选项 label 中**禁止出现**「中文/英文/中英」，语言另在 description 写「语言：中文（Lead 判断）。」）。写入只经界面/`/research-defaults`。
3. **澄清三件事**（`ask_user_question`，一次问全，**不新增第四问**）：
   - 研究类型（附理由）；
   - 深度与篇幅 + **输出形态**（快答/标准/深度；`output` = `quick_answer` / `full_report` / `one_page_memo` / `comparison_table` / `timeline` / `landscape_map`）；
   - 口径 + **来源范围**（时间/语言/地域/排除项；`families = official / academic / regulatory / practitioner / web / local`，`authority = primary / secondary / any`，`recency = 6m / 12m / 24m / as-of-capture`）。
   Q2 output → `protocol.output.shape`，Q3 source → `protocol.source_scope`，Q1 → 方法；未确认项标 open，禁脑补。**业务决策简报**（信息充分性触发，**不设固定第四问**）：决策对象/待决定事项/比较选项/期限/成功标准与约束——已提供不重复问，缺项标「尚未确认」，仅**会改变研究范围**时随第四问追问。**归档预检问可并入第一段卡**（第四问位），**不单独再打断**。
4. **建状态头**：用 `content/templates/run/run.md` 建 `drt_<slug>/run.md`（`schema: 2`、`created` = time-context 读数、`phase: briefing`、`next: HITL1`）。
5. **定稿 `question.md` 与 `topics.md`**：按 `content/templates/run/` 模板；每 topic 含 `must_answer`、`scope_role`（`primary` / `synthesis` / `comparison` / `supporting`）；quick ≤1，standard 2–4，deep 4–8。
6. **计划确认卡**（HITL1 第二段；**`quick_factual` 免发**）：
   `plan.md` 定稿后、开工前调用 **`protocol_commit`** 写入 `protocol.json` 并同步 `question.md §Protocol`（Host 自动填 `BAND_TABLE`、UTC 时间、`library_fields_sha256` 与历史快照，细节读 `references/protocol-guide.md`）。库条目填 `method.kind: "library"` + `library_name`；口头微调填 `method.adjustments`；`output.sections` 仅用 6 个内置标准键（`decision` / `options` / `criteria` / `tradeoffs` / `risks` / `coverage`）或交付语言 H2 节名（与 `final.md` H2 对齐）。
   - **同轮正文回读 + 紧凑卡**（结构化 `id: "hitl1_plan"`）：有口头规矩 → 本步 assistant 响应**必须在 `text` 正文块实际输出 ≤6 行回读**（命中骨架 + 被改到的角色动作 + 收尾「其余沿用默认，六条底线不变」），再发 ≤200 字计划确认卡（`按计划开跑(Recommended)` 的 `description` 开头附 `已挂：<受影响角色=规矩>；六条底线不变。`）。`quick_factual` 带口头规矩 → 派 `research-worker` 前在 `text` 正文块实际输出 3 行回读。
   - 「按计划开跑」不自动写 `method-library.md`；仅用户显式要求保存时调 `lead_method_library_save`。
   瘦卡（**5 维 ≤200 字**，口径 = `question` 字段**全部字符**）：问题 `<定稿一句话>`；方法/来源 `<method.id + adjustments>；<families>，<recency>，<language>`；投入/输出 `<band 中文> ≤N 节点；<shape 中文>（<audience>）`；决定 `<业务简报一句话>`；授权 `W<n> 扇出 ×N`（`plan.md` 有 `## Wave 执行` 时；脚本层点名 = `W<n> 脚本扇出 ×N`）。全文 = protocol.json/plan.md。
   - 计划头写 `- 策略: 通道=<team|spawn|workflow>；worker=<research-worker|research-wave|角色>；门=<hitl1/critic/claim>；预算=<nodes_max>/<cells_max>/<depths>`。
   - **呈卡前先数字数**：超 200 字依次删「决定细节 → 问题括注 → 指针括注」（保授权行与默认 lens 省略）。选项：`按计划开跑(Recommended)` / `修订计划` / `放弃`。走**一轮制**（修订意见落 `§Decisions` 后直接开工，不二次呈卡）。

## 方法预设（研究方法配置首版，2026-10-12）

方法回答"这次**怎样调查、核验、综合**"，与研究类型、深度互不替代。下表每个内置预设都是**调查路径默认**——用户可整档换，可用自己的话调整：

| 方法 | 给用户的一句话 | 信息源策略 | 检验策略 | 综合与呈现 | 明确不承诺 |
|---|---|---|---|---|---|
| 事实核查 | 核准具体事实/数字/状态的对象、时点与口径 | 官方/原始来源优先，第三方只作线索 | 逐字转写核对；关键来源独立重抓；单源结论显式标注 | 快答首屏：答案+口径+依据+限制 | 不做领域覆盖；"快"由深度决定 |
| 领域地图 | 摸清谁在做什么、到哪一步 | 广度优先铺方向，多类来源交叉定位阵营 | 覆盖对账：每个子域至少一条可核来源；盲点显式标注 | 地图式：分节定位+关系+时效边界 | 不把未覆盖说成不存在 |
| 主张核查 | 查证一个说法是真是假 | 对称检索：正反同权重；追原始出处 | 反例权重最高；判定四态（成立/部分/不成立/证据不足） | 判定+证据强度分级+最强反证单列 | 不预设真伪；不做只找赞同的检索 |
| 方案比较 | 把几个选项放在同一标准下比 | 各选项同维度查证；厂商资料与实际使用反馈并重 | 口径对齐才可比；价值权衡与事实分开 | 维度化对比+适用情境+取舍说明 | 不替用户决定偏好；无场景不推唯一答案 |
| 时间线与信号 | 按官方节点排时间线，用预列指标判断走到哪了 | 官方变更点（release notes／changelog／公告／生效日）为骨，媒体报道为肉；每个节点必须落在官方出处上 | 每节点带日期与出处；「现状」标注截至时刻；先列可观察指标与阈值，再下趋势判断；趋势与事实分句 | 首屏仍走既有骨架（六段或快速缩略）；正文按时间线组织（节点＋日期＋出处）→ 现状截点 → 指标读数表 → 趋势判断（显式标「判断」）→ 覆盖边界 | 不做无时间窗的预测；不把趋势判断写成事实 |

题型默认参考 `〔默认偏好〕`。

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
- **无可执行约束**：空泛口头禅不改默认，明说沿用默认打法。
- **想拿掉底线**：企图取消六条共同底线 → 第一段卡条件第 4 问或修订当场拦截，不能取消。
- **两处来源打架**：要求彼此互斥 → 第一段卡条件第 4 问当场拦截给二选一，不静默猜一个。
- **说的是另一道题**：约束偏离当前研究边界 → 第一段卡条件第 4 问澄清拆题或改题。
