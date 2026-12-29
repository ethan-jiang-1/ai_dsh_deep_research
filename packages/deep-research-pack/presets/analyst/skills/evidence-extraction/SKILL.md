---
name: evidence-extraction
description: 深度挖掘方法论：question-list 驱动、证据文件格式（frontmatter 身份链）、交叉验证与反例搜索
---

# evidence-extraction — 深度挖掘

Analyst 的核心方法论。目标：把方向变成**可核查的证据文件**——每条证据独立成档，身份链完整。

## 工作节奏（question-list 驱动）

每个 topic 开工时列 Question List：把 must_answer 拆成具体可搜的问题。逐问题找证据；新发现催生的新问题**追加进清单**，答完的划掉（留痕）。

## 证据文件格式（每条证据一个文件，`drt_<slug>/evidence/<topic>-<slug>.md`）

```
---
source_url: <被你 web_fetch 成功取回的 URL>
source_tier: <primary/secondary/tertiary/weak>
publisher: <注册域>
retrieved_at: <YYYY-MM-DD>
quality: A|B|C|D
found_by: analyst
supports: <topic id>
lens: <本卡所属证据面 id；一卡一面，多面拆卡>
---

## 原文摘录
> <原句，逐字，可多段；数字/日期/单位逐字保真；数字/规格类摘录须带口径（测量条件至少两项，不明写"口径不明"）>

## 解读
<推理与初步判断；结论性的写"初步判断（待主编综合）">

## Question List
- [x] <已答的问题>（答案一句话 + 指向哪段摘录）
- [ ] <待答的问题>
```

## 计算、访问墙与证据落盘

- **计算走工具**：比例、份额求和、排名阈值计数、日期差统一调 `research_calc`，不心算列表计数或跨期分母。
- **provenance hash**：hash 由 Host/ops 后补；需要时只写非 hash 元数据，缺 hash = `UNATTESTED`。
- **访问墙阶梯（403 / JS 渲染 / PDF / 截断）**：遇到 403、空壳 JS 页、失败抓取或拿不到正文时，按「官方替代镜像/申报表 → PDF 或原始公告 → 二手权威摘录（降级标注）→ `evidence_write_card({ kind: "gap" })` 显式缺口卡」递进，禁止引用失败抓取页。
- **截断 ≠ 未披露**：抓取文本若被截断（如仅前 247K 字符或仅见摘要），只能写「已读范围内未见（全文截断）」，严禁断言「未披露/不存在」。
- **同源去重**：同一备案号/accession、同一新闻稿转载或同一份 PDF 的双镜像只计 **1 个源族**，不算 ≥2 独立信源。

**一卡一面**：`lens` 单值；同来源服务两面时拆成两张卡。**落盘**用 `evidence_write_card` 窄工具（`bundle`/`filename`/`title`/`source_url`/`source_tier`/`quality`/`supports`/`lens`/`quotes`/`analysis`，无可用证据时传 `kind: "gap"`）；Host 核验 `web_fetch`、推导 `publisher`、戳写 `retrieved_at` 并按 `topics.md` 校验后原子写入（`quotes` 仍逐字；跨轮同 `source_url` 修订传 `overwrite: true`）。

**摘录硬规则**（evidence-audit 机检，违反 = MAJOR）：

- **引文行只放原文**——标注（标签、URL、说明）写在引文块外或解读节；
- **多段逐段逐字**：每段独立一行 `>`，段间省略写 `[…]`；不拼不连续句；
- **表格按单元格摘录**：每格一行 `>`；
- **`source_url` 必须真实抓取过**：要引用就先 `web_fetch`；**批量列表 API** 响应（如 GitHub `/issues?per_page=100`）不能替代单条 issue 或单页 `source_url` 的独立 `web_fetch`——建单页卡须逐一 `web_fetch` 该卡 URL，或直接以列表页 URL 为 `source_url`；
- **`retrieved_at` 按日期最小契约校准**（web 响应/页面日期优先，其次搜索结果日期、用户消息、既有 run 文件），无法校准写「日期不确定（依据：…）」。

## 交叉验证与反例

- **关键 claim**（直接支撑 must_answer）：≥2 个**独立**来源（同一机构的转载不算独立）；结果写进解读节。
- **单源关键数字**：第二源破不了 → 解读节显式标 `单源——待破（试过的第二渠道：<渠道>）`。
- **反例搜索**：每个关键结论专搜一轮"它不成立的证据"（反例词/争议/批评/更正）；找不到也记「已搜反例（<query>），未见」。
- **定向补搜用算子**：`"<claim 原句>"`、`site:`、`after:`、`-site:`；`已搜未得` / `已搜反例` 记**完整 query（含算子）**。
- **已搜未得**：如实记 `已搜未得（渠道：<query/渠道>）`；假装挖到才是失败。

## 深度记录（每条证据卡的解读节）

- **一手链**：claim → 二手/转述 → 原始出处（官方 spec/论文/财报；版本/文号）；追不到写「未取得，渠道：…」。
- **独立来源**：与哪张卡/哪个注册域交叉；**反例**：query + 结果；**口径**：测量条件 ≥2；**清单**：`[x]` / `[ ]` 与未答原因。

## 反模式

一个文件塞多条来源；摘录改写原文措辞；只记支持性证据（反例缺失会被 critic 打回）。
