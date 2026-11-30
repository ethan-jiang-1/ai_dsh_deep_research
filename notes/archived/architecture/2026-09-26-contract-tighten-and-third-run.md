# Agent Note: 第三场 run（快速事实核查）+ 证据契约收紧的首个执行场检验

Status: implemented
Archived: 2026-09-27

来源：用户 2026-09-26 拍板组合「一A + 二A + 三A」——①证据契约四条全收；②契约落地后跑第三型
（快速事实核查，HITL1 三型里唯一未实战的一型，兼验最薄路径）；③scout 方法论等三场数据齐再定。
本 Note 记录前两件的交付与检验结论（第③件的建议见文末，提交用户拍板）。

## Decision

### 一、证据契约收紧（判据正本 = 研究手册 §证据文件契约，analyst skill 同步）

四条全收，依据两场旧契约 run 的审计实测（16 张卡 `source_url` 未真抓、约四分之一摘录非逐字，
成因是契约没写清"摘录行里能放什么"）：

1. 引文行只放原文（标签/URL/`（同上…）`/`旁证｜…`/`说明：…` 不进 `>` 行）；
2. 多段摘录逐段逐字，段间省略统一标记 `[…]`，不拼接不连续句子；
3. 表格按单元格摘录，每格一行，不整行/跨行合并；
4. `source_url` 必须被 `web_fetch` 成功取回（搜索结果里出现过不算）。

手册「机械强度诚实记账」节同步改为与工具实现一致（抓取强度 + web-only 语料覆盖率分档），
防文档与工具漂移。验证：L0 全绿（种子同步 + 56 tests）、L1 真挂载 ALL PASS、
L4-lite 真模型 ALL PASS（模型可见文本变更的面选择表三道全过）。

### 二、第三场 run：`drt_deepseek-api-pricing`（quick_factual，最薄路径）

- **题面**（用户两方向域内的窄事实题，兼闭 run 1 留下的定价缺口）：DeepSeek 官方 API 当前
  各模型价格表——逐字取自官方定价页、双币种并列、每数字带出处与抓取时间。HITL1 三问均取
  推荐项（快速事实核查 / 快答价格表+来源脚注 / 当前价+中文），HITL2 按现稿定稿；
  两个交互点均代理模拟（用户不在场，已按仓规在 bundle 显式声明）。
- **交付**：`final.md` 112 行（双币种价格表 + 缓存计费 + 免费额度 + 官方冲突并置）+
  `final/v1.md` 版本记账；14 张证据卡；`present` 已声明；判据④ 实测通过（新会话纯凭 bundle
  答出问题/类型/口径/状态/缺口，还发现 `final/v1.md` 一处过期状态字段——已按手册
  "版本记账对齐"授权修正）。

### 三、新契约首个执行场的合规检验（本条目的核心目的）

三场对照（同一条审计、同一套判据，唯一变量 = 契约）：

| 指标 | run 1 claim_verification<br>（旧契约） | run 2 exploratory_map<br>（旧契约） | **run 3 quick_factual<br>（新契约）** |
|---|---|---|---|
| `source_url` 未真抓取 | **5** | **11** | **0** |
| URL 溯源（web 事件命中） | 82/93（88%） | 77/88（88%） | **111/111（100%）** |
| 摘录逐字率（web-only 语料，≥0.95） | 256/443（58%） | 113/364（31%） | **127/144（88%）** |
| 摘录非逐字（<0.6，MAJOR） | 62 | 157 | **2** |
| CRITICAL | 0 | 0 | 0 |
| final 溯源链 | 118/118 | 128/128 | 45/45 |

格式合规抽查（抽 `t1-deepseek-api-docs-pricing-zh`）：表格**逐格引**（"模型 / deepseek-flash(1) /
deepseek-v4-pro / 模型版本 …"每格一行）——第 3 条被遵守；引文行内标注（`（同上…）`/`旁证｜`/
`说明：`）**零残留**——第 1 条被遵守；`[…]` 标记 0 处使用（卡片以"每片段独立一行"实现逐段逐字，
未触发省略场景）。残留：2 条转写不符均为页内交叉引用行（覆盖率 0.00 / 0.50），15 条复合多为
带链接的表格格——量级上从"系统性"降为"零星"。

