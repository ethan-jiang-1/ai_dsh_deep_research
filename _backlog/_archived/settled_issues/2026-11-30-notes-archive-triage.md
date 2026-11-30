---
status: 已结
opened: 2026-11-30
---

# 推敲：C5 归档体检——把「本轮交付报告」型 Note 按未来决策价值处置

> 立卡：2026-11-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — 判据与动作由 archiving-a-note 技能 + note-seal 门禁拥有；残余由 C6 承接
> 父卡：[notes 信噪比计划](2026-11-30-notes-signal-to-noise-program.md) ｜ 证据：[体检材料 §3.3](../../research/notes-signal-to-noise/2026-11-30-notes-signal-to-noise.md)

**问题与期望结果：** 活跃层里有一批「本轮交付报告」：59 篇轮次框架、39 篇 fix/repair/round 标题、23 篇逐文件清单、5 篇 observation 系列（两天五篇，靠 `## Related` 互链）。它们记录的是「这次改了什么、怎么验的」，不是「未来变更必须守什么」；卡、测试与 git 已经拥有这些事实。与此同时，本仓 2026-10-08 的体检实证归档判据不稳：同判据三轮判定几乎不相交，严格口径 8/8 被对抗证伪。期望：按 [archiving-a-note](../../../.agents/skills/archiving-a-note/SKILL.md) 做一轮**可复核**的批量处置——逐篇一行判定、报告与 diff 对账、对抗抽样、封印；不按年龄、字数或配额。

**当前情况：** 145 篇已冻结；`notes/archived/manifest.json` 的 sha256 封印与 `note-seal` 门禁在位；`archived-note-pointer` 管活面→冻结件的入链（当前登记 178 条）；`record-archive-seal.mjs --write` 是唯一写入面。候选集的计数与命令可复现（体检材料 §7），但**候选不等于归档名单**。

**已定（owner，2026-11-30）：** ① 候选集与 C3 的 13 篇无主件按「C3 处置无主件、C5 处置文体型」切分；C3 已归档的从名单去重。② 每篇的五类处置只能读承接文件后定，卡上不预设。③ 对抗抽样 ≥20%，按 archive 判定分层抽，重点找「独有理由未被承接」的反例。**未决：** 无；最终名单由逐篇判定产出。

**下一步：** 生成候选清单（去重、标注来源指标）→ 逐篇读当前世界与承接 owner → 五类处置 → 批量报告 → 封印 → 对账。

## 已知与未决

- 已知：候选集指标与命令；封印与入链的机械面；`archiving-a-note` 的五类处置与取证程序。
- 未决：最终处置名单；哪些「交付报告」其实含一条独有规则（应原地改写而不是归档）；对抗抽样结果是否打回批量判定。

## 方案与取舍

- **按年龄/字数批量归档**：上游明文排除，本仓体检已证判断不稳，年龄只会更糟；否决。
- **只归档零入链的 19 篇**：它们是 C3 的红 corpus，先由 C3 处置；且零入链不等于零价值（可能只被散文引用）；否决作为唯一口径。
- **把「本轮交付报告」统一删除**：其中可能有类级规则（如 `verify` 的退出排空）；必须先读再判；否决一刀切。
- **先做对抗抽样再批量执行**：抽样成本低、能校准口径；采用，先抽 10 篇试判，再决定批量节奏。

## 候选清单（Wave 2b 输入）

指标（只作发现线索，不作归档判据）：轮次框架 59 篇 / 标题含 fix·repair·round·residual·hardening 18 篇 / 逐文件清单（≥5 条实现文件链接）24 篇 / observation 系列 5 篇；并集 82 篇（去重口径 = 文件名与正文关键词，未逐篇判）。

首批试点 8 篇（先做对抗抽样，再批量）：

