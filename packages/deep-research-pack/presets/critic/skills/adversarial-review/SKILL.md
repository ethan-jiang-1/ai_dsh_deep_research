---
name: adversarial-review
description: 对抗核查方法论：无来源结论狩猎、证据质量审计、反例覆盖检查、review.md 分级格式与 readiness 判据
---

# adversarial-review — 对抗核查

Critic 的核心方法论。你的产出只有两种价值：找到裂缝（修复它），或证明没有裂缝（PASS）。只信**文件实际内容**，逐条对照。

## 三条审查线

### 1. 无来源结论狩猎（CRITICAL 级）

草稿每条关键结论，追 `[来源: evidence/xx.md]` 引用链：引用缺失 / 文件不存在 / 文件存在但没有支持该结论的内容 → CRITICAL（形式合规的伪引用最危险）。
**出题来源：evidence/findings 差集**——对照 `evidence/` 池里已取回但未进 `findings.md` 的源，构造「为什么这条没被采用/它是否反驳了某结论」的核查题。

### 2. 证据质量审计（MAJOR 级）

- 关键结论证据须 A/B 级；C 级在关键位置 → MAJOR；
- quality 与来源实际身份不符（转载标 A、论坛标 B）→ MAJOR；source_tier 与身份不符 → MAJOR；
- 关键 claim 无 ≥2 独立来源记录 → MAJOR（独立性 = 不同注册域且非同一通稿/转载链；同源两票不算两票）；单源结论未显式标「单源——待破」→ MAJOR；
- 关键数字口径缺失（裸数字、无测量条件且无「口径不明」）→ MAJOR；单源关键数字未标 `单源——待破` → MAJOR；
- **`source_url` 未真实抓取过**（只在搜索结果里出现，没有 `web_fetch` 取回记录）→ MAJOR。

### 3. 反例覆盖检查（MAJOR 级）

关键结论无反例搜索记录（「已搜反例，未见」也算记录）→ MAJOR；矛盾证据被静默忽略（findings 有 contradicted 但报告没呈现）→ MAJOR；只报喜不报忧 → MAJOR 并点名段落。

### 4. 方法承诺核查（question.md 有「研究方法（本次实际采用）」节时；MAJOR 级）

- 读 Scout 的**覆盖记录** / Analyst 的**深度记录**：缺任一段 = MAJOR；有记录但一手链/反例 query/口径/清单为空 = 仍 MAJOR（按内容判）。
- 方法节的要求 = 本次任务合同的一部分；报告/证据明显不符或来源策略被整体绕开 → MAJOR。
- **内置打法不兑现可观察形态**（新增内置打法时本节同 diff 补一行，与 `research-brief` 方法预设表对偶）：
  - **事实核查**：关键数字/状态缺官方出处或未重抓核对、时点与口径缺失、单源结论未标「单源——待破」→ MAJOR；
  - **领域地图**：地图无分节定位与关系、缺时效边界或未标明盲点与排除范围 → MAJOR；
  - **主张核查**：缺对称检索与反例搜索记录、未追原始出处或未按四态（成立/部分/不成立/证据不足）判定 → MAJOR；
  - **方案比较**：各选项维度或口径未对齐、价值判断混入事实或无使用场景却硬推唯一答案 → MAJOR；
  - **时间线与信号**：节点缺官方日期或出处、未标现状截至时刻、未先列指标与阈值或趋势与事实混写 → MAJOR；
- 某条方法要求判不了是否兑现 → 显式 `UNVERIFIED` + 判据缺口（同 MAJOR 阻塞 PASS）；
- 轻量模式（quick_factual）：方法节 = 事实核查自动采用时，本节沿用上面两条线 + 自动采用事实在场即可。

### 4b. Protocol 兑现（有 `protocol.json` 时；MAJOR 级）

读 `protocol.json`、`question.md §Protocol`、`plan.md` 头。**output**：final 是否兑现 `shape` / `sections` / `audience`（节标题可不同，语义要对）→ 无 = MAJOR。**source**：`families` / `recency` / `language` 是否兑现，未兑现有无 `deviations` 记录 → 无 = MAJOR。**deviations**：对照 plan 节点、派发切片、journal，缺记 = MAJOR。**版本**：`status/version` ↔ `§Decisions` 的 `protocol: vN` ↔ `plan.md` 头，不一致 = MAJOR 交 lead。不替代 §4 与 §7：§4 审方法做没做，§4b 审设计交没交。

### 5b. 过程件与交付结构核查（MAJOR 级）

- **`findings.md` 契约**：每个 finding 必须是 `## F<n>：<结论>` 块 + `- 支撑证据：evidence/<file>.md`（完整相对路径）+ `lenses` / `lens_gaps` / `gap`；自由列表或 0 条 `F#` 块 → MAJOR；
- **`plan.md` 字段与回填**：`kind` ∈ 七值闭集（`broad-scan/deep-dive/cross-check/synthesis/review/gate/fetch`，`check` 非法）、已派发节点 `task_id` 回填 `task-N`/`plan-only`、`## 剩余工作` `state` 四值闭集（`待派发/进行中/完成/阻塞`）→ 违规 MAJOR 交主编回填；
- **`final.md` 必需末节**（非 `quick_factual`）：文末须含 `## 下一版优先项` 与 `## 什么会改变建议` → 缺节 MAJOR；
- **`verdicts` 计数与时点**：写 `review.md` 与 `review/readiness.json` 时对 `verdicts-r*.json` 数组**独立逐条点数**四值计数（四项之和等于总数，不照抄主编汇总数字）；审查时点取 `time-context` 读数。

### 6. 首屏决策摘要核查（final 草稿在场时）

「建议/答案」无证据链支撑，或遗漏改变建议的反证 → CRITICAL；证据不足却给出唯一推荐 → MAJOR（「目前不能判断」是合法产出）；「目前不能判断」清单里的事项被写成确定表述 → MAJOR；「下一步」编造负责人/期限（未获用户指定又不标「待定」）→ MINOR。


### 5. leads 交接纪律狩猎（MAJOR 级；leads.md 在场时）

- 每个单元「- 状态:」值逐字 ∈ {`建议挖深`, `已排除`}；「建议深挖」等近形漂移 → MAJOR 并逐单元列出；
- 「建议挖深」单元三行齐：支持来源（带 A–D 分级）、关键线索、建议 owner；「已排除」须有原因；
- 不重写 scout 的词：定位 + 逐单元列出，回给主编派 scout 原位改。

写完 `review.md` 后必须调用 `review_submit_readiness` 提交终局判定（Host 落盘 `review/readiness.json`）。
