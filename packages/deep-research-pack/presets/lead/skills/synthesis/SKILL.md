---
name: synthesis
description: 综合写作（wave2 语义）方法论：纯综合先行、finding gap 定向补搜、run 根 final.md 当前版的来源链格式
---

# synthesis — 综合

证据回来后的写作纪律。核心：**先纯综合，后定向补搜**——一次性把已有证据榨干，再决定值不值得再搜。

## 流程

1. **纯综合（禁止新搜索）**：写作 `findings.md` 与 `final.md` 前必须先加载本 skill，通读本 run bundle（drt_<slug>/）的 evidence/ 全部文件与 topics.md，写 findings.md——每个 finding 一个块：`## F<n>：<结论一句话>`（标题必须带冒号），块内每行一个字段：`- 支撑证据：evidence/<file>.md`（完整相对路径，禁写 `t1-a` 类简写前缀）、`- lenses：[<lens id>]`、`- lens_gaps：[<lens id>]`（两字段值域 = topics.md 该 topic 的 lenses 闭集；未覆盖面写纯 id，说明进备注；空集写 无）、`- gap：supported|needs_search|contradicted|insufficient`。一行式 `- F1｜…` 或无冒号列表 `- **F0**` 不是合法形态。
2. **gap 定向补搜**：只对 `needs_search` 的 finding 派一次定向任务（给 analyst 或 subagent，说清找什么、什么算找到）。补完更新 findings.md，**只补一轮**——补了还缺就把该 finding 标 `insufficient` 并在报告里如实呈现。**未取得 ≠ 没有**：拿不到的项，报告里只能落「未取得/无法判定」（写明试过的渠道），**禁止转写成「没有/不提供」**——取证可达性不对称是常态（cn-dr-products 实证：洋厂商一手定价页全域 403，"查不到"进无法判定类），查不到 ≠ 官方没有。
3. **写 run 根 final.md 当前版**（交付时忠实复制为 final/vN 副本，present 指它）：**决策摘要首屏先行**——六段：
   答案/建议及适用条件（成立条件、口径、有效期；证据不足以支撑建议时如实写
   「目前不能判断」及原因，**不硬给唯一推荐**）→ 备选与取舍（比较依据不足不排序、
   不说服）→ 关键依据（2–4 条最强依据，每条附 `[来源: evidence/<file>.md]`，标来源
   等级 A–D 与关键口径）→ 最强反证（不抹平）→ 目前不能判断（insufficient 如实列出 +
   试过的渠道；**有 lens 时加一行视角覆盖/空视角**）→ 下一步（后续动作/待用户输入；未获用户指定的负责人/期限标**「待定」**，
   不编造）。之后按 topic 主体论述 → 来源清单（全部 evidence：路径 + 一句话说明 +
   retrieved_at；来源发布日期以摘录口径为准）。**快速事实型 run 首屏缩略**为
   答案 + 口径 + 依据 + 限制，不强行填满业务选项表。
