---
name: reader-final
description: 把 canonical final.md 派生成 1–3 页读者版（六节结构、必须保留/省略、5 分钟自检、交付复制与 present 顺序）；在 critic 终局 PASS 后、HITL2 前由 Lead 加载，不新增事实/来源，不改 canonical
---

# reader-final — 读者版终稿

**何时加载**：critic 的 `review.md` 终局块 `readiness: PASS` 后、HITL2 之前。PASS 前不写。quick_factual 可跳过；非 quick_factual 的新 run 交付必须有交付件。

**三个派生时机（canonical 不动）**：工作件 `final/readable.md`（HITL2 前写）· 视觉简报 `final/brief.json`（非 quick_factual 推荐同写）· 交付件 `final/readable-vN.md`（用户定稿后由 `bundle_freeze_delivery` 与 `final/vN.md` 同版原子冻结；若写了 brief 则同版复制为 `final/brief-vN.json`）。

## 输入（只读这些）

`final.md`（当前 canonical）· `question.md` 的 Purpose 与 HITL1 业务决策简报 · `findings.md` · `review.md` 终局块。不新增搜索、不新增证据文件、不改 `final.md` 的结论与来源。

## 写作

1. **开六节**（顺序即阅读顺序）：`## 结论` / `## 为什么` / `## 这对你意味着什么` / `## 什么会改变这个结论` / `## 目前不能判断` / `## 依据与延伸`。
2. **取材**：canonical 的决策摘要（§0）、判定表（§10.1）、趋势（§10.2）、无法判定（§10.4）、一句话给决策者（§10.6）。不按 §1–§9 的 topic 结构重排。
3. **结论**：一句话答案 + 3–5 条分维度判断；成立条件写括号里。不把「结构性差异」写成「落后」，不把「未取得」写成「没有」。
4. **为什么**：2–4 条最强依据，用平话解释；术语首次出现给一句人话。不逐句挂来源。
5. **意味着什么**：3–5 条可执行含义，写清适用场景与反例；不编造负责人、期限、行动。
6. **什么会改变结论**：阈值/信号，保留原始数字与口径。
7. **不能判断**：未取得/无法判定/单源，按重要性列 3–6 条，保留原始限定语；canonical 写了视角覆盖/空视角时用人话保留「我们没从哪一面看」。
8. **依据与延伸**：只链 canonical（`vN.md`、`../final.md`、`../findings.md`、`../review.md`）；**链接从 reader 所在 `final/` 解析**：canonical 副本用同目录 `vN.md`，工作稿/账本/审查用 `../final.md` 等；不写 `final/v1.md`。
9. **数字**逐字取 canonical；**篇幅**目标 1,200–2,400 字，硬顶 4,500 字 / 180 行。
10. **首段**固定写：`> 读者版 · 对应 canonical: final.md · 以 canonical 为准。`（定稿冻结时由 `bundle_freeze_delivery` 自动改写为 `final/vN.md`）。
11. **不写** `[来源:`、`evidence/` 路径、`drt_` 路径；依据只用 canonical 链接。

## 自检（HITL2 前逐条打勾）

- [ ] 没读过本 run 的人，只读这 1–3 页，能在 5 分钟内答出：结论是什么 / 为什么 / 什么会改变结论？
- [ ] 每个数字都能在 canonical 找到同一写法；没有 canonical 没有的实体/来源/因果。
- [ ] 反证与「目前不能判断」没有被删掉或弱化；单源/等级/时间口径保留。
- [ ] 无 `[来源:`、无 `evidence/`、无 `drt_`；canonical 链接可解析。
- [ ] 六节齐、长度在限内、首段 canonical 指针对应当前版本。
- [ ] 没有把「未取得」写成「没有」；canonical 的空视角没有被删。
- [ ] **已闭合的 CRITICAL/MAJOR 边界收口对账**：通读 `review.md`（含历史轮）所有已闭合的 CRITICAL 与涉及口径收口的 MAJOR，确认 `## 结论` 逐字对齐 canonical 首屏限定语——已删去的全称断言或限定突破词（如「唯一」「全部」「从未」）不在读者版复燃；必要时派轻量子代理复核后再发 HITL2。

## 视觉简报 `final/brief.json`（复杂研究强烈建议）

不新增事实/来源，只把已 PASS 的判断结构化投影到驾驶舱「简报 / 16:9 演示 / 独立 HTML 导出」视图。字段契约见 `brief-schema`（写后自动机检），顶层：`schemaVersion: 1`、`title`、`subtitle`、`thesis`（`headline`/`verdict`/`stance`: split|positive|negative|mixed|inconclusive、`confidenceNote`）、`kpis[]`（`label`/`value`/`delta`/`trend`: up|down|flat|warn、`context`/`tier`: A|B|C|D、`evidenceRef`）、`tensions[]`（`title`/`myth`/`reality`/`impact`/`evidenceRef`）、`comparisons[]`（`title`/`subtitle`/`kind`: bars|entities|stages、`columns`、`rows[]` 含 `name`/`tag`/`metricValue`/`barPct`/`barTone`/`cells`/`trap`/`tier`/`evidenceRef`）、`decisions[]`（`action`/`rationale`/`priority`: high|medium|watch、`triggerToFlip`/`evidenceRef`）、`boundaries`（`verifiedCount`/`reviewRounds`/`tierBreakdown`/`blindspots[]` 含 `topic`/`status`: unavailable|incommensurable|single_source|untested、`reason`/`detail`、`nextPriorities[]`）。每个 `evidenceRef` 必须是真实存在的 `evidence/<id>.md`；数字逐字对齐 canonical。

## 交付

1. 用户定稿并回写 `question.md §Decisions` 后，调用 `bundle_freeze_delivery` 原子冻结 `final/vN.md`、`final/readable-vN.md`（自动修正首段 canonical 指针并过门 C）与可选 `final/brief-vN.json`，再按返回的 `presentFiles`（**读者版第一**、审计源第二）调 `present`（不指工作稿 `final.md`）。
2. 终结回复里提及工作区文件路径时用 inline code 或 Markdown 链接，不写裸 `<drt_slug/...>` 尖括号。
3. 最后 `update_goal action=complete`。
