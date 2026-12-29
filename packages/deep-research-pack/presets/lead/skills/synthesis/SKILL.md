---
name: synthesis
description: 综合写作（wave2 语义）方法论：纯综合先行、finding gap 定向补搜、run 根 final.md 当前版的来源链格式
---

# synthesis — 综合

证据回来后的写作纪律。核心：**先纯综合，后定向补搜**——把已有证据榨干，再决定是否再搜。

## 流程

1. **纯综合（不做新搜索）**：写 `findings.md` 与 `final.md` 前先加载本 skill，通读本 run bundle 的 `evidence/` 全部文件与 `topics.md`。`findings.md` 用 `findings_commit_index` 提交控制索引；claims 用 `claims_submit` 提交。`findings.md` 每个 finding 一块：`## F<n>：<结论一句话>`（标题带冒号），块内每行一个字段：`- 支撑证据：evidence/<file>.md`（完整相对路径；非 `supported` 且无证据时写 无）、`- lenses：[<lens id>]`、`- lens_gaps：[<lens id>]`（两字段**值域 = topics.md 该 topic 的 lenses 闭集**；空集写 无）、`- gap：supported|needs_search|contradicted|insufficient`。一行式 `- F1｜…` 或无冒号列表不是合法形态。
2. **gap 定向补搜**：只对 `needs_search` 的 finding 派一次定向任务（给 analyst 或 subagent）。补完更新 `findings.md`，**只补一轮**——还缺就标 `insufficient` 并在报告中如实呈现。**未取得 ≠ 没有**：拿不到的项只能落「未取得/无法判定」（写明试过的渠道）。
3. **写 run 根 final.md 当前版**（交付时忠实复制为 `final/vN` 副本）：**首屏须含显式二级标题** `## 决策摘要`、`## 最强反证` 与 `## 目前不能判断`（完整六段：答案/建议及适用条件——证据不足时如实写「目前不能判断」及原因，**不硬给唯一推荐** → 备选与取舍 → 关键依据 2–4 条，每条附 `[来源: evidence/<file>.md]`，标 A–D 与口径 → `## 最强反证` → `## 目前不能判断`（insufficient 清单 + 试过的渠道；有 lens 时加一行视角覆盖/空视角）→ 下一步，未获用户指定的负责人/期限标**「待定」**）。之后按 topic 主体论述 → 来源清单（全部 evidence：路径 + 一句话说明 + `retrieved_at`）。**快速事实型首屏缩略**为答案 + 口径 + 依据 + 限制。
4. **交 critic 与呈 HITL2**：claim 级复核按 3–5 条/批串行派 `critic` child，全部返回后调用 `review_record_verdicts({ round, sessions })` 由宿主无损汇录 `review/verdicts-r<N>.json` 并返回**精确四值计数**（**最新轮须覆盖全部 critical claim**，**改稿后重审重记新轮**；不手抄 JSON 或口算计数）。`review.md` 拿到 `readiness: PASS` 后再发 HITL2。
   呈卡前核对：① `plan.md` active 节点有真实 `task-N` 或 `plan-only`、`## 剩余工作` `state` ∈ `待派发/进行中/完成/阻塞`；② `final.md` 末两节（`## 下一版优先项` 与 `## 什么会改变建议`）在场且正文达 `protocol.output.length.min`；③ 凡接受低于 `evidence_threshold` 的源或节偏离，追记 `deviations[]`（`dimension` ∈ `method/source_scope/effort/output/gates` 或其子路径；`authority` ∈ `user/library/method/type_default/system/lead`；`question.md §Protocol` 原样抄录 `sections`）。
   HITL2 卡片的**审阅摘要 ≤ 200 字**（约 4 行），只留判决所需；发出前自检超限即删。**三选项逐字**（结构化 `id: "hitl2_delivery"`、`timeout: -1`）= 定稿（按现稿交付）(Recommended) / 补研究（补哪块看报告末节；会出新版本） / 改说法（只改措辞，版本不变）；题干末尾给「太浅 / 方向不对 / 太长」，不新增问题。冻结前改工作稿 `final.md` 可原位调措辞；**一旦 `final/vN.md` 已冻结，任何改稿一律升 `v(N+1)`，绝不覆写已冻结副本**。用户点「补研究」后，范围只能引 `final.md` 末节「下一版优先项」/ findings gap / review 残留。报告末节必须有 `## 下一版优先项` 与 `## 什么会改变建议`（quick_factual 缩略为一行）。
   用户拍板后**第一动作 = 回写记账**：拍板行尾部追加进 `question.md` `## Decisions`（append-only、最新在下）；随后调用 `bundle_freeze_delivery` 原子冻结 `final/vN.md`（及 `readable-vN.md`/`brief-vN.json`），再按返回的 `presentFiles` 调 `present`（不指工作稿 `final.md`）。**同 bundle 证据扩张 rerun**：拍「补研究」后加 `> rerun: v<N+1> · evidence-expansion · 日期 · 触发：<一句话>`，完成补研并重审通过后再 `bundle_freeze_delivery` 落 `v<N+1>` 并 `present`。
5. **交付前溯源自审**：出处链审查交给 critic 的**独立重抓**——对关键 `source_url` 逐个 `web_fetch` 重新取回、逐格核对。**角色会话内无命令执行能力**，机械审计由**操作侧**在开发仓运行，结果落 bundle 的 `audit.md`。
