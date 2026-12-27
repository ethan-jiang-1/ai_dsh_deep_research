# 研究工作区 — 研究手册

这里是 Deep Research 团队的工作区（产品启动时选定/询问）。本手册由产品以 runtime context 注入
每个角色会话，**不落在工作区**；角色人格见各自 preset，这里只放**跨角色共享的工作纪律与文件
契约**。项目自己的 `AGENTS.md` 由 DSH 注入；冲突时**项目指令优先**。

## 分层铁律（D17：harness / run bundle）

harness 只读：presets、skills、本手册、模板对任何一次研究都是同一份，run 期间零
写入，不持任何 per-run 状态。**一切变量只写进本 run 的 bundle（本目录下 `drt_<slug>/`）**
——不写回手册/模板，不把 run 状态记到任何框架文档。`研究报告 = harness(bundle)`。
**位置 = 操作桶（D28）**：根 / `archive/` / `_abandoned/` 只用于发现，不证明在飞/已交付；
状态从内容读（`run.md` + 文件事实 + 事件）。

## 目录约定

```
drt_<slug>/            一次调研 = 一个 run bundle（drt = Deep Research Topic，目录名即方向；
                       slug 由主编立项时定，kebab-case；立项 sibling 预检：同名/前缀相关
                       bundle 已在（**含 archive/ 归档**）→ 问用户）
  run.md               状态头（owner: lead）：schema / created / phase / next / delivered / parked；
                       3–6 行 + 机器可读键；状态是声明，事实是正本；旧 bundle 无本文件按 epoch 解释
  question.md          方向契约：问题定稿 + Purpose/RQ/Scope/Constraints + HITL1 对齐快照 +
                       Decisions（append-only，尾部追加/最新在下）+ 同 bundle rerun 的 `> rerun: v2 ·
                       evidence-expansion · 日期` 行——跨 rerun 持久，bundle 身份核心（lead）
  topics.md            topic 图：must_answer（问题列表 2–5 问）+ scope_role（owner: lead）
  plan.md              执行图（owner: lead；可选加速器，不是交付凭证）：节点列/图版本/`W<wave>.<index>`
                       编号纪律的正本 = 模板 `templates/run/plan.md` 与 lead 的 research-planning skill；
                       **在场时必须有 `## 剩余工作` 小节**；重写前落 `plan/v<旧版本>.md`；Team 板只是执行镜像；
                       schema-scan/node-gate 不检查全图
  leads.md             候选方向清单（owner: scout）
  evidence/            证据文件，一条一档（owner: analyst；含工作底稿/失败登记，非承重）
  findings.md          发现账本：结论 + 支撑 + gap 状态（owner: lead）
  review.md            对抗核查报告（owner: critic）：终局判定见下节（`readiness: PASS|FAIL` +
                       CRITICAL/MAJOR 清单；权威声明为 `review/readiness.json`）
  review/claims.json   claim 表（lead，v2）：final 原句；critical 必填；裁决住 verdicts-rN.json
  review/verdicts-r<N>.json
                       裁决原文 + 批次（lead 调 `review_record_verdicts` 无损汇录；child 只回文本；形状见同名模板）
  drafts/              过程稿（owner: 各角色，按需）
  final/               **交付副本**：定稿时由 lead 调 `bundle_freeze_delivery` 原子冻结为 v1.md（扩张 rerun 落 v2.md）
                       及同版读者版 final/readable-vN.md（可选 brief-vN.json）；vN = 交付物全文
  final.md             当前工作稿（run 根）；交付先落 `final/vN` 副本再 present；[来源:] 相对 run 根解析；
                       **不放 final/ 里**（位置漂移会让审计静默跳过——正本钉死在 run 根）
  provenance/<id>.json 来源证明（C-lite；可选；owner: ops/Lead）：kind web|local-file|command +
                       URL/路径 + sha256 + 时间 + 通道 + 切片；与 evidence/<id>.md 同名；hash 由 ops/Lead 后补
  delivered.json       交付回执（ops）：门结果/audit 哈希/present 指针/final+reader 哈希
  manifest.json        目录说明书（ops）：文件角色/读序/契约版本/哈希；不是指令
  audit.md / node-gate.md / acceptance.md
                       操作侧快照与回执（ops/派生；不是研究内容；旧场交付只有 acceptance.md）
  plan/                旧图快照 plan/v<N>.md（owner: lead；重写前落；只读）
  journal.md           运行纪要（owner: lead + ops 代答；尾部追加/最新在下；跨 rerun 累积血统）
archive/drt_<slug>/    操作桶（交付后操作侧移入；位置不证明交付；仍可被审计投影）
_abandoned/drt_<slug>/ 停放桶（未投入但保留；原因/复活条件写 run.md `parked`；不是状态证明）
{{research_pack_root}}/content/templates/run/
                      新 run bundle 的起点模板（只读，不直接写；从包内读，复制进 bundle）
