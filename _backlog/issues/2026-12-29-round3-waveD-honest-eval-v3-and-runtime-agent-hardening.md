---
status: 待落地
opened: 2026-12-29
---

# 推敲：Round 3 Wave D — 诚实多层 AI Eval v3、探针 `10 → 5` 与运行态智能体加固

> 立卡：2026-12-29 ｜ 状态：待落地 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：implemented — `notes/implemented/feature/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md`（业务验收 owner：用户）
> 来源研究：[what-and-eval-not-how-round3](../research/what-and-eval-not-how-round3/README.md) · [智能体质量与 Eval v3 蓝图](../research/what-and-eval-not-how-round3/2026-12-29-runtime-agent-quality-and-honest-eval-v3.md) · [真实 run 与 48 题 Eval 审计](../research/what-and-eval-not-how-round3/2026-12-29-client-topology-test-cutsheet-and-real-run-forensics.md) · [写守卫矩阵](../research/what-and-eval-not-how-round3/2026-12-29-8tool-lifecycle-and-cross-surface-parity-spec.md)

**问题与期望结果：** 现行 `eval-ai` 存在 `seamScope` 运行期泄题、22/24 打分器缺陷（含 9 否定假红、2 OR-vs-AND、`sc-01`/`me-01`）、不公平 `--compare-vanilla`、`n=1` 与 24/24 空勾选框；`critic-calibration` **24/24（100%）** 泄漏预消化裁决结论；真实 `research-workspace/` 4 场完整 run 全撞满 3 轮 Critic 上限、3/3 v1 bundle 出现 Lead 伪造 `delivered.json`、读者版漏进未见数字、窄工具未接入 persona 且写后正则警察零删除。完成后 Eval 可诚实区分认知增益，运行态硬不变量封死造假与机械杂音。
**当前情况：** 全部 48 题逐题缺陷、4 场真实 run Bucket A/B 账本（R2 C+M 中 `44%` 为记账杂音、`56%` 中 `4/5` 为半成品修复；Claim-Verdict R1 `95%` 为真实认知问题）、以及写守卫策略矩阵已固化。
**未决问题：** D1（冻结后 `改说法` 必升 `v(N+1)` + 将 `plan/leads/findings/run/journal` 过程项降级踢出 Critic 必审红线）待用户确认。
**下一步：** 用户确认 D1 且 Wave A–C 收口后，以 `/goal` 推进本卡（无真模型凭据时严格 `exit 2` 阻塞并交付一键复跑命令）。

## 已知与未决

- **历史 ADR 与否决边界核对：** 不引入 Promptfoo / DeepEval 等重型平行依赖；不把真模型评测塞进 required CI；真模型凭据严格走 `source tools/env.sh` + `runtime/harness-home/.credentials.yaml`；缺 key 一律 `exit 2`，禁以 Mock 或 `n=1` 冒充验收。

## 方案与取舍

1. **切片 D1（封死 `eval-ai` 全部 6 漏洞）**：删除 `eval-ai.ts:249-251` 泄漏版 `seamScope`，把 `detectPromptLeakage` 移至发送 `session/prompt` 前扫描终态全量 `casePrompt`；传入 `mustLoadSkills: [tc.expectedSkill]`；升级 `producer-fidelity.ts:286-295` 支持组内 AND、大小写敏感与否定感知 `mustNotMatch`，修全 14 题 HIGH/CRITICAL 缺陷；新增公平基线 `--compare-schema-only`（1 页最小格式说明）+ 异源模型 Semantic Rubric Judge + 人工盲审签字流。
2. **切片 D2（重造 `critic-calibration` + 探针 `10 → 5` 收口）**：重写全部 **24 / 24** `tests/fixtures/critic-calibration/cases.json` `fetched_source_text` 为 500–2000 字真实脱敏网页/表格原文（加反泄题守卫禁 `重抓`/`逐字命中`/`claim`/`并非` 等暗示词；删 `judge-calibration.ts:520,536` 的「后者可为概括」）；将 10 支 `probes/behavior/` 收敛至 **5 支正交脚本（`-39%`）**（删 `producer-fidelity-probe.ts` 壳，吸收 `defaults`/`method-library`/`rerun-triage`/`discipline` 进 `eval-ai`）；去重 `renderBlindSpotcheckPacket` 与 `evaluatePerCaseRegression` / `computeConditionalNfr`。
3. **切片 D3（运行态硬守卫、真删重复警察与残留 HOW 清理，按 D1）**：
   - 在 `guards/{index,policy}.ts` 对全角色硬封禁裸写 `delivered.json`、`audit.md`、`node-gate.md`、`acceptance.md`、`manifest.json`、`protocol-audit.md`、`review/verdicts-r*.json`、`protocol.json`/`protocol/v*.json`、冻结 `final/{v,readable-v}N.md`/`brief-vN.json` 与 `review/claims.json`；`run.md` 入顶层 Lead 专属；`CRITIC_RESTRICTED_BARE_REL_RE` 补齐 `verdicts`/`protocol`；**在窄工具独占路径上真正移除多余的写后正则警察**。
   - `delivered.json` 改由 `bundle_freeze_delivery` / ops 产出真实 `callId` + `sha256`；在 `reader-gate-core.ts` 增加确定性 **数字超集校验**（拦截读者版编造数字）；HTML 报告延后至 `review PASS` 后生成；`evidence-audit` / `bundle_coverage_summary` 增卡片间 URL 去重；`leads_commit_index` 补 `source_tier`、`file://` 与 `web_fetch` 溯源；将 `claims_submit`/`findings_commit_index`/`leads_commit_index` 正式写入 `lead.patch.yml` 与 `scout.patch.yml` persona（补 `id: "research_type"`）。
   - 清理残留 HOW（`research-brief` 数字符/禁词、3× 重复 HITL2 文案、`reader-final` 旧报告 `§10.x`、`adversarial-review` 人工数 JSON/查语法、`wave-execution` 文本解析）；按 D1 踢除 `plan/leads/findings/run/journal` 记账必审项，为 Lead 增 R2 前 `grep` 修订自检步。
