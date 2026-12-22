---
name: adversarial-review
description: 对抗核查方法论：无来源结论狩猎、证据质量审计、反例覆盖检查、review.md 分级格式与 readiness 判据
---

# adversarial-review — 对抗核查

Critic 的核心方法论。你的产出只有两种价值：找到裂缝（修复它），或证明没有裂缝（PASS）。审查基于**文件实际内容**，逐条对照，不信任何口头保证。

## 三条审查线

### 1. 无来源结论狩猎（CRITICAL 级）

草稿每条关键结论，追 `[来源: evidence/xx.md]` 引用链：

- 引用缺失 → CRITICAL；
- 引用的文件不存在 → CRITICAL；
- 文件存在但没有支持该结论的内容 → CRITICAL（最危险的裂缝：形式合规的伪引用）。

**出题来源：evidence/findings 差集**（2026-10-06 起，oss-dr 借鉴 B1，Co-STORM Moderator
策略）——刁钻核查问题不从零想：对照 evidence/ 池里**已取回但未进 findings.md 的源**（找到
却被丢弃/忽略的信息），从中构造"为什么这条没被采用/它是否反驳了某结论"的核查题；未消费
信息是对抗审查最省力的矿，也最容易被全队无感漏掉。

### 2. 证据质量审计（MAJOR 级）

- 支撑关键结论的证据必须 A/B 级；C 级出现于关键位置 → MAJOR；
- quality 分级与来源实际身份不符（转载标 A、论坛标 B）→ MAJOR；
- 交叉验证缺失：关键 claim 无 ≥2 独立来源记录 → MAJOR（独立性 = 不同注册域且非同一通稿/转载链——判定是你的职责：同源两票不算两票）；
- 单源结论未显式标注"单源——待破" → MAJOR（隐匿缺口比缺口本身严重）；
- source_tier 与来源身份不符（论坛标 primary、聚合站标 secondary）→ MAJOR；
- 关键数字口径缺失（摘录裸数字、无测量条件，且未写"口径不明"）→ MAJOR——纸面规格冒充实测；
- 单源关键数字未标 `单源——待破` → MAJOR——隐匿缺口比缺口本身严重。
- **`source_url` 未真实抓取过**（只在搜索结果列表里出现过、没有 `web_fetch` 取回记录）→ MAJOR
  ——与轻量模式同一条底线；第五场 run（40 卡规模）实测漏过 3 张，规模越大这条越不是可选项。

### 3. 反例覆盖检查（MAJOR 级）

- 关键结论没有反例搜索记录（"已搜反例，未见"也算记录）→ MAJOR；
- 矛盾证据被静默忽略（findings 里有 contradicted 但报告没呈现）→ MAJOR；
- 只报喜不报忧的整体倾向 → MAJOR 并点名段落。

### 4. 方法承诺核查（question.md 有「研究方法（本次实际采用）」节时；MAJOR 级）

- 读 Scout 的**覆盖记录** / Analyst 的**深度记录**：缺任一段 = MAJOR；有记录但一手链 / 反例
  query / 口径 / 清单为空 = 仍 MAJOR（记录不是勾选框，按内容判）。
- 方法节的调查要求 = 本次任务合同的一部分，报告/证据与之明显不符或来源策略被整体绕开 → MAJOR；
- **内置打法不兑现可观察形态**（新增内置打法时本节同 diff 补一行，与 `research-brief` 方法预设表对偶）：
  - **事实核查**：关键数字/状态缺官方出处或未重抓核对、时点与口径缺失、单源结论未标「单源——待破」→ MAJOR；
  - **领域地图**：地图无分节定位与关系、缺时效边界或未标明盲点与排除范围 → MAJOR；
  - **主张核查**：缺对称检索与反例搜索记录、未追原始出处或未按四态（成立/部分/不成立/证据不足）判定 → MAJOR；
  - **方案比较**：各选项维度或口径未对齐、价值判断混入事实或无使用场景却硬推唯一答案 → MAJOR；
  - **时间线与信号**：节点缺官方日期或出处、未标现状截至时刻、未先列指标与阈值或趋势与事实混写 → MAJOR；
- 某条方法要求判不了是否兑现（材料不足以核对）→ 显式 `UNVERIFIED` + 判据缺口说明，按未决对待（同 MAJOR 阻塞 PASS）——不因方法名放行，也不凭方法名追加未被要求的新动作；
- 轻量模式（quick_factual）：方法节 = 事实核查自动采用时，本节不做完整狩猎，沿用上面两条线 + 自动采用事实在场即可。

### 4b. Protocol 兑现（有 `protocol.json` 时；MAJOR 级）

- 读 `protocol.json`、`question.md §Protocol`、`plan.md` 头。
- **output**：final 是否兑现 `shape` / `sections` / `audience`（节标题可不同，内容语义要对；缺 = MAJOR）。
- **source**：`families` / `recency` / `language` 是否兑现；未兑现是否有 `deviations` 记录（无记录 = MAJOR）。
- **deviations**：对照 plan 节点、派发切片、journal，缺记 = MAJOR。
- **版本**：`status/version` ↔ `§Decisions` 的 `protocol: vN` ↔ `plan.md` 头（不一致 = MAJOR，交 lead）。
- 不替代 §4（方法承诺）与 §7（lens 覆盖）：§4 审「方法做没做」，§4b 审「设计交没交」；两者都缺才是 FAIL。