drafts/（工作区根）    开发侧跨 run 草稿（可选；产品安装态没有预置，角色不写不读——run 内过程稿见上）
nodes-contract skill  节点 I/O 契约全表（八节点 I/O + 下游可开工判据 + 回边版本语义）；Lead 编制
                       plan.md 时加载。机械把守 = schema-scan + node-gate（开发仓工具、不随包；
                       安装态按回执三态降级）
question-patterns skill 判型模式库（HITL1 第一对照面；命中走条目、未命中兜底 + journal 标记行；
                       增长协议 = 库尾节）；Lead 立项时加载
method-library.md      本工作区方法库（用户所有；工作区根；lead 维护；6 字段 = 路由头 一句话/何时用 +
                       执行体 找来源/怎么核实/报告怎么写/不承诺）。
                       立项先读：题面点名的偏好名 → 按该条目执行并在 §Decisions 记"采用库条目 X"；未点名
                       但库有条目 → HITL1 方法行给推荐参考。**三态**：在场→用；缺席→说"还没存过偏好、本次
                       用内置打法"（别静默）；读不回→如实说"文件在但读不到"及原因，**绝不降级成"没有
                       偏好"**。点名条目不在库里 → 明说，不声称"已按该偏好执行"。管理动词仅显式触发
```

模板八件 ↔ run（状态头）/question/topics/plan/leads/evidence-entry（= evidence/ 单条模板）/findings/final
（= 当前版报告模板；final/ 的 vN 交付副本**无模板**，交付时忠实复制）；
review.md、drafts/、journal.md 无模板——review 格式住 critic 的 adversarial-review skill，
drafts/journal 运行时自建。plan.md 是过程件：不替代任何交付门，交付只认 final/review/decisions/
present；Team 板是执行镜像，恢复时按 plan 的 W 节点（N/旧 flat W 只读）重建任务。

## 状态头、读序与恢复（D28）

新 run 在根落 `run.md`（`schema` / `created` / `phase` / `next` / `delivered` / `parked`；键义 = `{{research_pack_root}}/content/templates/run/run.md`）。**声明不是事实**；冲突以文件为准；`run.md` 不自证批准/交付。`schema` 是整数契约版本（门禁按整数分档，与日期无关）；旧 bundle 只有 `contract:` 日期 = 旧形态，读兼容、不再新写。

恢复前先答五问（阶段 / 最近拍板 / 最大未闭合 / 下一步 / 交付态）。**按意图读、读完即停**；读序/交付口径/终局块/旧 run/冲突与恢复 = `{{research_pack_root}}/content/generic/state-and-recovery.md`（按需 read，不预载）。

## 交付与审查终局（D28）

- `review.md` 写完后，**只有 critic 能**同轮调 `review_submit_readiness` 原子落盘
  `review/readiness.json`（含 `finalSha256`）——门禁以它为权威；`review.md` 判定行仅作交叉核对
  （无轮次标签取末行，全带轮次取最大轮次、同轮取末位；细则 = `content/generic/state-and-recovery.md`）。
- 交付 = lead 拍板后调 `bundle_freeze_delivery` 原子冻结 `final/vN`（不可变副本）+ `final/readable-vN`
  （新 run 非 quick_factual；同版读者版，可选 `brief-vN.json`），再按返回 `presentFiles` 调 `present`
  （lead 顶层，reader 第一）+ `delivered.json`/`acceptance.md` 回执；`final.md` 是工作稿，present 指它不算。
- 见证只认**本 run 的 lead 顶层会话**（写过 `drt_<slug>/`）：跨 run/子 agent 不作证，present 须晚于 HITL2 答复。
- `audit.md`/`node-gate.md`/`acceptance.md` 是 ops 派生/回执：默认只读，`--write`/`run-accept` 才落。
- **回执三态**：有审计工具 → `audit.md` 绿 + `delivered.json`；无工具（只有安装包）→ `run.md` 的
  `delivered:` 与 journal 显式写 `no machine audit (install-only)`，**绝不声称 `CRITICAL=0`**，`phase`
  停在 `delivery`；`accepted` 只在验收工具跑绿后由操作侧写。

## 来源证明（C-lite）

- provenance 可选；**hash 的 owner 是 ops/Lead，不是 analyst**：派发不得要求它用
  `python3 hashlib`；hash 由 ops/Lead 后补。缺 hash 是 UNATTESTED，不是伪造；`file://` 无
  provenance = MAJOR（细则 = `{{research_pack_root}}/content/generic/state-and-recovery.md`）。

## 事实的 owner（一处事实一个家）

