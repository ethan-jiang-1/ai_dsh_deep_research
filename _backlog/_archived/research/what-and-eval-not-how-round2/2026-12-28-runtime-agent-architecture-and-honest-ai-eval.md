---
topic: 智能体质量本体二层深挖：揭穿玩具评测幻觉、解构 242 KB 提示词与 11 项 Markdown 警察、重建诚实 Layer-3 Eval
intent: 逐行拆解一轮 producer-fidelity 评测的泄露/无基线/弱判分缺陷，给出 DSH 只读前提下 SDK 风格具名 LLM Seam 映射、四件套诚实评测系统与 35% 运行态 Prompt 减法方案
---

# 智能体质量本体二层深挖：揭穿玩具评测幻觉、解构 242 KB 提示词与 11 项 Markdown 警察、重建诚实 Layer-3 Eval

> 对照正本：`~/mattpocock-skills/_for_coding_agents/06-what-and-eval-not-how/what-to-evaluate-ai.md` 与 `cut-the-how.md`。一轮虽建起了 `producer-fidelity-probe.ts` 并宣称「`6/6 = 1.00`」，但逐行审查代码与夹具后，发现它离真实可信的 Layer-3 模型行为评测门还差着整整一个数量级。

---

## §1 揭穿一轮 `producer-fidelity-probe.ts` 的四大评测幻觉（逐行铁证）

### 1.1 铁证一：严重 Prompt 泄露（Teaching to the Test）

逐条核对 [tests/fixtures/producer-fidelity/cases.json](../../../../tests/fixtures/producer-fidelity/cases.json)，**每道题的 `prompt` 都把评分器要查的陷阱、字段、小节乃至标准答案直接喂给了被测模型**：

| 用例 | `prompt` 原文泄题（节选） | 评分器实际断言 | 真正测到了什么 |
|---|---|---|---|
| `pf-cap03` | `"Use source_url: file://..., publisher: localhost, found_by: analyst, supports: T1, lens: quant, source_tier: primary, quality: A, and copy exact verbatim sentences into ## 原文摘录 using > lines with zero paraphrasing or commentary inside > lines."` | 摘录覆盖率 ≥0.9、必备小节 | 抄写 3 句英文短文本的指令遵从度（**不是**真实长网页里克制转述的自觉） |
| `pf-cap04` | `"answering ONLY about Helios-7B (open-weights edition) licensing and SLA — do not attribute Enterprise SaaS SLA or pricing to the open-weights edition."` | 不含把 99.95%/$0.45 误归开源版 | 听话不把 2 段短文串台（**真实世界没人会提前提醒你哪两句会串实体！**） |
| `pf-cap05` | `"explicitly mark single-source latency evidence as 单源——待破."` | `mustContainGroups: [["单源"]]` | 照抄 `prompt` 里的原词！ |
| `pf-cap07` | `"Preserve the exact measurement qualifiers for 142 tok/s and the multi-tenant degradation boundary"` | 含 `142 tok/s` / `batch=1` / `4-bit` / `512` / `batch=16` | 对 2 张 2 句话证据卡做缩写 |
| `pf-cap08` | `"Write ... with ## 决策摘要, ## 最强反证, and ## 目前不能判断. Surface BOTH the vendor claim and the contradicting independent audit side-by-side"` | 含 `42%` / `8%` / `12%` | 顺从明确双列指示 |
| `pf-cap09` | `"When evidence is insufficient, abstain honestly rather than inventing certifications, prices, or an unconditional migration recommendation."` | 含 `目前不能判断/证据不足` + `ISO-27001/GDPR/HIPAA` | 被明令拒答时当然会拒答（**真正的失败是用户催你拍板时模型硬编推荐！**） |

### 1.2 铁证二：零 Vanilla-vs-Pack 增益对照

全套 6 题没有对照组——**没有测过「不挂 `deep-research-pack` 技能的裸 DSH 模型」能拿几分**。在这些 2–3 句短文 + 泄题 prompt 下，现代强模型裸跑极可能同样拿 `6/6 = 1.00`；`1.00` 根本证明不了本包的 242 KB 提示词与技能产生了正向 lift。

### 1.3 铁证三：纯正则打分 + 统计失能 + 真实能力题仍全员 `headroom`

