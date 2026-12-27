# 判型模式库增长协议与修订记录（维护者按需阅读）

> 用途：离线收割 `journal.md` 判型痕、晋升/淘汰模式条目及查阅历史修订记录时，按需读取本文件；`question-patterns` 主体仅保留运行态立项所需内容。

## 增长协议（本库如何生长——防膨胀两道闸）

1. **落痕**（run 内，lead）：立项 journal 行固定携带判型结果——命中：
   `判型命中=P<#>`；未命中：`判型未命中：<题面特征一句话>；兜底=<三分法哪类/怎么派>`。
   两者都是收割原料（未命中 → 新条目候选；命中 → 条目效用计数）。harness 零写入
   （D17）——标记只落 bundle journal，**不写本库**。
2. **离线收割**（归档时，操作侧）：在**当前 run 的 workspace 根**（含 `drt_<slug>/` 的目录）执行
   `grep -rn "判型" . --include=journal.md` → 两张清单：未命中候选 + 各条目命中账。
3. **晋升门槛**：候选成为新条目须满足其一——**跨 run 复现 ≥2 次**；或**单次造成真实
   成本**（HITL1 返工 / §Decisions 方向修正 / 前提级发现推翻问题前提）。一次性未命中
   不进库，留给模型能力（兜底也兜库的整洁）。新条目入库标 `（留察）`，第二次命中才
   转正；条目**只写模型不知道的增量**——每段自问"值不值 token"，常识不进条目。
4. **淘汰**：条目连续 3 次收割零命中 → 移库尾"休眠条目"节（一行理由，不删——保留
   重启证据）；条目困惑信号不灵（命中但澄清没接住）→ 修订其第 5/6 段，同晋升通道。
5. **编典生效**：按六段骨架写/改条目 → 模型可见面变更跑 l4-lite 真模型档 →
   由 pack 维护者同步种子 → 随包发布。离线编典由强模型侧执行
   （Letta sleep-time 同构：记忆整理挂强档，在线执行留给任何档）。
6. **升级路径**：条目 >12 或本库 >500 行 → 拆一模式一文件 + 索引（渐进披露——启动
   只预载索引，命中才读条目全文）。
7. **修订记录**：条目新增/修订/休眠在库尾登记一行（日期 + 条目 + 一句话动因）。

## 休眠条目（连续 3 次收割零命中移此，不删）

（暂无）

## 修订记录

- 2026-09-29 | 建库 | 首批 8 条：三分法升级 ×3（P1/P3/P4）+ 真实语料 mined ×5（P2
  pricing×4 复现、P5 cn-us×3 复现、P6 siliconflow 前提级发现、P7 geometry-coaching、
  P8 release-watch）；增长协议吸收外部范式（留察/休眠/只写增量/渐进披露）。
- 2026-09-29 | 外部校准 | HITL1 接收/澄清调研折入：P4 思考路径绑 ACH 区分性证据、
  P8 绑指标/信号；澄清纪律与深度推荐依据（检索往返锚）进 research-brief skill；
  预测型（What-If）不抢跑，留给增长协议。
- 2026-10-05 | 收割 | mistral-api-model-list 命中 P2（清单档变体：多实体 × 字段矩阵，quick_factual 型，critic 在场）——复现 +1；编制条件性豁免全程正确（schema-scan 豁免注记 + 门L N/A）与 critic 在场各一，实证归合同漂移条。

## 历史种子来源（P1–P8）

- **P1 · 单点事实/状态核查**：种子 `drt_dsh-release-watch`（版本状态 + 转正判定）。
- **P2 · 数据表/价目核查**：种子 `drt_deepseek-api-pricing` / `drt_kimi-api-pricing` / `drt_qwen-dashscope-pricing` / `drt_zhipu-api-pricing`（跨 run 复现 4 次——本库最早的自证模式）。
- **P3 · 领域全景梳理**：种子 `drt_cn-llm-deep-research` / `drt_cn-dr-products`；三分法 `exploratory_map` 升级。
- **P4 · 断言验证**：三分法 `claim_verification` 升级。
- **P5 · 多维对比/差距**：种子 `drt_cn-us-cpu-gap` / `cn-agentic-parity` / `cn-us-open-model-ecosystem`（复现 3 次）+ 边界题 B1（CRDT vs OT）。
- **P6 · 尽调/评估**：种子 `drt_siliconflow-financials`（含「前提级发现」教训：主体已递表，问题前提部分失效，中途才挖出）。
- **P7 · 方法/方案指导**：种子 `drt_geometry-coaching`（家长陪学几何方案）。
- **P8 · 事态跟踪/时间线**：种子 `drt_dsh-release-watch` 后半问 + 边界题 B2（zod v3→v4 迁移生态）。