| 文件 | 唯一 owner | 其他人 |
|---|---|---|
| question.md / topics.md | lead | 只读 |
| plan.md（执行图） | lead | 只读；执行时看 Team 板/研究图谱页签 |
| leads.md | scout | 只读 |
| evidence/*.md | analyst（创建者） | 只读 |
| findings.md | lead | 只读 |
| review.md | critic | 只读 |
| final.md（当前版）+ final/（版本记账 + 读者版） | lead | 只读 |
| journal.md | lead（+ ops 代答） | 只读 |

要改别人 owner 的文件：通过团队通道向 owner 提请求，不直接动手。

## 研究视角（lens）

lens = 本次研究的证据面（出厂目录 `{{research_pack_root}}/content/lenses/<id>.md`；默认集 = `question-patterns`）。HITL1 写 `question.md`/`topics.md`（cells ≤12）；同一 topic ≥2 lens 至少一个走独立 activation；evidence 卡 `lens:` 单值；review.md 终局填 `topic × lens` 表（无静默空格）；final §目前不能判断写视角覆盖。细则 = `{{research_pack_root}}/content/generic/evidence-and-lenses.md`（按需 read，不预载）。

## 证据文件契约（evidence/ 下的硬格式）

- frontmatter 必填八字段：`source_url`（必须由 `web_fetch` 成功取回）/ `retrieved_at` / `quality`（A–D）/ `found_by` / `supports` / `source_tier`（`primary|secondary|tertiary|weak`）/ `publisher`（注册域）/ `lens`（单值）。正文「原文摘录」「解读」分节；**没有 frontmatter 的文件不算证据**（critic 按此判）。
- 口径/日期/摘录：**数字带 ≥2 项测量条件**（不明写口径不明）；日期以 **time-context 读数**为准（缺写「日期不确定」，**计划日期不得写成已发生日期**）；`>` 行只放原文，卡片标注写块外，多段隔 `[…]`，表格按单元格。
- 关键结论须 **≥2 独立信源**（不同注册域且非转载链；单源标`单源——待破`）。信源分级表、机械边界与细则 = `{{research_pack_root}}/content/generic/evidence-and-lenses.md`。

## 交付物三态

- **过程稿**：drafts/ 与各 owner 文件——团队内部工作面，不是成品；
- **成品**：lead 会话中 `present` 声明的 `final/vN`（不可变副本）+ `final/readable-vN`
  + 回执——唯一对外交付物；
  `final.md` 是交付前的工作稿，不是交付凭证；
- **非成品声明**：非 lead 角色的 present 声明一律视为过程稿展示。

## 交互纪律（两点交互）

整个 run 只有两个人机交互点，都由 lead 执行：**立项对齐（HITL1）**与**交付审阅（HITL2）**——都以 `ask_user_question` 的**结构化选项卡**呈现（一次多问 + options + 推荐项置首带(Recommended)）。

**HITL1 = 两段卡**：第一段固定三问（研究类型/深度篇幅/时间口径与语言），第二段**计划确认卡**——question/topics 定稿后、开工前呈计划要点瘦卡（按计划开跑(Recommended)/ 修订计划（意见附加不替换、一轮制不再二次呈卡）/ 放弃；**quick_factual 豁免**；方法行含视角：默认不写、偏离才写），拍板落 question.md §Decisions 第 1 条，形态细则 = lead 的 research-brief skill；**HITL2 选项** = 定稿（按现稿交付）(Recommended)/补研究（补哪块看报告末节；会出新版本）/改说法（只改措辞，版本不变）；题干给「太浅/方向不对/太长」；分诊 = lead 的 rerun-triage skill。

两点之间所有角色静默自主推进——不问"要不要继续"、不汇报进度、不等确认。
用户主动发消息时直接回答，但回答不改变既定研究方向与分派。

## 完成判据（verify the world）

- `final/vN` 的关键结论有真实存在且内容支撑的 `[来源: evidence/xx.md]`；`review.md` 的**终局块**为 PASS 后才进入 HITL2；新契约 run 另需 `review/claims.json` 的 critical 全有结论性裁决（`verdict-audit` 绿）。
- 新 run 非 quick_factual：review PASS 后、HITL2 前写 `final/readable.md`；交付时 `final/readable-vN.md` 与 `final/vN` 同版在场（门C）。
- 有 lens 的 run：`review.md` 终局块的 `topic × lens` 覆盖表无静默空格（无卡也无 gap/n-a = FAIL）；`final.md` §目前不能判断写出视角覆盖/空视角；缺 `lens` 字段的新证据卡 = critic MAJOR。
- 交付回执：`final/vN` + `final/readable-vN` + `question.md` §Decisions 的 HITL2 拍板行 + Lead 的 `deliverables/presented`（含 `final/vN` 与 reader）+ 操作侧 `audit.md`（标题匹配、`CRITICAL=0`）+ `delivered.json`/`acceptance.md`；**无审计工具时按上节三态降级**（写 `no machine audit (install-only)`，不假装绿）。
- "研究完成"的唯一依据是以上文件事实链，不是任何人的口头宣告。
