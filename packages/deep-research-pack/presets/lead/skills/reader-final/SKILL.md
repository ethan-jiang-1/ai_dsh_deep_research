---
name: reader-final
description: 把 canonical final.md 派生成高密度 1–3 页读者版简报（推荐大纲可按语种与受众调整、不新增事实/来源、不改 canonical、PASS 后派生与交付顺序）；在 critic 终局 PASS 后、HITL2 前由 Lead 加载
---

# reader-final — 读者版终稿

**何时加载**：critic 的 `review.md` 终局块 `readiness: PASS` 后、HITL2 之前。PASS 前不写。quick_factual 可跳过；非 quick_factual 的新 run 交付必须有交付件。

**三个派生时机（canonical 不动）**：工作件 `final/readable.md`（HITL2 前写）· 视觉简报 `final/brief.json`（非 quick_factual 推荐同写）· 交付件 `final/readable-vN.md`（用户定稿后由 `bundle_freeze_delivery` 与 `final/vN.md` 同版原子冻结；若写了 brief 则同版复制为 `final/brief-vN.json`）。

## 输入（只读这些）

`final.md`（当前 canonical）· `question.md` 的 Purpose 与 HITL1 业务决策简报 · `findings.md` · `review.md` 终局块。不新增搜索、不新增证据文件、不改 `final.md` 的结论与来源。

## 写作

1. **推荐默认大纲（非僵硬六节要点模板；按语种与受众调整为高密度、结论先行的文章/简报）**：中文交付默认参考 `## 结论` / `## 为什么` / `## 这对你意味着什么` / `## 什么会改变这个结论` / `## 目前不能判断` / `## 依据与延伸`；英文交付可直接用自然英文 H2（如 `## Bottom Line` / `## Key Evidence` / `## What Would Change This` / `## Open Unknowns` / `## Sources`）。允许合并或重命名小节以保证流畅易读，拒绝机械凑六段清单。
2. **取材**：提取 canonical 的决策摘要、判定表、趋势、无法判定项与给决策者的核心判断。不按 topic 流水账重排。
3. **结论**：一句话答案 + 3–5 条分维度判断；成立条件写括号里。不把「结构性差异」写成「落后」，不把「未取得」写成「没有」。
4. **为什么**：2–4 条最强依据，用平话解释；术语首次出现给一句人话。不逐句挂来源。
5. **意味着什么**：3–5 条可执行含义，写清适用场景与反例；不编造负责人、期限、行动。
6. **什么会改变结论**：阈值/信号，保留原始数字与口径。
7. **不能判断**：未取得/无法判定/单源，按重要性列 3–6 条，保留原始限定语；canonical 写了视角覆盖/空视角时用人话保留「我们没从哪一面看」。
8. **依据与延伸**：只链 canonical（`vN.md`、`../final.md`、`../findings.md`、`../review.md`）；**链接从 reader 所在 `final/` 解析**：canonical 副本用同目录 `vN.md`，工作稿/账本/审查用 `../final.md` 等；不写 `final/v1.md`。
9. **数字**逐字取 canonical；**篇幅**中文目标 1,200–2,400 字（硬顶 4,500 非空白字符 / 180 行），英文/非 CJK 硬顶 12,000 非空白字符 / 260 行。
10. **首段**固定写：`> 读者版 · 对应 canonical: final.md · 以 canonical 为准。`（英文可用 `> Canonical: final.md — canonical prevails.`；定稿冻结时由 `bundle_freeze_delivery` 自动改写为 `final/vN.md`）。
11. **不写** `[来源:`、`evidence/` 路径、`drt_` 路径；依据只用 canonical 链接。

## 自检（HITL2 前高判断复核；机械格式、数字超集与 CRITICAL 词复发已由读者版门禁硬检）

- [ ] 没读过本 run 的人，只读这 1–3 页，能在 5 分钟内答出：结论是什么 / 为什么 / 什么会改变结论？
- [ ] 没有引入 canonical 不存在的实体、来源或因果关系，也没有把「未取得」写成「没有」。
- [ ] 反证、「目前不能判断」与空视角没有被弱化或删除，单源/等级/时间口径保留。
- [ ] 如需额外导出静态 HTML 伴随件，须在 Critic `PASS` 且 `bundle_freeze_delivery` 冻结后调 `render_report_html`，并在 `present` 时置于 `final/readable-vN.md` 与 `final/vN.md` 之后（禁止单独 present HTML）。

## 交付

1. 用户定稿并回写 `question.md §Decisions` 后，调用 `bundle_freeze_delivery` 原子冻结 `final/vN.md`、`final/readable-vN.md`（自动修正首段 canonical 指针并过读者版门禁）与可选 `final/brief-vN.json`（如需 HTML 伴随件再调 `render_report_html` 生成 `final/report-vN.html`），再按返回的 `presentFiles`（**读者版第一**、审计源第二、可选 HTML 放其后）调 `present`（不指工作稿 `final.md`）。
2. 终结回复里提及工作区文件路径时用 inline code 或 Markdown 链接，不写裸 `<drt_slug/...>` 尖括号。
3. 最后 `update_goal action=complete`。