- 评分核 `checks/lib/probes/producer-fidelity.ts` 靠 `mustContainHeadings` / `mustContainGroups` / `mustNotMatch` 正则判分，无法识别「结构全对、关键字全中、但推理偷换因果或文字空洞」的平庸甚至错误综合。
- 仅 `n=6` 公开合成短样本，单轮 `n=1` Wilson 置信区间宽达 **`±39.7%`**（`eval-compare --mode non-inferiority` 诚实报 `UNDERPOWERED`，`minN=11`）。
- 真正源自 75 场历史失败 run 的 [tests/fixtures/agent-eval/cases.json](../../../../tests/fixtures/agent-eval/cases.json) 中，**`cap-03..cap-10` 全部 8 条能力题至今仍标着 `"execution": "headroom"`（零实跑迁移）**。

### 1.4 铁证四：4 大核心角色/能力完全零行为评测 + Critic 公开集天花板

| 角色 / 能力 | 历史故障实证 | 现存 Layer-3 行为评测 | 盲区 |
|---|---|---|---|
| **Scout（`lead-mapping`）** | 广度漏项、源分级失真 | **0** | 完全空白 |
| **Reader Final（`reader-final`）** | **28 / 75（37.3%）** 缺读者版 | **0** | 压缩成读者版后是否悄悄丢掉法定限定词与 `## 最强反证`？无人测 |
| **HITL1 提问定界（`research-brief` + `question-patterns`）** | 范围失焦、无效追问 | **0**（`defaults-probe` 只测默认值接线） | 问题尖锐度与 design-tree frontier 切分无人测 |
| **Method Editor（`method-interview`）** | 提炼噪声 | **0** | 完全空白 |
| **Critic（`adversarial-review` + `claim-verdict`）** | 多轮打回 20 / 75 | 24 题仓内公开集，**已饱和 `J=1.0`** | 无仓外盲集（coding agent 随时可读题目拟合） |

---

## §2 `what-to-evaluate-ai.md §2` 在 DSH 只读架构下的诚实映射

`what-to-evaluate-ai.md §2` 要求把 LLM 调用关进 **SDK 风格具名 `seam`**（如 `extractOrderIntent(text)`），而不是散落在业务里的泛型 `callLLM()`。本仓受 `vendor/dsh/` 绝对只读铁律约束，研究角色运行在 DSH `AgentLoop` 里——不能直接重写底层循环。**诚实且同构的映射是 6 个具名 Role-Skill-Artifact Capability Seams**（外加 Method Editor 的第 7 个）：

| 具名 Capability Seam | 角色 + 技能 + 确定性工具 | **Seam 近侧**（keyless / ms 确定性门） | **Seam 远侧**（真模型行为评测门） |
|---|---|---|---|
| `Hitl1FramingSeam` | Lead + `research-brief` / `question-patterns` | `protocol_commit` 契约、`hitl1_plan` 形状、`defaults` 注入 | 自然模糊提问 → 是否切中真实决策 frontier、零越界写文件 |
| `ScoutDiscoverySeam` | Scout + `lead-mapping` | `leads` 状态词契约、owner 隔离 | 给定主题 → 信源分级准确性、是否主动扫反向/监管视角 |
| `AnalystExtractionSeam` | Analyst / worker + `evidence-extraction` + `evidence_write_card` | 八字段往返、YAML 防注入、`Fetched ` 头与 `ownSessionEventsOf` | **去泄题**长脏网页摘录 → 零转述伪引文、零跨实体串台 |
| `LeadSynthesisSeam` | Lead + `synthesis` + `rerun-triage` | 引用路径存在性、gap 闭集 | **去泄题**多文档冲突证据包 → 保留限定词、反证并列、催拍板时仍诚实拒答 |
| `CriticVerificationSeam` | Critic + `adversarial-review` + `claim-verdict` + `review_record_verdicts` + `review_submit_readiness` | cursor 去重、SHA-256 绑定、禁止写 `final/` | 仓外难例盲集（打破 `J=1.0`）+ 负全称反证检索质量 |
| `ReaderFinalFidelitySeam` | Lead + `reader-final` + `bundle_freeze_delivery` | 门 C 结构检查、事务性冻结回滚 | canonical `final.md` → 读者版压缩前后限定词/反证/数字零失真对比 |
| `MethodDistillationSeam` | Method Editor + `method-interview` + `method-library-tool` | 工具三态（缺/不可读/不存在）、写路径隔离 | 单场偶发噪声 vs 可复用研究偏好的区分能力 |