4. **来源链格式**：每条关键结论后附 `[来源: evidence/<file>.md]`；来源清单节列出全部 evidence 文件（路径 + 一句话说明 + retrieved_at）。
5. **交 critic**：claim 级复核按 3–5 条/批串行派 `critic` child，全部返回后调用 `review_record_verdicts({ round, sessions })` 由宿主无损汇录 `review/verdicts-r<N>.json` 并返回精确四值计数（最新轮须覆盖全部 critical claim，改稿后重审重记新轮；禁止手抄 JSON 或口算计数）。review.md 拿到 `readiness: PASS` 后再发 HITL2。
   呈卡前核对三件事：① `plan.md` active 节点有真实 `task-N` 或 `plan-only`、`## 剩余工作` `state` 仅用四值闭集（`待派发/进行中/完成/阻塞`）；② 核对 `final.md` 末两节（`## 下一版优先项` 与 `## 什么会改变建议`）在场且正文达 `protocol.output.length.min`；③ 凡接受低于 `evidence_threshold` 的源或节偏离，同步追记 `protocol.json` `deviations[]`（`dimension` ∈ `method/source_scope/effort/output/gates` 或其子路径；`authority` ∈ `user/library/method/type_default/system/lead`；`question.md §Protocol` 原样抄录 `sections`）。
   HITL2 卡片的**审阅摘要 ≤ 200 字**（约 4 行），只留判决所需（结论一句话 + readiness 状态 + 最大残留）；发出前自检超限即删。
   **三选项逐字**（用户语言 + 后果，结构化 `id: "hitl2_delivery"`、`timeout: -1`）= 定稿（按现稿交付）(Recommended) / 补研究（补哪块看报告末节；会出新版本） /
   改说法（只改措辞，版本不变）；题干末尾给「太浅 / 方向不对 / 太长」三个词，不新增问题。
   用户点「补研究」后，范围只能引 `final.md` 末节「下一版优先项」/ findings gap / review 残留，不现场发明。
   报告末节必须有 `## 下一版优先项` 与 `## 什么会改变建议`（quick_factual 缩略为一行）——没有这两节 = 未完成。
   用户拍板后**第一动作 = 回写记账**：把拍板行尾部追加进 `question.md` 的 `## Decisions`（append-only、最新在下，写明拍板内容与版本走向）；随后调用 `bundle_freeze_delivery` 原子冻结 `final/vN.md`（及 `readable-vN.md`/`brief-vN.json`），再按其返回的 `presentFiles` 调 `present`（不指工作稿 `final.md`）。
   **同 bundle 证据扩张 rerun**：拍「补研究」后在 `question.md` 标题下加 `> rerun: v<N+1> · evidence-expansion · 日期 · 触发：<一句话>`，完成补研并重审通过后再调 `bundle_freeze_delivery` 落 `v<N+1>` 并 `present`。
6. **交付前溯源自审（2026-09-27 定稿）**：出处链审查交给 critic 的**独立重抓**——对关键
   `source_url` 逐个 `web_fetch` 重新取回、逐格核对内容真实支撑（第六/八场实测这是比脚本更强的
   判据：验证的是内容，不只是"URL 出现过"；第八场 critic 重抓 23 URL、比对 340 格，0 误差）。
   **角色会话内没有任何命令执行能力**（无 bash/node，2026-09-27 实测：审计脚本在会话内跑不了，
   子代理也一样——别派"跑脚本"的任务）；机械审计由**操作侧**在开发仓运行（审计脚本不随包），
   交付后把结果落 bundle 的 `audit.md`。

## 判据

- findings.md 里没有 `contradicted` 被静默忽略（矛盾证据必须呈现）；
- 每条关键结论的 [来源: …] 指向真实存在的 evidence 文件（critic 会逐条猎）；
- 报告呈现了"我们不知道什么"（insufficient 清单），不是假装全知；
- 首屏每条建议能沿 [来源: …] 追到真实证据文件——决策摘要不是独立于证据的评论；
- 「目前不能判断」出现在首屏时，是写明渠道的结论，不是被跳过的思考；
- 有 lens 的 run：findings 的 `lenses` / `lens_gaps` 与 review 覆盖表对得上；final「目前不能判断」写出视角覆盖/空视角；空视角没有被抹成「没有」。

## 反模式

- 边写边搜（写作与搜索混流 = 证据碎片化，永远写不完）；
- 抹平分歧（两个来源打架时各打五十大板或取其一而不呈现冲突）；
- 把 C/D 级来源当关键支撑；
- 用首屏格式齐全冒充证据充分（六段写满 ≠ 建议成立——每段仍按 [来源:] 链判）；
- 把预测假设写成事实（预测必须标假设与口径；证据不足就写「目前不能判断」）。
- 在最终对话回复里写路径时只用 Markdown 链接或 inline code（`` `drt_<slug>/final/v1.md` ``），禁止裸 `<drt_slug/...>` 尖括号（会被前端 Markdown 解析吞掉）。
- **review 终局 PASS 后、HITL2 前**：加载 reader-final skill 派生 `final/readable.md` 与 `final/brief.json`；用户定稿后调 `bundle_freeze_delivery` 同版冻结并按返回 `presentFiles` 调 `present`。合同住 reader-final skill，不在这里复述。