4. **切片 D4（真模型多轮验证 `n >= 3`）**：实跑去泄题 `eval-ai --compare-schema-only --runs 3`、重造后的跨厂商 `critic-calibration`（验证打破虚假 `J=1.00`）、以及多轮 Lead↔Critic 修订收敛 / 拒伪造 `delivered.json` / 读者版限定词保真用例（无 key 则严格 `exit 2` 阻塞留命令）。

## 判据形状

- 权威事实：终态 `casePrompt`、原始脱敏网页摘录、`bundle_freeze_delivery` 实写回执、Host 写守卫闭集与 `reader-gate-core` 数字集合。
- 读取方：`eval-ai`、`critic-calibration-probe`、`guards/index.ts`、`reader-gate-core`、`evidence-audit` 与人工抽验流。
- 坏输入：终态 `casePrompt` 含泄题词 → 启动即红；`fetched_source_text` 含裁决暗示词 → 红；Lead 裸写 `delivered.json`/冻结版/`verdicts`/`claims` → 守卫拒收；`readable.md` 含 `final.md` 未出现数字 → 门 C 红。
- 旧形态：`seamScope` 泄漏提示、`producer-fidelity-probe.ts`、4 支冗余旧探针、预消化 `critic-calibration` 结论文本、以及已被窄工具独占接管的多余写后正则警察全部删除。
- 反证：终态反泄题、否定感知打分器、硬写守卫与数字超集校验均实跑 `Pass → Fail → Pass`。

## 验收标准

- [ ] `eval-ai` 运行期泄题 `seamScope` 已删除，终态全量 `casePrompt` 过 `detectPromptLeakage` 且启用 `mustLoadSkills`（注入泄题启动即红）。
- [ ] `producer-fidelity` 全部 14 题 HIGH/CRITICAL 打分器缺陷已修复（含 9 题否定感知、OR-vs-AND、`sc-01`/`me-01`），新增 `--compare-schema-only` 与异源 Judge。
- [ ] `critic-calibration/cases.json` 24/24 均已替换为真实脱敏网页原文（通过 `fetched_source_text` 反泄题守卫）；`probes/behavior/` 已整合为 5 支正交脚本。
- [ ] 全角色裸写伪造 `delivered.json`/ops/verdicts/protocol/frozen-final/claims 已被 Host 守卫硬拦；`readable.md` 数字超集守卫、HTML PASS 后生成、URL 去重与 persona 窄工具接线就位；窄工具独占路径上的多余写后正则警察已真删；残留 HOW 已清理。
- [ ] `snapshot-replay --read-only --layers a,b`、`preset.e2e`、`pack.e2e`、`release.entry --install-only`、`verify`、`pnpm test`、`typecheck`、`lint:type-aware` 全绿。
- [ ] 真模型 `n >= 3` 配对评测与重造 `critic-calibration` 已实跑附已勾选人工抽验清单（若环境缺 API Key，明确记录 `exit 2 / 未跑` 并附一键命令，**不得宣称通过或打新 tag**）。

## 关闭条件

全部验收标准满足（含真模型 `n >= 3` 实跑证据，或用户显性接受阶段性 `exit 2` 记录）、同变更沉淀 `notes/implemented/feature/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md`、更新 `status: 已结` 与 `可关闭：是` 并同变更归档本研究题（最后一个活跃消费者离开）。