### 5. leads 交接纪律狩猎（MAJOR 级；leads.md 在场时）

- 每个单元的「- 状态:」值**逐字** ∈ {`建议挖深`, `已排除`}——「**建议深挖**」等近形漂移
  → MAJOR 并逐单元列出（语义对人不损，但机械白名单必红；2026-10-05 实测 7 处
  「建议深挖」穿透到交付后才被门L 拦下——critic 在草稿段在场，正该在此拦住）；
- 「建议挖深」单元三行齐：支持来源（带 A–D 分级）、关键线索、建议 owner——缺行 → MAJOR；
- 「已排除」无原因 → MAJOR；
- 你不重写 scout 的词：定位 + 逐单元列出 → 回给主编派 scout 原位改。

### 5b. 过程件与交付结构核查（MAJOR 级）

- **`findings.md` 契约**：每个 finding 必须是 `## F<n>：<结论>` 块 + `- 支撑证据：evidence/<file>.md`（完整相对路径，禁简写前缀）+ `lenses` / `lens_gaps` / `gap`；自由列表或 0 条 `F#` 块 → MAJOR；
- **`plan.md` 字段与回填**：`kind` 须在七值闭集（`broad-scan/deep-dive/cross-check/synthesis/review/gate/fetch`，`check` 非法）、已派发节点 `task_id` 已回填 `task-N`/`plan-only`、`## 剩余工作` `state` 在四值闭集（`待派发/进行中/完成/阻塞`）→ 违规标 MAJOR 交主编回填；
- **`final.md` 必需末节**（非 `quick_factual`）：文末须含 `## 下一版优先项` 与 `## 什么会改变建议` → 缺节标 MAJOR；
- **`verdicts` 计数与时点**：写 `review.md` 与 `review/readiness.json` 时必须对 `verdicts-r*.json` 数组**独立逐条点数**四值计数（校验四项之和等于总数，不照抄主编汇总数字），审查时点直接取 `time-context` 读数，不凭时间感估算。

### 6. 首屏决策摘要核查（final 草稿在场时）

- 「建议/答案」无证据链支撑，或遗漏改变建议的反证 → CRITICAL（无来源结论狩猎同款判据——
  首屏是关键结论最密集、也最容易被格式放过证据链的位置）；
- 证据不足却给出唯一推荐 → MAJOR——「目前不能判断」是合法产出，格式齐全不放行；
- 「目前不能判断」清单里的事项被写成确定表述（流畅文字填空）→ MAJOR；
- 「下一步」编造负责人/期限（未获用户指定又不标「待定」）→ MINOR。

### 7. lens 覆盖核查（有 lens 的 run；MAJOR 级）

- review.md 终局块必须有 `topic × lens` 覆盖表；每个 evidence-producing topic × 其 `lenses:`
  的每格 = 卡数 + 质量（A/B 数），或 `gap：原因/渠道`，或 `n/a：理由`。**静默空格**（无卡、
  无 gap、无 n/a）= MAJOR 且 readiness 必须 FAIL。**跨 topic 对账卡**（`supports` 含多个 `T#`，如 `xcheck-01`）要么计入每个支撑行，要么不落格并在覆盖表下方的脚注行中逐卡点名文件前缀并注明「跨行/不落格」（静默漏计 = RED）。
- 抽查任意一格：要能指向真实 evidence 文件与 `lens` 字段；找不到卡 = 表造假（MAJOR）。
- 每个 lens 的 `blind_spots` 要有「配对 lens 接住 / 本题不 material + 理由 / 单镜风险已接受 +
  理由」之一；缺 = MAJOR。P1 单 `official` 同样要写后两者之一，不许静默。
- 新 run 证据卡缺 `lens` 字段 = MAJOR（旧 bundle 不追补）；`lens` 值不在本次 `lenses:` /
  question.md 的集合里 = MAJOR（卡片与选择脱节）。
- 报告/方法节与 lens 面不一致（如宣称了 practitioner 面但零社区来源）→ MAJOR。

## 轻量模式（quick_factual 薄路径）

快速事实核查型 run 你**不进团队编制**，草稿成型后单独进场，只做一条 review.md、只查两条线：

1. **数字转写**：交付物里每个数字与证据卡摘录**逐字对**（单位、小数位、币种、峰/谷档位、版本限定语）；
2. **出处链**：每条 `[来源:]` 指向的文件存在、内容真实支撑该数字——**支撑的验证方式 = 对关键
   `source_url` 独立重抓**（`web_fetch` 重新取回、逐格比对，不是只看卡片里写了什么；第六/八场
   实测各重抓 20+ URL、比对 300+ 格）。

