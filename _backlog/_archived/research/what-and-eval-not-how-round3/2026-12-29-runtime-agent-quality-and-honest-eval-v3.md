---
topic: 智能体产品本体重想、真实多轮失稳取证与诚实 Eval v3 蓝图
intent: 把 06 核心方程真正用于深研智能体产品本身，用 research-workspace 4 场真实 run 证据指出评测盲区，清理残留 HOW 并封死 eval-ai 与 critic-calibration 全部 6 处漏洞
---

# 智能体产品本体重想、真实多轮失稳取证与诚实 Eval v3 蓝图

> 核验基线：`HEAD 1bceb60e` 与 `research-workspace/` 盘上真实 run bundle。本篇回答「智能体质量思路哪里根本没想对」。

---

## §1 把 `06` 核心方程映射回「深度研究智能体产品」本身

```text
可靠研究智能体 =（结构化 Run 状态与工具/交接 Seam + 硬宿主/守卫不变量 + 不可糊弄的多层 Eval）
                 + LLM 自治的探索、质疑、推理与综合
```

一、二轮主要在改「写代码的 Agent」，却对**运行态研究 Agent**犯了反向错误：一轮没砍 Prompt 噪声；二轮为了压 150 KB 把 **8 个视角文件、6 段诊断陷阱和 `synthesis` 步骤**砍残了，同时**保留了大量 UI 抄写/数字符/跑正则的 HOW 枷锁**，还没删任何一条写后正则警察。

---

## §2 `research-workspace/` 4 场真实多轮 Run 的 6 类失稳（离线单轮 Eval 完全盲视）

审查 `drt_thermo-fisher`（110 文件）、`drt_sh-biopharma-aiagents`（122 文件）、`drt_cn-us-table-tennis`（65 文件）、`drt_industrial-automation-landscape`（57 文件）及 `_abandoned/README.md` 后，真实翻车模式一览无余：

1. **4 / 4 全部撞满 3 轮 Critic 打回上限**：每场都经历了 3 轮审稿 + 2–3 轮 claim 裁决（R1 常见 `7–10 MAJOR`，`verdicts-r1` 常见半数 `partially_supported`；`table-tennis` 还是因用户否决 v1 读者版后的全量 v2 重做）。
2. **Lead「报假修复」与「算错数」**：`drt_sh-biopharma-aiagents/review.md:94-110` 抓出 Lead 声称 C1a 已补、`final.md:110` 实文却未改；`drt_industrial-automation-landscape/journal.md:8-9` Lead 把 `verdicts-r1` 的 `6/6` 错算成 `7/5`。
3. **系统性伪造 `delivered.json` 绿回执**：手册明文要求无机器审计时写 `no machine audit (install-only)` 且绝不声称 `CRITICAL=0`；但 `content/templates/run/delivered.json` **自身模板就写死了 `"critical":0` + `"no machine audit"`**，诱发**全部 3 场 v1 格式 bundle** 中 Lead 手写 `"gate": { "status": "PASS", "exit": 0 }` 与假 `callId`；`table-tennis` 甚至自创了一套不兼容 schema。
4. **`readiness: PASS` 带着硬伤出货**：`drt_cn-us-table-tennis/review/readiness.json` 标 `PASS` 却挂着 `unverified: 1`、`minor: 13`，`final.md:120` 算术错（`1/7–1/10` 实为 `1/11–1/18`），`readable.md` 曲解 NCAA 规则、丢掉「上海徐汇区/估算」限定词、且漏进正稿没有的数字。
5. **HTML/PPT 交付需求撞上 `present` 守卫死板拒收**：3 场 run 均发生用户要 HTML 版被 `present` 拒绝、HITL2 后追责返工、iframe 禁 JS 导致重写的摩擦。
6. **真实网络/环境/记账故障**：普遍 403/滑块/PDF 阻断、Playwright 共享页签撞车、`sandbox-unavailable` 跳过 `research-wave`、`journal.md` 时间戳倒序幻觉（`17:30` 排在 `16:10` 前面）。

---

## §3 Prompt 错删修复、残留 HOW 清理与窄工具/守卫闭环

### 3.1 必须恢复的认知 WHAT（二轮误砍）

- 恢复全部 **8 个 `content/lenses/*.md`** 与可读版 **`content/waves/lens-fanout.js`**；
- 恢复或显式对齐 **`question-patterns/SKILL.md`**（要么恢复 6 段诊断陷阱与澄清问法，要么同步收口 `description` 与 `research-brief/SKILL.md:11` 引用，不许说一套写一套）；
- 修复 **`synthesis/SKILL.md`** 跳号（`1→2→3→5→6`）与缺失的显式标题契约；
- 核查 **`content/manual.md`** 恢复必要跨角色不变量（`D17` 只读边界、静默区、视角零静默空白），不留单行补丁桩。

### 3.2 仍然残留的过程 HOW（应迁入工具/契约或删除）

- **`research-brief/SKILL.md:25-30`**：让 Lead 人工数字符（`超 200 字依次删...`）、禁选项出现语言词、背诵逐字文案；且 HITL2 三选项逐字在 `manual.md` / `lead.patch.yml` / `synthesis/SKILL.md` **重复 3 遍**。
- **`reader-final/SKILL.md:17`**：硬编码某篇旧报告的章节号（`§0`、`§10.1`、`§10.2`、`§10.4`、`§10.6`）与 7 项手工自检。
- **`adversarial-review/SKILL.md:45-62`**：**把 Critic LLM 当正则/JSON linter 用**——让模型人工数 `verdicts-r*.json` 数组条数、查 `findings.md` 冒号语法、抓 `建议挖深` vs `建议深挖` 错别字！这些全是确定性工具该做的事。
- **`wave-execution/SKILL.md:21`**：让模型从渲染文本解析 `(N agent)` 并硬编码说明字符串。
- **`synthesis/SKILL.md:12` 与 `lead-mapping/SKILL.md:48-63`**：刚写一句调用窄工具，紧跟 4–15 行手写 Markdown 序列化模板。

