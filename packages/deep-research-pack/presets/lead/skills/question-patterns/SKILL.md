---
name: question-patterns
description: HITL1 判型模式库：识别特征 / 思考路径 / 分派结论 / 陷阱 / 困惑信号 / 澄清问法；Lead 立项时先加载它再判型。
---

# question-patterns — 判型模式库（HITL1 第一对照面）

> 用途：Lead 立项第一对照面——命中模式走该条思考路径与分派结论；未命中用三分法兜底（`research-brief`）+ 自身判断，均在 `journal.md` 记判型痕（维护协议见 `references/growth-protocol.md`）。
> 每条六段骨架：识别特征 / 思考路径 / 分派结论 / 陷阱 / 困惑信号 / 澄清问法。澄清问法只在命中信号时叠在 HITL1 三问之上作触发式第 4 问。

## P1 · 单点事实/状态核查
- 识别：一个事实/数字/状态；产出 = 值或是否判定 + 官方出处。
- 路径：先定权威源 → 以抓取当刻为准 → 核口径（含不含 alpha/pre/rc）→ 状态类判定走官方 + 公告双路。
- 分派：快速事实核查（Recommended）；topic ≤1；**不组队**；one-shot subagent 直查 + 轻量 critic ×1；1–2 屏。

## P2 · 数据表/价目核查
- 识别：多实体 × 多字段的表；官方单价/费率/规格。
- 路径：先定列（输入/输出/缓存单价 + 免费额度）→ 官方页一锤定音 → 逐格标抓取时间、币种/单位/阶梯价抄全 → 按实体族拆 topic。
- 分派：快速事实核查（数据表档，Recommended）；topic 1–3；scout 极轻或省；analyst ×1 + critic ×1 轻量。

## P3 · 领域全景梳理
- 识别："现状/全景/格局/主流方案"；产出 = 地图（谁在哪、做什么、到哪一步）。
- 路径：先定分节轴（技术层/玩家/阶段）→ 每子领域 1 topic，must_answer 锚可判答 → scout 铺广度 → 标边界与时效。
- 分派：探索性全景（Recommended）；scout ×1 + analyst ×1–2 + critic ×1；topic 2–5，scope_role 有主次。

## P4 · 断言验证
- 识别："听说 X，真的吗"；产出 = 判定 + 证据强度分级。
- 路径：还成可判定命题并追原始出处 → 主张-反主张双线，**反例权重最高**（ACH，优先区分性证据）→ 四态：成立/部分成立/不成立/证据不足 → 核数字口径。
- 分派：主张验证（Recommended）；scout ×1 + analyst ×1 + critic ×1 **必配**；topic 按主张-反主张拆。

## P5 · 多维对比/差距
- 识别："A 与 B 比/差距/怎么选"；多实体 × 多维度。
- 路径：**维度框架先行** → 对齐可比口径（版本/基准/时间点）→ 趋势问句单列 → "怎么选"回扣**使用场景**。
- 分派：对比评估（Recommended）；scout ×1 + analyst ×1–2（**按维度分派**）+ critic ×1；topic = 维度数 + 1 综合。

## P6 · 尽调/评估
- 识别："这家公司/项目靠不靠谱 / 是否值得投入"；产出 = **证据分级的方向性判断**，不是估值。
- 路径：**前提核查先行**（上市/递表/融资/歇业）→ 证据分级（硬证据 vs 自述 vs 转述）→ 支撑面 + 红旗削弱面 → 方向 + 置信声明；冲突标"待破"。
- 分派：尽调评估（Recommended）；scout ×1 + analyst ×2（支撑/风险各一）+ critic ×1；topic = 面 + 判决。

## P7 · 方法/方案指导
- 识别："怎么做 X / 一套可执行的方案"；产出 = **方案**（步骤 + 资源 + 适配）。
- 路径：先钉**执行者画像与约束** → 步骤化、有分支（顺利/卡住）→ 证据双源（方法论出处 + 实操经验）→ 资源带适配标注。
- 分派：方案指导（Recommended）；scout ×1 + analyst ×1 + critic ×1；topic = 方案组成块。

## P8 · 事态跟踪/时间线
- 识别："这段时间经历了什么 / 进展到哪"; 产出 = 时间线 + 当前状态 + 趋势判断。
- 路径：时间窗先钉 → 官方变更点为骨（release notes/changelog）→ "稳了吗"单列 → 每节点带日期、现状标截至时刻；趋势标"判断" → 锚在指标清单（Indicators & Signposts）。
- 分派：事态跟踪（Recommended）；scout ×1 + analyst ×1 + critic ×1；topic = 时间线主体 + 现状评估。

## lens 索引与题型默认集（HITL1 的选择面）

全文 = 研究手册里的 `research_pack_root` 变量的值 + `/content/lenses/<id>.md`（按需 read，不预载）；本表只做选择索引。lens 是证据面，不是角色/persona，也不决定报告骨架（骨架归方法预设）。
**边界提醒**：`protocol.json` 的 `source_scope.families`（来源族，含 `web` / `local`）**不是** `content/lenses/*.md` 透镜——`web` 与 `local` 没有对应的透镜文件，按需读取透镜只允许从下表 8 枚内置 id 选择。

| id | 面 |
|---|---|
| `official` | 官方口径 |
| `quant` | 数字与口径 |
| `practitioner` | 一线实践 |
| `adversarial` | 反例与证伪 |
| `structural` | 结构与格局 |
| `historical` | 时间与演化 |
| `regulatory` | 监管与合规 |
| `academic` | 学术与方法 |

**题型默认集（选择起点；默认 2、上限 4；P1 可单 `official` 的已记录例外）**：

| 题型 | 默认 lens | 何时加面 |
|---|---|---|
| P1 单点事实/状态 | `official` | 状态/是否判定 → `+adversarial` |
| P2 数据表/价目 | `official` + `quant` | must_answer 含真实账单/总成本 → `+practitioner` |
| P3 领域全景 | `structural` + `official` + `practitioner` | 受监管 → `+regulatory`（≤4） |
| P4 断言验证 | `adversarial` + `official` | 含数字 → `+quant`；科学主张 → `+academic` |
| P5 多维对比 | `quant` + `practitioner` + `structural` | 受监管 → `+regulatory`（≤4） |
| P6 尽调/评估 | `official` + `quant` + `adversarial` | 受监管 → `+regulatory`（≤4） |
| P7 方法/方案 | `practitioner` + `academic` | 硬合规约束 → `+regulatory` |
| P8 事态/时间线 | `historical` + `official` + `practitioner` | 数字趋势 → `+quant` |



- **立项必记**：无论是否命中模式，均在 `drt_<slug>/journal.md` 立项行写 `判型命中=P<#>` 或 `判型未命中：<题面特征一句话>；兜底=<三分法哪类/怎么派>`（不改本库文件）。
- **离线收割、晋升/淘汰门槛、一模式一文件触发（>12 条或 >500 行）与修订记录**：维护者按需读取同目录下 `references/growth-protocol.md`。
