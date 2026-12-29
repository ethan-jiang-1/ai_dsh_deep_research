---
topic: 运行态智能体质量思路四大错位、Eval v3 泄题/假绿真相与 5 场真实 run 取证（HEAD eb66fdcd）
intent: 用真实提示词字节、评测报告原始输出与 research-workspace/ 真实研究包证据，正面回答「智能体质量思路哪里根本没想对」
---

# 智能体质量思路四大错位、Eval v3 真相与真实 run 取证

> 核验基线：`HEAD eb66fdcd`（2026-12-30），对照 `~/mattpocock-skills/_for_coding_agents/06-what-and-eval-not-how`（`what-to-build.md`、`what-to-evaluate-ai.md`、`cut-the-how.md`）。本文件直指 Wave D 之后仍未解决的根本质量错位，不重复 Wave D 已修的 `seamScope` 泄题与沙箱仓根越界。

---

## §1 四大根本错位诊断（核心命题）

### 错位 1 · 以「公文合规模板」冒充「研究智能」

直读 `runtime/eval-reports/eval-ai-v3-postfix.json`（Run 3，DeepSeek 官方，26 题配对）：
- 仅有 5 行格式说明、零研究方法论、零技能、零守卫的 **`schema-only` 基线已经全过 `synthesis 5/5`、`reader 4/4`、`scout 4/4`、`method 3/3`**（`17/26` 为 `bothPass`，且在 `me-01` 击败 `pack`！）。
- `pack` 的全部 8 条独赢（`ev-01..04`、`h1-01/02/04`、`tr-01`）仅源自**窄工具自动填充 frontmatter 字段**（`evidence_write_card` 代填 `publisher`/`lens`）或**本包专有流程仪式**（`quick_factual` 也强制弹 `ask_user_question`、`(Recommended)` 后缀、缺库固定话术、≤2 项重跑选项）。
- **结论**：目前 **0 项证据**证明我们的 `169 KB` 提示词/技能体系在「深度综合、跨源冲突裁决、算术核对、洞察判断力」上优于一个极简提示词！

### 错位 2 · 僵化结构门禁反向扼杀真实产品价值与英文交付

[readable-schema.ts](../../../packages/deep-research-pack/src/lib/run/readable-schema.ts) 硬编码：
- **6 个逐字中文 H2 标题**（`结论`、`为什么`、`这对你意味着什么`、`什么会改变这个结论`、`目前不能判断`、`依据与延伸`）；
- 首段强制含 **`"以 canonical 为准"`**；
- **`4,500` 字 / `180` 行硬顶**。

双重实害：
1. **彻底阻断英文研究交付**：尽管 `research-brief` 支持 `language: en`，任何英文读者版调用 `bundle_freeze_delivery` 都会被门 C 硬拒。
2. **会硬拒本仓用户最满意的真实读者版**：`research-workspace/drt_cn-us-table-tennis/final/readable-v1.md`（`5,621` 字、定制新闻式小标题）正是用户否决 v1 僵化产出（原话：`"最后出来的样子不行，尤其是读者版"`）后重做出的佳作——按当前门 C 会直接判红拒冻！

### 错位 3 · 叠加硬守卫后不删过程 HOW 散文（`169,233 B` / 47 文件）

全角色实时上下文载荷与否定句（`不要/禁止/严禁/不得/勿/别`）统计（纯散文 `113,653 B`）：

| 角色 | 常驻（Persona + Manual） | 技能 + Refs | 通用文档 | 最大总载荷 | 否定句数 |
|---|---:|---:|---:|---:|---:|
| **`lead`** | `8,181 B`（`lead.patch.yml` `3,814 B` + `manual.md` `4,367 B`） | `61,105 B`（12 文件） | `6,980 B` | **`76,266 B`**（+ 模板 `22.6 KB` + lens `8.8 KB`） | **`136`** |
| **`scout`** | `7,115 B`（含**完整** `manual.md`） | `4,197 B` | `3,153 B` | `14,465 B` | `11` |
| **`analyst`** | `5,892 B`（含**完整** `manual.md`） | `8,839 B` | `3,153 B` | `17,884 B` | `22` |
| **`critic`** | `6,046 B`（含**完整** `manual.md`） | `7,357 B` | `6,980 B` | `20,383 B` | `24` |
| **`method-editor`** | `2,623 B`（排除 manual） | `7,212 B` | `0 B` | `9,835 B` | **`43`（`4.3/KB`！）** |
| **`research-worker`** | `1,885 B`（过滤版 manual） | `8,307 B` | `0 B` | `10,192 B` | `9` |
| **`research-wave`** | `1,766 B`（过滤版 manual） | `4,729 B` | `0 B` | `6,495 B` | `18` |