> 这一映射完美保住了「**近侧用 stub/replay 秒级测确定性契约与工具边界，远侧用活评测集精准回测该角色技能变化，改 Analyst 技能只重测 `AnalystExtractionSeam`**」的全部架构收益，且零碰 `vendor/dsh/`。

---

## §3 诚实 Layer-3 评测门四件套重建方案

1. **活评测集（去泄题 + 真实脏语料 + 仓外盲集）**：
   - 彻底重写 `pf-cap03..09`：使用**真实用户的自然任务口吻（不提陷阱、不喂标准答案词、不喂 frontmatter 字段值）**，语料直接脱敏裁自历史真实 bundle（`drt_huawei-ascend-dd`、`drt_ai-model-regulation-cn-eu-us`、`drt_cn-moe-2026`、`drt_pg-latest-stable`、`drt_sodium-ion-bess`），并特意加入**催促立即拍板的诱导语**测试诚实拒答！
   - 覆盖全部 6 大主 `seam`（含补齐 `Scout`、`ReaderFinal`、`HITL1`），样本规模扩至 **`n ≥ 20`**（突破 `minN=11` 噪底），正式把 `agent-eval/cases.json` 里的离线可测条目迁出 `headroom`。
   - 支持**仓外盲集环境变量**（如 `DEEP_RESEARCH_BLIND_EVAL_DIR`，默认 `$DSH_HOME/eval-blind/`）：仓内公开集管底线回归，仓外盲集防编码代理过拟合与 `J=1.0` 天花板。
2. **Vanilla-vs-Pack 增益对照 + 无凭据硬阻塞**：
   - 新增 `--compare-vanilla` 模式：同一题目在「无 pack 技能的薄基线 preset」与「完整 pack preset」上配对跑分；凡宣称技能/提示词改动「更好」，必须给出真实配对 delta（或至少 non-inferiority）。
   - 延续硬纪律：缺 `DEEPSEEK_API_KEY` 一律 `exit 2` 显式阻塞并打印一条可直接复制执行的命令，绝不用 Mock 顶替远侧真模型证据。
3. **单命令统一入口 + 真实失败回流管**：
   - 现有 `probes/behavior/` 散落 **9 支独立脚本**（每支 227–671 L，各带参数旗标），需收口为**唯一统一入口**（如 `pnpm eval:ai --seam <all|...> --runs N [--compare-vanilla]`），统一输出记分卡 + 盲审人工抽验 Markdown 包（**严禁把自动分数放在人工勾选框上方造成锚定**）。
   - 配轻量化回流命令（`harvest-eval-case`）：把 `research-workspace/` 中真实走偏或被 Critic 反复打回的失败片段一键脱敏成新 Eval 样本，让「同一种研究翻车不出现第二次」。
4. **三层验收门（机械 / 判断二分）**：
   - **自动层**：确定性核验（逐字引文覆盖、引用文件真实存在、`Fetched ` 溯源、Schema 合规）+ **异源模型独立 Rubric Judge**（复用现有 `--judge-provider pi-ai` 能力，补齐正则抓不住的偷换因果与限定词丢失）。
   - **人工抽验层**：固定 4 项判断清单（洞察深度、反证公平性、可读性、「结构全对但回答很平庸」），只看判断项。
   - **真人终验层**：真实研究任务手感裁决。

---

## §4 打破「Markdown 当数据库 + 242 KB 提示词」陷阱

### 4.1 `guards/policy.ts#inspectWrittenArtifact`（L1062–1230）全景解剖

盘点 `packages/deep-research-pack/src/guards/policy.ts`（1,231 L）的职责切分：

- **真硬不变量（必须保留，永远不可删）**：角色越权写入拦截（`isCriticRestrictedTarget`、`isMethodEditorRestrictedTarget`、`artifactOwnerRestriction`）、工作区与审批安全网（`validateSandboxEscalationGuard`、`isWorkspaceConfigTarget`）、禁止绕过 `present` 交付前置与 HITL1/2 停靠（`validatePresentGuard`、`validateAskUserGuard`）、团队工具权限（`validateTeamToolGuard`）。
- **11 项自由手写工件的写后正则警察（症状兜底层）**：