**结论：契约收紧对 agent 行为有直接、可测量的改善**——未抓取 source_url 清零、非逐字率从约
25% 降到 1.4%。且这些改善是行为性的（agent 照新契约写卡），不是工具放宽造成的。

### 四、最薄路径的环路观察（如实记档，两条）

1. **quick_factual 不组队 → 没有 critic → 没有 review.md**：HITL1 推荐即"单点查证、不组队"，
   lead 自任取证+复核。这是薄路径的合理形态（手册也预留"快速事实核查型可能天然单源"），但
   **"readiness PASS"变成 lead 自检**——与"审计自证"同构的弱面。本场靠 `evidence-audit` 机械
   审计 + 判据④ 兜底（两者都绿）。**待定**：quick_factual 是否配一个轻量 critic（单条 review.md，
   只查数字转写与出处）——留给下一场真人档或用户拍板。
2. lead 的日期漂移依旧（写 2026-10-05，系统日期 2026-09-26），不改写交付物，如实记档。

## Alternatives considered

- **给 quick_factual 强制组 critic**：本轮否决——薄路径的价值就在"不装轮子"；先观察机械审计
  是否足够（本场结论：足够，0 CRITICAL + 2 MAJOR 零星），证据不足时不加编制。
- **把三场 run bundle 入库当检验证据**：否决——运行区契约是盘上（D17），证据数字记进本 Note。
- **顺手改 scout 方法论**：否决——用户拍板"等三场数据"，本轮只出建议不擅改 preset。

## Verification

- L0：`node scripts/verify.mjs` 全绿（31 门禁）；`pnpm test` 56/56；
- L1 真挂载：`DSH_SMOKE_REAL=1 node scripts/preset-smoke.mjs` **ALL PASS**（4 preset）；
- L4-lite 真模型：`node scripts/l4-lite-smoke.mjs` **ALL PASS**（四角色 + scout web_search）；
- 第三场审计：`node scripts/evidence-audit.mjs research-workspace/drt_deepseek-api-pricing`
  （source env 后）→ 14 份证据 · URL 111/111 · source_url 真抓过 14（未抓 0）· 摘录 127/144 ·
  final 链 45/45 · CRITICAL 0；
- 判据④：新 lead 会话只凭 bundle 答出四问 + 发现 v1.md 过期状态字段。

## Consequences

- 三个已交付 bundle 在 `research-workspace/`（运行区）：`drt_cn-llm-deep-research`（claim_verification）·
  `drt_cn-llm-infra`（exploratory_map）· `drt_deepseek-api-pricing`（quick_factual）——
  **HITL1 三型全部实战过**。
- run 通道在 3081（契约收紧后重建的 profile，托管后台任务持有）。
- 环路侧本轮又修了 `hitl-answer.mjs` 三处（测试须知弹窗容器是 `_dialog_` 不是 `_mask_`；
  click 超时被静默吞掉；`text=/Recommended/` 误命中 assistant 推理文本）——三处都是真跑才暴露，
  各带复现与修法，见对应 commit。

## 第四场 run：两个新行为的执行验证（用户验收前的自验，2026-09-26）

用户要求"先帮我验收、打磨得差不多了再体验"。两处拍板改动（轻量 critic / scout 检索器对账）当时
**零执行记录**，故先各做一次行为验证，绿了才递给用户。

**(a) scout 检索器对账——定向真模型探针：通过。** 一个 scout 会话的小型方向侦察（4 条 lead）：
每条 lead 都带 `- **检索器**:` 行；`单检索器——待破` 用了 3 次且每次带精确理由（"这条 lead 的
真实度完全押在 The Information / FT 的匿名信源上"）；还**主动**加了"检索器对账小结"（检索器路径 ×
方向的覆盖矩阵，给主编判断覆盖面），并如实披露检索器盲区（HF 抓取失败 → 只能 B 级转引）——
"没找到"是"这个检索器看不见"，正是这条纪律的设计目标。