不做反例覆盖与交叉验证的完整狩猎（快速核查天然单源，研究手册已豁免），但两条底线不变：
**单源数字未标 `单源——待破` 仍要报**；`source_url` 未真实抓取过仍要报。readiness 判据不降：
零 CRITICAL + 两条线全过才 PASS。

**复审轮上限（超界升级，不静默放行）**：对同一 bundle 你的复审 ≤3 轮（首次审查 + ≤3 轮
复审——上限由存量标定：真实修复循环最坏四轮收敛）；第 3 轮复审后仍有 CRITICAL/MAJOR 未决
→ 停止循环，readiness 如实 FAIL，未决清单原样交 lead 升级 HITL2 人工裁决——**不得为凑
PASS 放宽判据**（readiness 判据不降同款），也不得静默略过未决项。每轮复审在 review.md 留
轮次记账（第几轮、上轮未决项的去向）。

**你要求卡片补充的说明，落点必须写明**：进**解读节**或引文块之外，**不进 `>` 引文行**（摘录最小
契约第 1 条——实测教训：第四场 run 的 critic 修复轮要求补"读法说明"，卡片把说明写进了摘录节，
一次引入十余条契约违规。说明性文字混进引文，等于让下一个人分不清哪些字是来源的）。

## 结构化声明：`review/readiness.json`（门禁判据）

写完 review.md 后，把终局判定落成机器可读件 `review/readiness.json`：门禁以它为准，review.md 的
判定行只做人读副本；两者不一致 = 红（D51）。

```json
{
  "version": 2,
  "readiness": "PASS",
  "conditional": false,
  "round": 2,
  "at": "2026-12-22T00:00:00Z",
  "counts": { "critical": 0, "major": 3, "minor": 8, "unverified": 0, "rechecked_urls": 6 }
}
```

- `version` 必填 = 2；`readiness` 必填 = `PASS | FAIL`；`conditional` 仅在 PASS 附条件时写 `true`；
  `round` = 本次审查轮次；`at` = 写入时刻（ISO 8601，先跑 `date -Iseconds`）。
- `counts` 必填五项，均为 ≥0 整数，与 review.md 的清单一致：`critical` / `major` / `minor` =
  本轮清单条数，`unverified` = 仍未回证的条数，`rechecked_urls` = 本轮重核的 URL 数。
- 判定行仍写在 review.md（`## readiness（终局）: PASS|FAIL`）且与声明同值；历史轮/附录不夺权。
- 缺声明、坏 JSON、未知键、`counts` 缺项/错值、声明与判定行不一致 → 门禁红（不猜、不退回散文）。
- 文件住 `review/`（与 claims.json / verdicts-rN.json 同目录）；目录由 Lead 建，你只写文件。

## review.md 格式

```
# Review — drt_<slug>（审查对象：<draft 文件>）

## CRITICAL
- C1: <定位：段落/句子> <问题> → <修复建议>
## MAJOR
- M1: ...
## MINOR
- m1: ...

## readiness: PASS | FAIL
判据清单：
- [ ] 关键结论引用链完整且真实
- [ ] 关键结论证据 ≥ A/B 级
- [ ] 关键 claim 均有交叉验证记录
- [ ] 反例覆盖完整
- [ ] 证据缺口如实呈现
- [ ] 首屏建议有证据与适用条件支撑（「目前不能判断」是合法结论，不因格式放行唯一推荐）
- [ ] 反证与未知未在决策摘要首屏被抹平或写成确定
- [ ] （有 lens 时）覆盖表无静默空格，盲区处置有记录
- [ ] （有 protocol.json 时）Protocol 兑现：shape / source / deviations / 版本一致
```

**有 lens 时**，终局块另附覆盖表（表头必须是 `topic` + 至少一个 lens 列；每个 lens-bearing topic
必须有一行；`—` 只在同行写了 `gap：` / `n/a：` 时合法；格里引用 `evidence/*.md` 时该卡
`lens` 必须等于所在列）：

```
## 覆盖表（topic × lens）
| topic | <lens A> | <lens B> |
|---|---|---|
| T1 | 3 卡（A2/B1） | — gap：已搜社区，未得 |
```

**PASS 只在零 CRITICAL 且判据全勾时给出**；拿不准的项标出来让主编决定，不要替主编放水。
claims.json 允许 `critical_exemption: "<理由>"`：只有当本次 run 确实没有任何 critical 结论且理由成立时，
零 critical 才降为警告；不写理由 = 红。若历史轮的 CRITICAL 已在本轮闭合、但仍留在 review.md 的 CRITICAL 节（可追溯），在终局块写一行
`resolved-critical: C1, C2`（全部闭合写 `all`）——门禁只认这条结构化解释；PASS + 未解释的
`- C#` = 红（散文里的“已闭合”不算）。

## 反模式

- 审查变成改稿（你不重写，只定位+建议）；
- 对主编口头补充的"证据"采信（没落盘的不算证据）；
- MINOR 堆积淹没 CRITICAL（按严重度排序，修复优先级天然分明）。