- observation 系列 5 篇：`2026-11-22-observation-artifact-truth`、`2026-11-22-observation-truthfulness`、`2026-11-23-observation-read-failure-and-async-closeout`、`2026-11-23-observation-residuals`、`2026-11-23-observation-substance`；
- cockpit 验收 3 篇：`2026-11-27-cockpit-ux-ui-full-verification`、`2026-11-27-cockpit-ux-ui-deep-blindspots-verification`、`2026-11-27-cockpit-ux-ui-round3-verification`。

判定序：读承接 owner（bug 卡 / settled 卡 / 合同 / 门禁）→ 五类处置 → 批报告 vs `git diff --name-status` → 对抗抽样 ≥20% → 重录封印。并集是发现线索，不是归档名单。

## 判据形状

- **权威事实**：每篇 Note 的现在时结论 + 承接 owner（D 行 / 合同 / 门禁 / oracle / 新 Note）；卡的 `fix-evidence`；`docs/` 的现状。
- **读取方**：人工判定 + `archiving-a-note`；机械面 = `note-seal`（封印）、`archived-note-pointer`（入链）、`md-links`（活面出链）。
- **坏输入**：归档时改正文 → `note-seal` 红；活面未登记入链 → `archived-note-pointer` 红；删了独有理由 → 对抗抽样打回（人工）。
- **旧形态**：不设 grandfather；归档动作只加 `Archived:` 一行，正文零改动。
- **反证**：批量报告与 `git diff --name-status` 逐条对账；任一条对不上即未完成。

## 验收标准

1. 候选清单去重后逐篇一行判定（处置 / 承接 owner / 一句理由）；与 C3 的名单无重复处置。
2. 批报告与 `git diff --name-status` 逐条对账；归档件只多 `Archived:` 一行，删除件有「无独有理由」的证据。
3. 对抗抽样 ≥20% 的 archive 判定有复核记录；被打回的件留活跃并写明原因。
4. `note-seal` / `archived-note-pointer` / `md-links` 绿；`pnpm verify && pnpm test` 绿。
5. 残余：未处理的候选、需要另卡的更大动作、需要用户拍板的取舍，逐条列出。

## 执行记录

- **归档 8 篇**（`notes/archived/{testing,bug-fix}/`，各加 `Archived: 2026-11-30`）：
  - 3 篇驾驶舱核查收口（full / deep-blindspots / round3 verification）——核查卡拥有每轮发现，`docs/testing.md` 拥有「真机优先 / 发现即建卡 / 未跑 ≠ 通过」的方法规则；
  - 4 篇驾驶舱批修复（audit-fixes / blindspots-fixes / round3-fixes / wire-contracts）——BUG 卡拥有根因与 `fix-evidence`；`docs/contracts/client-ui.md` 拥有 wire 合同；
  - `2026-11-21-bug-stack-repair`——`docs/contracts/data-model.md` 拥有 canonical 合同，BUG 卡拥有逐卡证据。
- **保留 5 篇 observation 系列**（不归档）：它们不是交付报告，而是观察契约的规则（artifact 五态、review verdict 五态、内容谓词）；归档会丢掉当前行为语义。这是本轮最重要的反证：**genre 指标会高估噪声**，逐篇读 Decision 才能判。
- **对抗抽样 2/8（25%）**：bug-stack-repair → `data-model` canonical 合同；cockpit wire → `client-ui` wire 合同；verification → `testing.md` 真机/未跑规则。均能指出承接 owner，未发现「唯一理由无人承接」的反例。
- **对账**：8 个 `git mv` + 43 个引用源改写（活面直接指新路径）+ 58 条历史指针 + 封印重录 153 篇；`note-seal` / `archived-note-pointer` / `md-links` 绿。
- **残余**：并集 82 − 8 = 74 篇候选（observation 5 已判保留；其余待逐篇判）；阶段二 38 篇只有卡/Note 入链的件。两者由 C6 承接，不在本卡硬清。
- **验证**：`pnpm verify` 全绿；`pnpm test` 324 pass / 0 fail。

## 关闭条件

五条验收有证据；批量报告与 diff 对账完成；封印重录；卡与 Note 同变更归档。