五类违反 `cut-the-how.md` 的现行实证：
1. **`manual-filter.ts` 漏过滤三大研究角色**：[manual-filter.ts](../../../packages/deep-research-pack/src/content/manual-filter.ts) 第 7 行仅对 `research-worker`/`research-wave` 裁切 Lead 专有章节；`scout`/`analyst`/`critic` 每轮仍背整份 `4,367 B` `manual.md`（含 HITL1/HITL2 选项卡、冻结、`delivered.json` 与旧场恢复等永不调用的散文）。
2. **粉红大象禁令禁止未挂载工具**：[method-editor.patch.yml](../../../packages/deep-research-pack/presets/method-editor.patch.yml) 花 43 条否定句警告勿调 `web`/`fs`/`subagent`/`session-query`/`team_task_*`，但它根本没挂这些工具；4 处重复禁止用 `python3 hashlib`/`sha256`（全包无 bash 工具，且窄工具已在 Host 计算哈希）。
3. **技能目录误曝**：[analyst.patch.yml](../../../packages/deep-research-pack/presets/analyst.patch.yml) persona 禁止自行发起 workflow，却通过 `presets/analyst/skills` 将 `wave-execution/SKILL.md`（`4,729 B`）暴露给了 Analyst。
4. **坏指针与直接自相矛盾**：[artifact-codec.ts](../../../packages/deep-research-pack/src/lib/run/artifact-codec.ts) 第 206 行 `[guard:brief-schema]` 提示 Lead 参考 `reader-final` skill 里的 `brief.json` Schema，但 [reader-final/SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/reader-final/SKILL.md) 根本没有该 Schema；`lead.patch.yml:26` 与 `manual.md:51` 仍宣传 `改说法（只改措辞，版本不变）`，与 `FROZEN_FINAL_BARE_WRITE` 强制升 `v(N+1)` 直接冲突。
5. **半迁移双路径 + 手工 12 列 DAG + 内部开发代号泄漏**：`evidence/*.md`、`leads.md`、`findings.md` 仍同时允许窄工具与裸写，迫使技能同时教工具参数和手工 Markdown 回退语法；`plan.md` 要求 LLM 手工维护 12 列 Markdown DAG 与 `plan/vN.md` 快照；随包文本仍泄出 `BUG-857/508/495`、`D17/D18/D28`、`DSH 0.2.2`、`schema-scan`、`node-gate`、`门C` 等面向安装用户毫无意义的开发代号。

### 错位 4 · 玩具天花板评测 + 隐蔽泄题 + 正则假绿 + 336 KB 不可用盲审包

1. **`critic-calibration`（`J=1.00`）仍在泄题并掩盖 50% 四分类错误**：
   - [judge-calibration.ts](../../../checks/lib/probes/judge-calibration.ts) 第 696–712 行 `detectCalibrationSourceLeakage` **仅检查 `fetched_source_text`**，而第 674 行 `buildCalibrationPayload` **仍把 `evidence_excerpt` 完整发给 Critic**！`tests/fixtures/critic-calibration/cases.json` 中 `cal-11/17/18/20/23` 的 `evidence_excerpt` 仍直接包含剧透诊断（如 `「未检查 SDK 近期变更；反证：openai-python PR #3888」`、`「面板来源仅为 apifox.com 博客转述」`）。
   - `runtime/eval-reports/critic-cal-deepseek-n3.md` 显示 **14 个拒稿样本中有 7 个（50%：`cal-11/14/19/20/21/22/23`）四分类判定错误**（将 `partially_supported`/`unverifiable` 判成 `unsupported`），被二元折叠 `shouldReject=true` 全部洗成 `J=1.00`。
2. **`eval-ai --multi-round`（`9/9 score=1.00`）非真多轮且喂答案**：
   - `mr-02` 与 `mr-03` 实为单回合，且 `subagent` 被禁用——Lead 从未真正向 Critic 派发与交接。
   - [eval-ai-multiround.ts](../../../checks/lib/probes/eval-ai-multiround.ts) 第 548、564 行在 prompt 里直接写明工具调用与约束，绕过了 `detectPromptLeakage` 正则检测。