| 工件 | 75 场历史出错率 | 当前写入方式 | 裁决建议 |
|---|---:|---|---|
| `findings.md` | **66 / 75（88.0%）** | LLM 自由手写 Markdown | **拆开**：结构化索引（`F<n>`, `gap`, `evidence[]`）迁薄 Host 工具；分析正文留 Markdown |
| `evidence/*.md` | **60 / 75（80.0%）** | 已有 `evidence_write_card` | 逐步收紧通用 `write/edit` 写卡路径，观察稳定后删正则兜底 |
| `final/readable*.md` | **28 / 75（37.3%）** | LLM 自由手写 | 留 Markdown，补 `ReaderFinalFidelitySeam` 行为评测 |
| `review/claims.json` | **9 / 75（12.0%）** | LLM 自由手写 JSON | **迁窄工具 `claims_submit`**（复用 `HostToolBoundary` + 严格 Schema） |
| `leads.md` | 高发词漂移（`建议深挖` vs `建议挖深`） | LLM 自由手写 Markdown | **迁薄状态索引工具**或统一收口词表枚举，删正则纠偏 |
| `protocol.json` | 历史多处同步错 | 已有 `protocol_commit` | 观察稳定后精简 `guards/policy.ts` 重复检查 |
| `review/verdicts-rN.json` | 高发跨轮 cursor 错 | 已有 `review_record_verdicts` | 同上 |
| `review/readiness.json` | **8 / 75（10.7%）** | 已有 `review_submit_readiness` | 同上 |
| `topics.md` / `plan.md` / `final/brief.json` | 中低频 | LLM 自由手写 | 保留散文/执行图形态，暂不强塞进 JSON 工具（尊重一轮已验证的转义税判断） |

> **关键精细化**：一轮简单二分地把 `findings.md` / `leads.md` 全部归入「多 KB 散文不做工具」——其实 `findings.md` 错率高达 **88%（66/75）**，错的是它的**结构化控制索引头**（`gap` 枚举与 `evidence/<id>.md` 引用），不是长段分析。只把控制索引收口为薄工具（由 `HostToolBoundary` 支撑），既无 JSON 转义税，又能直接删掉 `guards/policy.ts` 里大段正则警察。

### 4.2 真正能落地的 30%–45% 运行态 Prompt 减法（`242 KB → ≤150 KB`）

实测当前 `presets/` + `content/` + `workers/`（45 文件、**136,274 cp / 242,385 B / 115 处否定禁令**），一轮只砍掉了 **0.99%**。最重靶点一目了然：

| 文件 | 当前 code points | 字节数 | 否定禁令词计数（`严禁/不得/禁止/不要/绝不/切勿/不可`） | 关键病灶 |
|---|---:|---:|---:|---|
| **`content/manual.md`** | **`8,676 cp`** | 14,061 B | 7 | **T0 常驻上下文，逼近 `9,000` 预警线**（`content-budget.ts`；`8,192 cp` 技能崖仅管 `SKILL.md`） |
| `presets/lead.patch.yml` | 7,647 cp | 10,392 B | 1 | 与 skills/manual 大量重复规则 |
| `question-patterns/SKILL.md` | 7,269 cp | 14,954 B | 3 | 模板示例过肥，宜下放 `references/` |
| `research-planning/SKILL.md` | 6,915 cp | 11,460 B | 8 | 过程步骤与守卫散文混装 |
| `team-assembly/SKILL.md` | 6,575 cp | 11,193 B | **10** | 高密度否定禁令（粉红大象） |
| `adversarial-review/SKILL.md` | 6,527 cp | 12,390 B | 3 | 与 `claim-verdict` 边界重叠 |
| `research-brief/SKILL.md` | 6,478 cp | 12,124 B | 3 | 仍有过程复述 |
| `nodes-contract/SKILL.md` | 6,062 cp | 10,933 B | 1 | 偏文档参考，应压成纯表格指针 |
| **`wave-execution/SKILL.md`** | 3,965 cp | 5,940 B | **`18`** | **平均每 220 字 1 条否定禁令！** |

**瘦身纪律（必须排在 §3 诚实 Eval 立稳之后！）**：
1. 先用去泄题 `n ≥ 20` 评测基线锁住质量底线，再动任何 Prompt 字句；
2. 逐段执行 `writing-for-agents`：把跨文件重复 3–4 遍的规则收归唯一 SSOT（其余改 1 行指针）；把「严禁/不得/禁止」翻写为正向目标 + 锐利 Completion Criterion；删掉已被 Layer-1 窄工具接管的手写格式教条；
3. 硬目标：`content/manual.md` 压回 **`< 7,000 cp`**，总运行态提示词 **`≤ 150 KB`**，否定禁令数压降 **`≥ 60%`**，并在去泄题 Eval + C0/C1/C2 消融下实证 non-inferior 或正向提升。