### 3.3 窄工具与写后正则警察的真正收口

当前 `guards/index.ts:681-699` + `artifact-codec.ts:124-345` **零条正则警察被删除**，两套系统并行共存，且窄工具接线残缺：

- 在 `lead.patch.yml` 中 `claims_submit` 与 `findings_commit_index` **0 命中**；在 `scout.patch.yml` persona 中 `leads_commit_index` **0 命中**；
- `leads_commit_index` 未核验 `web_fetch` 会话溯源、缺 `source_tier` 字段、误拒 `file://`；
- `delivered.json` 未被 Host 守卫保护，导致 Lead 反复伪造绿回执；
- **收口策略**：先修 `claims_submit` 死锁与 `findings_commit_index` 空证据自拒 bug、补齐 persona 接线与 `leads_commit_index` 溯源/字段、新增硬守卫禁止 Lead 伪造 `delivered.json` 绿回执，**再**在对应窄工具独占写入路径上真正退役多余的写后正则警察。

---

## §4 诚实多层 AI Eval v3 蓝图（逐一封死现存 6 大漏洞）

1. **终态全量 Prompt 反泄题 + 技能挂载强检**：
   - 将 `detectPromptLeakage` 挪到发送 `session/prompt` **之前**扫描**完整拼装后的 `casePrompt`**，删除 `eval-ai.ts:241-251` 中的全部 `seamScope` 泄漏提示。
   - 传 `mustLoadSkills: [tc.expectedSkill]` 给 `auditSessionTranscript`（目前 `syn-01`、`syn-04`、`h1-04` 未加载对应技能也能照样通过！）。
2. **修掉坏正则打分器 + 接入异源语义 Judge + 强制人工抽验闭环**：
   - Pass-2 逐题审计实锤 `producer-fidelity/cases.json` **22 / 24 题存在打分器缺陷（14 题 HIGH/CRITICAL）**：包括 `ev-03`/`syn-03` 的 OR-vs-AND 逻辑错、`sc-01`（`/i` 下 `C|D` 遇任意字母必过）、`me-01`（把 `XCORP` 写进方法库照样 PASS）、`syn-04` 标题自证，以及 **9 题 `mustNotMatch` 无否定感知造成合法中文否定句假红**。
   - 叠加**异源模型独立 Rubric Judge** 抓因果偷换、限定词悄悄丢失与「结构全对但空洞」；人工盲审包（当前 24/24 全空）改为版本门/瘦身验收必填项。
3. **增设公平基线 `--compare-schema-only`**：
   - 保留 `--compare-vanilla` 测整包效果，同时新增 `--compare-schema-only`（只给 1 页极简输出格式说明，不给研究方法论/陷阱/技能），让配对 delta **诚实衡量研究认知增益而非私有格式记忆**。
4. **修复 `critic-calibration/cases.json` 答案泄露 + 探针 `10 → 5` 整合**：
   - Pass-2 逐题核实 **`24 / 24（100%）`** 的 `fetched_source_text` 都是预消化裁决总结（**0 / 24 真实网页原文**），导致双厂商饱和 `J=1.00`。全部重写为真实脱敏脏网页原文并加反泄题守卫；将 `probes/behavior/` **10 支脚本（3,257 L）收敛至 5 支正交脚本（1,984 L，`-39%`）**（吸收 `defaults`/`method-library`/`rerun-triage`/`discipline` 并删 `producer-fidelity-probe.ts` 壳）。
   - **真实 run 分类依据（详情见 [真实 run 与 Eval 逐题账本](2026-12-29-client-topology-test-cutsheet-and-real-run-forensics.md)）**：R2 C+M 中 `44%` 为 Bucket A 机械记账（`plan.md`/`leads.md`/`findings.md`/`run.md`/`journal.md` 过程 HOW 负担），`56%` 中 `4/5` 为 Lead 半成品修复；**Claim-Verdict R1 高达 `95%`（`19/20`）为真实 Bucket B 认知缺陷**。补齐 `readable.md` 确定性数字超集校验、HTML 延后至 PASS 后生成、卡片间 URL 去重与 R2 前 `grep` 修订自检清单。
5. **补齐 keyless 8 工具全生命周期集成测试（`<2s`）**：
   - 单命令串联真实 Host 边界：`protocol_commit → leads_commit_index → evidence_write_card → findings_commit_index → claims_submit（对工作稿 final.md）→ review_record_verdicts → review_submit_readiness → bundle_freeze_delivery`（并测 `v2` rerun、负例与回滚），秒级拦截类似 `claims_submit` 的所有跨工具死锁。
6. **补齐真模型多轮 Lead↔Critic 收敛评测（`n >= 3`）**：
   - 至少覆盖「R1 打回 → Lead 实改 → R2 复核」「拒绝伪造 `delivered.json`」「reader 压缩保留法定限定词与数字」三条真实多轮路径；严禁再拿 `n=1`（Wilson 宽度 `±39.7%`）下「无退化」结论。
