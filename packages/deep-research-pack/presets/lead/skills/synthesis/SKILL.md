---
name: synthesis
description: 综合写作（wave2 语义）方法论：纯综合先行、finding gap 定向补搜、run 根 final.md 当前版的来源链格式
---

# synthesis — 综合

证据回来后的写作纪律。核心：**先纯综合，后定向补搜**——把已有证据榨干，再决定是否再搜。

## 流程

1. **纯综合（不做新搜索）**：写 `findings.md` 与 `final.md` 前先加载本 skill，通读本 run bundle 的 `evidence/` 全部文件与 `topics.md`。`findings.md` 必须调 `findings_commit_index` 提交控制索引（字段闭集、多行 `note`、`extra_sections` 保留与 `lens_gaps` 自检由工具完成）；claims 必须调 `claims_submit` 提交（原句逐字核对 `final.md` / `final/vN.md`）。关键比例、份额求和、排名计数与日期差一律先用 `research_calc` 复算。
2. **gap 定向补搜**：只对 `needs_search` 的 finding 派一次定向任务。补完更新 `findings.md`，**只补一轮**——还缺就标 `insufficient`。**未取得 ≠ 没有**：拿不到的项只能落「未取得/无法判定」（写明试过的渠道）。
3. **写 run 根 final.md 当前版**（交付时忠实复制为 `final/vN` 副本）：**首屏须含显式二级标题** `## 决策摘要`、`## 最强反证` 与 `## 目前不能判断`（完整六段：答案/建议及适用条件——证据不足时如实写「目前不能判断」及原因，**不硬给唯一推荐** → 备选与取舍 → 关键依据 2–4 条，直接写纯文本 [来源: evidence/<file>.md]，不套反引号，标 A–D 与口径 → `## 最强反证` → `## 目前不能判断`（insufficient 清单 + 试过渠道；有 lens 时加视角覆盖/空视角）→ 下一步，未获指定负责人/期限标**「待定」**）。之后按 topic 主体论述 → 来源清单。**快速事实型首屏缩略**为答案 + 口径 + 依据 + 限制。
4. **体检、交 critic 与呈 HITL2**：交审前先跑 `bundle_preflight` 清理 citation 数字失锚、缺口卡误引、跨文件漂移与过期/已抓入 `evidence/` 的僵尸 `## 下一版优先项` 待办（**凡修订必须同步改全 `final.md` / `findings.md` / `claims.json`，不留半改漂移**）。claim 级复核按 3–5 条/批串行派 `critic` child，全部返回后调用 `review_record_verdicts({ round, sessions })` 由宿主无损汇录 `review/verdicts-r<N>.json` 并返回**精确四值计数**（**最新轮须覆盖全部 critical claim**，**改稿后重审重记新轮**）。修订 CRITICAL/MAJOR 后重送 R2 前，须先对 `final.md` 跑 `grep` 自检已驳回原句与残留限定突破词。`review.md` 拿到 `readiness: PASS` 后再发 HITL2（卡面约束与三选项见 `lead` 角色指令）。
   呈卡前核对：① `final.md` 末两节（`## 下一版优先项` 与 `## 什么会改变建议`）在场且正文达 `protocol.output.length.min`；② 凡接受低于 `evidence_threshold` 的源或节偏离，追记 `deviations[]`（`dimension` ∈ `method/source_scope/effort/output/gates` 或其子路径；`authority` ∈ `user/library/method/type_default/system/lead`；`question.md §Protocol` 原样抄录 `sections`）。
   冻结前改工作稿 `final.md` 可原位调措辞；**一旦 `final/vN.md` 已冻结，任何改稿一律升 `v(N+1)`，绝不覆写已冻结副本**。用户点「补研究」后，范围只能引 `final.md` 末节「下一版优先项」/ findings gap / review 残留。报告末节必须有 `## 下一版优先项` 与 `## 什么会改变建议`（quick_factual 缩略为一行）。
   用户拍板后**第一动作 = 回写记账**：拍板行尾部追加进 `question.md` `## Decisions`（append-only、最新在下）；随后调用 `bundle_freeze_delivery` 原子冻结 `final/vN.md`（及 `readable-vN.md`/`brief-vN.json`），再按返回的 `presentFiles` 调 `present`（不指工作稿 `final.md`）。**同 bundle 证据扩张 rerun**：拍「补研究」后加 `> rerun: v<N+1> · evidence-expansion · 日期 · 触发：<一句话>`，完成补研并重审通过后再 `bundle_freeze_delivery` 落 `v<N+1>` 并 `present`。
5. **交付前溯源自审**：出处链审查交给 critic 的**独立重抓**——对关键 `source_url` 逐个 `web_fetch` 重新取回、逐格核对。**角色会话内无命令执行能力**，机械审计由**操作侧**在开发仓运行，结果落 bundle 的 `audit.md`。
