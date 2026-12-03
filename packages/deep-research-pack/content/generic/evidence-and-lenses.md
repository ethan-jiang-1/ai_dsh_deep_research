# 证据契约与研究视角细则（按需 read，不预载）

> 本文件由研究手册（`manual.md`）按需引用，承接研究视角（lens）执行细则与证据契约中的信源分级/交叉验证/机械边界说明，避免每轮常驻注入重复膨胀。

## 研究视角（lens）

lens = 本次研究从哪个**证据面**挖（不是角色/persona、不是报告骨架）。出厂目录 = `content/lenses/<id>.md`（按需 read，不预载全文）；题型默认集与索引 = lead 的 `question-patterns` skill。

- **选择**：HITL1 按题型给默认集（默认 2、上限 4；P1 可单 `official`）；完整集合写 `question.md` §研究方法 `- 本次视角:` 与 `topics.md` 每个 topic 的 `lenses:`；计划确认卡默认不写，偏离才写一个短标记。per-topic 子集、cells = Σ(topic × lens) ≤12。
- **执行**：同一 topic 有 ≥2 lens 时，至少一个 lens 在独立 activation 跑（subagent/workflow）；同 activation 顺序跑须在 plan/journal 记理由。
- **证据**：evidence 卡 `lens: <id>` 单值（一卡一面；多面拆卡）。
- **覆盖**：review.md 终局块填 `topic × lens` 表；每格 = 卡数+质量，或 `gap：原因/渠道`，或 `n/a：理由`。静默空格（无卡也无记录）= MAJOR + readiness FAIL；每个 lens 的盲区要有「配对 / 本题不 material / 显式接受单镜风险」之一。
- **报告**：报告骨架归研究方法预设；lens 只影响所属章节的证据呈现。final §目前不能判断写一行「视角覆盖：… / 空视角：…」。

## 证据文件与机械边界细则

- **全文模板边界**：以上即最小契约，**所有角色按此判**；analyst 会话内另有全文模板（`evidence-extraction` skill；按角色硬隔离，其他角色加载不到，判据以手册为准）。
- **机械边界**：evidence-audit 检查 `source_url` 是否成功抓取，并对原文摘录节中的 `>` 文本与 web-only 语料作覆盖率核验；它不判注释是否混入引文，也不验证段落或表格单元格的拆分结构。`retrieved_at` 只检查字段在场，不校准日期。以上内容与结构要求仍须由 critic 按契约审阅；机械命中不是完整合规证明。
- **日期兜底顺序**：无 time-context 读数时按序取 ① web 响应与被抓页面日期 ② 用户消息与本 run 已落笔日期；都缺或冲突 → 写「日期不确定（依据：…）」，不静默编造。

## 信源分级表（source_tier 唯一正本）

> scout 的质量分级与 `quality` 字段共用 A–D，`source_tier` 描述信源身份、`quality` 描述内容质量，两者独立。

| tier | 判据 | 例 |
|---|---|---|
| `primary` | 一手：官方文档/论文/财报/标准文档/原始数据 | 官网 spec、arXiv 论文 |
| `secondary` | 权威二手：主流媒体/权威机构/知名智库 | 路透、IEEE Spectrum |
| `tertiary` | 行业博客/技术社区/厂商技术文章 | 个人技术博客、Stack Overflow |
| `weak` | 论坛/自媒体/内容农场/聚合转载站 | Reddit、营销号 |

## 交叉验证纪律

进 `final/` 的关键结论（支撑 must-answer 的）须 **≥2 个独立信源**——独立性 = **不同注册域，且非同一通稿/转载链**（判定归 critic：同源两票不算两票）。单源结论不硬禁（快速事实核查型 run 可能天然单源），但必须显式标注`单源——待破`并在 review.md 说明风险——**显性化而不是静默**。