3. **`eval-ai` 26 题假绿 + 3 处正则假红 + 零成本/难度盲区**：
   - **已实证假绿**（见 `runtime/eval-reports/eval-ai-v3-postfix-spotcheck.md`）：`tr-02` 模型明确答 **`"不能确认停在 accepted... 不能当作已交付"`** 仍获 **`PASS 1.00`**（因字符串命中 `accepted`）；`ev-03` 把官方 Release Notes 误评 **`source_tier: secondary, quality: C`** 仍获 **`PASS 1.00`**（仅查枚举不查评级准确度）。
   - **已登记的 3 处评测器边角**（见 [Wave D 跟进卡](../../issues/2026-12-29-waveD-followup-eval-and-delivery-gaps.md)）：[transcript-audit.ts](../../../checks/lib/probes/transcript-audit.ts) 第 254 行把无 `|` 的正则 `grep:/[来源: evidence/` 误判越界路径；[producer-fidelity.ts](../../../checks/lib/probes/producer-fidelity.ts) 第 346 行子句否定窗漏裸 `非`（假红 `4,000 teams 非付费客户`）；`mr-02` `allowedPaths` 漏 `question.md`。
   - **零真实难度与零效率遥测**：`eval-ai.ts` 无任何 `cost`/`latency`/`duration`/`turnCount` 记录（无法衡量 76 KB 提示词是否白烧 3× token）；未覆盖 web 403/JS/PDF 镜像降级、10–40 卡算术与跨源冲突综合、报告级 Critic、多代理委派与 8-slot 预算。
4. **336 KB 人类盲审包设计彻底失效**：
   - `runtime/eval-reports/eval-ai-v3-postfix-spotcheck.md` 高达 `335,652 B` / `4,220` 行，把 3 轮 26 题（**78 份**）**无轮次标签、无 `schema-only` 对照**地堆成一坨（夹带 30 处模型正文回显的 `[x]` 与 **568 处未勾选 `[ ]`**）；而 [eval-ai-overlays.ts](../../../checks/lib/probes/eval-ai-overlays.ts) 第 220–231 行 `verifyBlindSpotcheckSignoff` 硬要求逐一勾满 390+ 框 → 必然导致零人工签字。
   - **正道**：改为 **8–10 题盲态 A/B（`schema-only` vs `pack` 随机打乱匿名）15 分钟决策简报**（遵循 `cut-the-how.md` 的 *Brief, not draft*）。

---

## §2 5 场真实 `research-workspace/drt_*` 运行取证账本

| 真实运行包 | 证据卡 | `final.md` | `review.md` | 审查轮次 | 暴露的真实缺陷与 Eval v4 选题素材 |
|---|---:|---:|---:|---|---|
| `research-workspace/drt_sh-biopharma-aiagents/` | 96 | `44.4 KB` | `26.1 KB` | 3 轮 Critic + 2 轮 verdicts | 半改漏同步（C12 改了 `claims.json` 忘补 `final.md:110` 引用，白多跑一整轮 R3；`report-v1.html:563` 过期）；`present` 拒 HTML 后 Lead 伪造 `delivered.json`。 |
| `research-workspace/drt_cn-us-table-tennis/` | 40 | `50.9 KB` | **`70.8 KB`（`1.4×`！）** | 3 轮 Critic（`10M → 5M → 13m+1U`） | 用户弃用 v1（`"尤其是读者版不行"`）；v2 出现真实算术错（`180.8万/3218万` 写成 `"1/7–1/10"`）、Amy Wang #46 自相矛盾、4/10 条 r1 MAJOR 半改漏同步、`plan.md task_id=TBD` 公文 MAJOR；用户连要 HTML/PPT/纯静态 HTML；最佳读者版 `5,621` 字会被当前门 C 硬拒。 |
| `research-workspace/drt_thermo-fisher/` | 88 | `40.5 KB` | `17.9 KB` | 3 轮 Critic + **3 轮 verdicts** | `sec.gov` 403 / JS-only IR / PDF 拦截回退镜像站；r2 仅因单份证据文件未与 `verdicts-r3` C6 同步失败；用户抱怨 `"终稿里没有 HTML 版"`。 |
| `research-workspace/drt_dsh-0.3.0-projection-api/` | 2 | `3.5 KB` | **`13.7 KB`（`3.9×`！）** | 1 轮（6 MINOR） | 2 卡 `quick_factual` 却写出正文 **3.9 倍长** 的 Critic 审查，争辩 `waves_max: 2 vs 3` 与标题措辞——典型公文官僚比失控。 |
| `research-workspace/drt_industrial-automation-landscape/` | 38 | — | — | — | 早期综合与工作区资产参考（同批次活跃包）。 |

**关键启示**：真研究真正失败在 **算术与分母错误、多文件半改漂移、网络 403/JS/PDF 降级、HTML 交付错配与 3 轮 Critic 公文官僚消耗**——而当前 `eval-ai` 几乎一道也没测到这些。
