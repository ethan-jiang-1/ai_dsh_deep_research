# 研究工作区 — 研究手册

本手册由产品以 runtime context 注入每个角色会话，**不落在
工作区**；角色人格见各自 preset，这里只放跨角色共享的工作纪律与文件契约。项目自己的 `AGENTS.md`
由 DSH 注入；冲突时**项目指令优先**。

## 状态头、读序与恢复

新 run 在根落 `run.md`（`schema` / `created` / `phase` / `next` / `delivered` / `parked`；键义 =
`{{research_pack_root}}/content/templates/run/run.md`）。**声明不是事实**；冲突以文件为准。`schema` 是整数契约版本。

恢复前先答五问（阶段 / 最近拍板 / 最大未闭合 / 下一步 / 交付态）。**按意图读、读完即停**；读序/
交付口径/终局块/旧 run/冲突与恢复 = `{{research_pack_root}}/content/generic/state-and-recovery.md`。

归档落 `archive/drt_<slug>/`。**位置 = 操作桶**：根 / `archive/` / `_abandoned/` 只用于发现，不证明在飞/已交付；状态从内容读（`run.md` + 文件事实 + 事件）。

## 交付与审查终局

- `review.md` 写完后，**只有 critic 能**同轮调 `review_submit_readiness` 原子落盘 `review/readiness.json`
  （含 `finalSha256`）——门禁以它为权威；`review.md` 判定行仅作交叉核对。
- 交付 = lead 拍板后调 `bundle_freeze_delivery` 原子冻结 `final/vN`（只读交付副本）+
  `final/readable-vN`，再按返回 `presentFiles` 调 `present`（reader 第一）
  + `delivered.json`/`acceptance.md` 回执；`final.md` 是工作稿，present 指它不算。
- 见证只认**本 run 的 lead 顶层会话**（写过 `drt_<slug>/`）：跨 run/子 agent 不作证，present 须晚于 HITL2。
- **回执三态**：有审计工具 → `audit.md` 绿 + `delivered.json`；无工具（只有安装包）→ `run.md` 的
  `delivered:` 与 journal 显式写 `no machine audit (install-only)`，**绝不声称 `CRITICAL=0`**；
- **操作侧专属产物（禁任何角色裸写）**：`delivered.json`、`audit.md`、`node-gate.md`、`acceptance.md`、`manifest.json`、`protocol-audit.md` 由操作侧 `run-accept` 与审计工具落盘，护栏硬拦通用写工具手造或篡改。

## 来源证明（C-lite）

- provenance 可选；**hash 由 Host/ops 后补**（缺 hash 是 `UNATTESTED`，不是伪造；`file://` 无 provenance = MAJOR）；比例、份额与排名计数统一调用 `research_calc`。

## 证据文件契约

方法库：未存偏好→「用内置打法」。
事实的 owner：question.md→Lead；leads.md→Scout；evidence/→Analyst；findings.md→Lead；review.md→Critic；final.md（当前版）+ final/（版本记账 + 读者版）→Lead。证据字段：source_url retrieved_at quality found_by supports source_tier publisher lens

模板 = `{{research_pack_root}}/content/templates/run/`（含 evidence-entry）；节点 I/O = nodes-contract skill。

细则 = `{{research_pack_root}}/content/generic/evidence-and-lenses.md`；关键结论须 **≥2 独立信源**（不同注册域且非转载链；单源标`单源——待破`）。

## 交互纪律（两点交互）

整个 run 只有两个人机交互点，都由 lead 执行：**立项对齐（HITL1）**与**交付审阅（HITL2）**——都以
`ask_user_question` 的**结构化选项卡**呈现（一次多问，推荐置首）。

**HITL1 = 两段卡**：第一段固定三问（研究类型/深度篇幅/时间口径与语言），第二段**计划确认卡**——
question/topics 定稿后、开工前呈计划瘦卡（按计划开跑(Recommended)/ 修订计划（一轮制）/
放弃；**quick_factual 豁免**），拍板落 question.md §Decisions 第 1 条；
**HITL2 选项** = 定稿（按现稿交付）(Recommended)/补研究（补哪块看报告末节；会出新版本）/
改说法（只改措辞，版本不变）（冻结前原位改工作稿；一旦 `final/vN.md` 已冻结须经 `bundle_freeze_delivery` 升版 `v(N+1)`）；题干给「太浅/方向不对/太长」。

## 完成判据（verify the world）

- `final/vN` 的关键结论有真实存在且内容支撑的 `[来源: evidence/xx.md]`；`review.md` 的**终局块**为 PASS
  后才进入 HITL2；新契约 run 另需 `review/claims.json` 的 critical 全有结论性裁决（`verdict-audit` 绿）。
- 新 run 非 quick_factual：review PASS 后、HITL2 前写 `final/readable.md`；交付时 `final/readable-vN.md`
  与 `final/vN` 同版在场（读者版合同校验）。
