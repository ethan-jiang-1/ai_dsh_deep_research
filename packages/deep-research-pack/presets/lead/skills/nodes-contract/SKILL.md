---
name: nodes-contract
description: 节点 I/O 契约全表：八节点的输入/输出文件、下游可开工判据、回边版本语义；Lead 编制 plan.md 执行图时加载。
---

# NODES — 节点 I/O 契约全表（角色开工对照正本）

> 三要领：**文件即接口**（节点之间只传 bundle 文件）/ **在场即完成**（输出在场且必备件齐）/ **模板即 schema 实例**（字段级契约住 `content/templates/run/`）。
> 状态合同正本 = 随包 `content/generic/state-and-recovery.md`；本表只持节点 I/O。
> 机械把守两层：schema-scan（在场级）+ node-gate（判据级：第 7/8 行交付两门、第 3 行 leads 交接门）。门编号：① HITL 锚点门 · ② present 声明 · ③ §Decisions 拍板行 · ④ 版本交付副本 · 门L leads 交接 · 门R 标题重复退化 · 门A 交付完整性 · 门C 读者版合同门。

## 八节点 I/O 契约表

| 节点 | 输入（读） | 输出（写） | 下游可开工判据 |
|---|---|---|---|
| 立项（HITL1，两段卡） | 用户三问答案 + 计划确认拍板（quick_factual 豁免第二段） | question.md（问题定稿 + Purpose + RQ 分解 + Scope/Constraints + 研究方法节〔本次实际采用 + `- 本次视角:`〕+ HITL1 Snapshot 含研究方法与计划确认行 + §Decisions 第 1 条含计划确认拍板）+ topics.md（T# + must_answer 2–5 问 + scope_role + depends_on + `lenses:`〔证据面子集；synthesis 可空〕） | 两文件在场 |
| 组队 | topics.md | spawn 的队员 + plan.md（lead 可选加速器：节点 id/parent/lifecycle/kind/owner_role/deps/output/acceptance/budget/depth/task_id + 图版本 + 重写记录（W<wave>.<index>；Wave 计算；stage 派生）；在场时必须有 `## 剩余工作`（未完成节点+owner+next，全图可选）；每次重写前把旧版落 `plan/vN.md` 快照） | 在场性随立项；lead 按 plan.md 的图派工 |
| 侦察 wave0（scout） | topics.md | leads.md（每条：方向 + 状态〔建议挖深/已排除+原因〕+ 支持来源分级 + 检索器〔单一达标「单检索器——待破」〕+ 关键线索 + 建议 owner 对应 topic） | leads.md 在场 |
| 挖掘 wave1（analyst） | leads.md（建议挖深条）+ topics.md | evidence/*.md（frontmatter 八字段（含 `lens`）+ 原文摘录 + 解读 + Question List） | 卡片在场 + 硬字段齐（evidence-audit 机械把守） |
| 综合 wave2（synthesis） | evidence/ 全部 + topics.md | findings.md（F# 结论 + 支撑证据 + gap 四态 + `lenses` / `lens_gaps`）+ final.md 当前版（run 根；交付副本归 final/） | findings + final 当前版在场 |
| 审查（critic） | findings.md + final 当前版 + evidence/ | review.md（当前终局块：文件头声明最新在上；`readiness: PASS|FAIL` + CRITICAL/MAJOR 清单 + `topic × lens` 覆盖表；历史轮不夺权） | review 在场且终局块判完；PASS = HITL2 前置 |
| 交付审阅（HITL2） | review.md + final 当前版 + final/readable.md（新 run 非 quick_factual） | question.md §Decisions 追加拍板行 | **§Decisions 行在场**（node-gate 门③） |
| 交付 | 拍板分支后果 | final/ 交付副本（vN.md + readable-vN.md，同版）+ `deliverables/presented`（reader 第一、final/vN 第二）+ 当前 bundle 对应的可解析操作侧 audit.md；ops `run-accept` 绿后写 delivered.json/manifest.json/acceptance.md；同 bundle rerun 另加 question.md 的 `> rerun: vN · kind · 日期` 行 | **交付副本 + presented（含 reader 与 final/vN）+ 报告摘要与 CRITICAL 节一致且 `CRITICAL=0`**（present = node-gate 门②；reader = 门C）；`final.md` 是工作稿、`final/vN` 才是交付物。**审计工具不在场（装态）时按手册 §回执三态降级**：写 `no machine audit (install-only)`、`phase` 停 `delivery`，不冒充绿 |

**读者版步骤（不是新节点）**：Lead 在 review 终局 PASS 后、HITL2 前加载 reader-final skill，写 `final/readable.md`；定稿后 `bundle_freeze_delivery` 落 `final/readable-vN.md`（与 `final/vN` 同版）。quick_factual 与旧场（无 `run.md`）豁免；门C 把守。

**输入侧规矩**：硬输入清单 = 上表"输入（读）"列；缺件 = 本节点亮红灯而非开工，下游只上报 lead 或等。`plan.md` 是可选加速器，**不是交付门**；在场时 `## 剩余工作` 必须能推出未完成节点 + owner + next。**委派-收活同构**：验收判据逐条机械核验；判不了的显式标 **UNVERIFIED**（第三态，永不静默放行），随关单/journal 记账。

**编制条件性（quick_factual）**：按 team-assembly 矩阵不设 scout/analyst 常设编制、critic 轻量 ×1；节点 2/3 输出与节点 6 的 `review.md` 为条件件：缺席合法当且仅当 question.md 研究类型字段在场且 journal 显式记账补偿把关。节点 1/4/5/8 输出件全类型必备。

## 回边版本语义（D17）

补研究 = 重入挖掘（最深重入点），输入追加"范围锁定"（§Decisions 行），输出 final/ v(n+1) ——**扩张 +1**；修订表述 = 原位改 final.md 当前版，**不回节点、版本号不变**；结构性重构 = 另起新 bundle。HITL1 永不重开。机械把守 = node-gate 门④：final/vN（n≥2）在场 → §Decisions 须含 vN 行。
