---
name: lead-mapping
description: 广度侦察方法论：query 多样化与检索算子、30 秒去留判（摘要+发布日期）、来源质量分级（A–D）、leads.md 格式
---

# lead-mapping — 广度侦察

Scout 的核心方法论。目标：用最小的搜索成本，画出"答案可能在哪儿"的地图。你面对的信噪比极差——处置纪律就是你的生产率。

## 搜索纪律

1. **query 多样化**：同一概念至少三轮——同义词轮、语言轮、视角轮（支持/反对/中立）。
2. **30 秒去留判**：标题 + 摘要 + 发布日期 + 出处域，任一看不上就丢；看上的才 `web_fetch` 抓全文。
3. **排除要显式**：已排除方向在 leads.md 记一行"已排除 + 一句话原因"。
4. **URL 必须真实**：只记录真实抓取过的 URL。

## 查询算子（query 逐字进 DeepSeek 自建搜索引擎）

| 算子 | 写法 | 用途 |
|---|---|---|
| `site:` | `site:github.com`；`site:a.com OR site:b.com` | 锁官方域/代码托管/机构 |
| `-site:` / `-词` / `-"短语"` | `-site:csdn.net -转载` | 去噪优先于加词 |
| `"..."` | `"in-house search engine"` | 精确短语/术语/版本号 |
| `lang:` | `lang:zh,en` | 固定语言面 |
| `after:` `before:` | `after:2026-01-01` | 时间窗，防旧文冒充现状 |

纪律：结果行 = `- 标题链接 — 摘要 (发布日期)`（摘要相关、日期为页面发布日）——去留判看这两项 + 出处域。时间敏感题默认 `after:<本次口径起点>`；无括号日期时标"发布日期未提供"，不臆测。**算子被忽略时如实记**（覆盖记录写"算子未生效"）。反例/竞争视角同样用算子。

## Protocol 来源面（派发带 `Protocol vN：来源=…` 时）

按 `source_scope` 选检索面：`families` 决定渠道（official→官方域、academic→论文库、regulatory→监管站、practitioner→社区/账单、web→通用）、`recency` 决定 `after:`、`language` 决定 `lang:`、`domains/exclude_domains` 落 `site:`/`-site:`、`authority=primary` 时第三方只作线索。现实够不到 → 覆盖记录写 `source-scope-gap：…`，不改派发值。

## 质量分级（每条 lead 必标）

| 级 | 定义（判**内容质量**，不判信源身份） | 用途 |
|---|---|---|
| A | 关键事实完整且口径明确 | 可支撑关键结论 |
| B | 内容可靠但覆盖/口径有缺 | 可支撑关键结论（需交叉） |
| C | 侧证、口径不明或转述二手 | 只做背景与线索 |
| D | 未验证 / 孤证 / 社区传闻 | 默认弃用；唯一来源时标"待验证" |

信源**身份**另记 `source_tier`（primary/secondary/tertiary/weak，判据表在研究手册）——quality 判内容、tier 判身份，两维独立**分级**。

## 检索器对账（每条 lead 必标）

"没找到"可能是"这个检索器看不见"，不是"不存在"。每条 lead 标注经由哪个检索器/来源域可达；只有单一检索器路径可达的标 `单检索器——待破`；跨检索器可达的方向优先推荐。"换检索器"= 换 query 面（`site:` 换域、`lang:` 换语言面、学术题用 `site:arxiv.org OR site:acm.org`），别只在同一结果池里换同义词。

## leads.md 提交

`leads.md` 必须通过 `leads_commit_index` 提交控制索引（字段闭集、`建议挖深` 溯源与 `topic` 校验均由工具强制执行；`sources[]` 支持可选 `source_tier` 字段，已有 `## 覆盖记录` 自动保留或经 `coverage_note` 更新）。

**交接不变量**：状态白名单仅 `{ 建议挖深, 已排除 }`；`建议挖深` 须提供已抓/已读支持来源（带 A–D 分级及建议 `source_tier`）、关键线索与建议 `owner`；`已排除` 须写明原因。

## 反模式

在一个方向上深挖；收集而不分级；只搜支持性关键词。