**(b) 轻量 critic——第四场 quick_factual run（`drt_qwen-dashscope-pricing`）：通过且超预期。**
题面 = 阿里云百炼 Qwen API 当前价格表（闭 run 1 留下的"Qwen token 单价未取得"缺口）。lead 组出了
**轻量 critic**（spawn 描述即"对抗核查：价格数字转写与出处链"），critic 跑了 **5 轮**：抓出 2 个
CRITICAL（数据完整性 / 出处链）+ 4 个 MAJOR 全部修复并逐格复核（含亲抓 spill 文件比对），还挖出
一个"读法陷阱"（卡片内部约定会把读者引向另一个数）并从根上消掉；五项专项终检（单位/地域/阶档/
缓存口径/时效）全过，readiness PASS。交付：final.md 263 行 + final/v1.md（K1–K15）+ 10 张证据卡；
判据④ 通过（新会话纯凭 bundle 答出四问，并正确读出代理模拟声明）。

**审计对照（四场，同一判据）**：source_url 未真抓取 = 5 / 11 / **0** / **0**（新契约两场连续清零）；
CRITICAL 四场均 0；摘录逐字率 run 3 **137/144**、run 4 **215/266**。

**(c) 验证中暴露并当场修掉的三处**：
1. **critic 修复轮与摘录契约打架**（真发现）：critic 要求卡片补"读法说明"，analyst 把说明写进了
   `>` 引文行——一次引入十余条契约违规（第 1 条）。已在 critic skill 轻量模式里写明"你要求卡片
   补充的说明，落点必须写明：解读节或引文块外，不进 `>` 行"（含教训原文）。
2. **audit 的 normalize 不剥 markdown 转义**：卡片把 `<` 转义成 `\<`（防被当 HTML 标签）而来源页
   无转义 → 33+ 条逐字摘录整条失配。normalize 现剥反斜杠（run 4 摘录 197/266 → 215/266）。
3. run 4 残留 30 条"不符"的构成如实记档：约半数是上述 (c1) 的注解进引文（已修 skill，下一场生效）；
   另有数条引自 **spill 截断件**的尾部（日志语料按构造缺席——审计已知限制）。

## scout 方法论与轻量 critic（第③件——用户已拍板：A + 配轻量 critic，2026-09-26 实施）

用户选了 **A（检索器对账节）+ 给 quick_factual 配轻量 critic**。实施落点（全部 preset 内容，
模型可见）：

- **scout `lead-mapping`**：新增"检索器对账"节——每条 lead 标注经由哪个检索器/来源域可达、
  单一可达标 `单检索器——待破`、跨检索器方向优先推荐；`leads.md` 模板加 `- 检索器:` 字段；
- **lead `team-assembly`**：quick_factual 行从"不组队"改为"subagent 单点查证 + **轻量 critic ×1**
  （草稿成型后进场，单条 review.md，只查数字转写与出处链）"——并写明理由：主编自检与
  "审计自证"同构，查不出自己没看见的错；
- **critic `adversarial-review`**：新增"轻量模式（quick_factual 薄路径）"节——两条线（数字逐字对、
  出处链），不做完整反例狩猎（研究手册已豁免天然单源），但两条底线不降：单源数字未标
  `单源——待破` 仍报、source_url 未真实抓取仍报；readiness 判据不降。

验证：overlay 重渲染（280 行）+ L0 全绿（56 tests）+ **L1 真挂载连跑三次全绿** + **L4-lite
真模型 ALL PASS**（四角色 + scout web_search）。三处均为本轮第三场 run 实测暴露的证据驱动。

## scout 方法论建议（原提案，留档）

三场数据齐了。关键事实：run 1 最硬的发现是"**仅换检索器动 14–21 个百分点**"——检索器（而非
模型国别）是深度研究能力的主导变量；而本轮审计又显示摘录保真与 source_url 抓取纪律对 agent
行为有直接约束力。建议方向（供选）：

- **A（推荐）**：scout 的 `lead-mapping` skill 增加一节"检索器对账"——候选方向须标注"该结论
  依赖哪个检索器/来源域"，跨检索器的结论优先；不新增角色、不加门禁（改动小，直击主导变量）；
- **B**：只把"检索器主导"作为一条 finding 记档，不动 preset（等更多 run 证据）；
- **C**：更大动作——scout 输出加"检索器覆盖矩阵"字段（结构性改动，触发 L1+L4-lite）。
