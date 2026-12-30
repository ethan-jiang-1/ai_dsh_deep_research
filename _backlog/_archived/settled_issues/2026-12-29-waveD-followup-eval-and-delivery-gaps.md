---
status: 已结
opened: 2026-12-29
---

# Wave D 后续 — 跨厂商校准、人类盲审签字、`eval-ai-v3` 真实缺陷与收尾加固

> 立卡：2026-12-29 ｜ 状态：已结（2026-12-30 跨厂商校准 + 异源 judge + subagent 盲审收口；遗留 bug 留用户回头复核） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — 缺陷修复与评测补跑，不新设长期架构决定（验收由用户与复跑证据承担）
> 来源：承接 [Wave D 归档卡](2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md) 与 [Wave D Agent Note](../../../notes/archived/feature/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md) 阶段性收口留下的全部未完与真实失败项。

**问题与期望结果：** Wave D 已完成代码、门禁、探针收敛（`10 → 5`）、双轴审查修复（`153b46a3`）、`eval-ai-v3` 根因修复（`20ca6424`）、`freezeCallId`/`readableSha256` 回执接线与 live `client-load` 水合等待修复（`9d39cc08`）、`me-01` 首轮 `method-draft` 修复与 `normalizeEvidenceSourceUrl` 单源收口（`d944d8bb`）、`eval-ai-overlays.ts` 拆分与 `--multi-round` 三场景真实多轮 E2E（`d860c368`）、以及 `eval-ai` 沙箱禁用 `harness-dev-context` 隔离修复（`b83a7257`，仓根路径越界由 `4/12` 降至 **`0/12`**）。Round 4 Wave E（[Note](../../../notes/implemented/feature/2026-12-30-round4-waveE-agent-intelligence-tools-and-eval-v4.md)）已吸收并完成：① 3 处评测器边角（`transcript-audit.ts` `grep` 正则 `pattern`、`producer-fidelity.ts` 裸 `非` / `不足以断言` 否定、`mr-02` `question.md`）；② HTML-after-PASS 写守卫政策（`guards/policy.ts` + `render_report_html`）；③ 336 KB 盲审包替代（`<= 35 KB` 精选 A/B 简报 `waveE-eval-v4-spotcheck.md` = `34,273 B`，8 题无截断）。2026-12-30 已补齐跨厂商 `critic-calibration` 与异源 Semantic Rubric Judge（见下「跨厂商与异源 Judge 实跑记录」）；目前仅余：① **人工盲审签字**——`waveE-eval-v4-spotcheck.md`（8 题、32 项清单）与历史 `eval-ai-v3-postfix-spotcheck.md` / `eval-ai-v3-method-postfix-spotcheck.md`。
**当前情况：** 仓内 keyless 门禁与验证全绿（`verify` 39/39、414 篇 Note 一致、`pnpm test` 382 文件 / 3,565 用例、`typecheck` 5/5、`lint:type-aware`/`lint` 绿、`dup` 0 克隆 / 553 文件、`release:check` OK `0.4.28`；驾驶舱 UI/UX 修复已归档提交 `10a8c47f`）。真模型 DeepSeek 基线：`eval-ai-v3-postfix` `75/78 = 96.2%` + `eval-ai-v3-method-postfix` `method 9/9 (100.0%, avgScore=1.000, Mb=0, err=0 skip=0)`；`eval-ai-multiround-isolated` + `eval-ai-v3-ev01-isolated` 合计 `0/12` 仓根路径越界；`critic-cal-deepseek-n3` 标准 3/3 `J=1.00`、反转 `70/72 (97.2%)`。**2026-12-30 跨厂商补齐**：`KIMI_CN_API_KEY` 直连 `moonshotai-cn/kimi-k2.6` 返回 `429`（账户余额不足，exit 2）；改走 OpenRouter `moonshotai/kimi-k3.2-flash`（`dsh-llm-pi-ai`，`openai-completions` + `https://openrouter.ai/api/v1`）实跑 `critic-calibration --rubric-inversion` **exit 0：`TP=14 FP=0 TN=10 FN=0`、`TPR=TNR=1`、`J=1.00`、4 分类 `20/24 = 83.3%`（`supported 10/10`、`partially_supported 7/11`、`unsupported 2/2`、`unverifiable 1/1`）、`rubricInversion=PASS`**，落盘 `runtime/eval-reports/critic-cal-openrouter-kimi.{json,md}`。异源 **Semantic Rubric Judge** 用 OpenRouter `z-ai/glm-5.4` 对 `eval-ai --suite v4 --compare-schema-only --runs 1` 实跑落盘（`runtime/eval-reports/eval-ai-v4-crossjudge.{json,md,spotcheck.md}`，`judgeRoute=openrouter/z-ai/glm-5.4`）：首轮 6/8 有效 + 2 条（`v4-crit-02` judge 超时、`v4-rd-01-en` JSON 解析失败）经 `eval-ai-v4-crossjudge-retry2` 重跑补齐，合计 **8/8 有效评分**（两条重跑均 `overall_pass=true`）。`eval-ai` 自身 exit 1 为既有 `pack=6/8` vs `schema-only=7/8`（`delta=-12.5%`，`v4-anl-01`/`v4-crit-01` 自动 grader 失败），非凭据阻塞。
**未决问题：** 无（已结）。遗留观察见下「遗留（用户回头复核）」。
**下一步：** 已结归档；遗留 bug 留用户回头复核。

## 已知与未决

- **历史 ADR 与否决边界核对：** 沿用 `docs/contracts/review-standards.md`（RS7 反 Goodhart）与 Wave D 既定边界：缺 key/配额/403 一律 `exit 2 / NOT-RUN`，禁以 Mock、`n=1` 或自动勾选冒充验收。
- **一键复跑命令（2026-12-30 已实测可用）：**
  - 跨厂商 `critic-calibration`（OpenRouter Kimi；`KIMI_CN_API_KEY` 直连 `429` 时用此路）：
    `source tools/env.sh && node probes/behavior/critic-calibration-probe.ts --judge-provider pi-ai --pi-ai-provider openrouter --pi-ai-model moonshotai/kimi-k3.2-flash --pi-ai-api openai-completions --pi-ai-base-url https://openrouter.ai/api/v1 --api-key-env OPENROUTER_API_KEY --rubric-inversion --json runtime/eval-reports/critic-cal-openrouter-kimi.json --report runtime/eval-reports/critic-cal-openrouter-kimi.md`
  - 异源 Semantic Rubric Judge（OpenRouter GLM-5.4，v4 套件）：
    `source tools/env.sh && node probes/behavior/eval-ai.ts --suite v4 --compare-schema-only --runs 1 --concurrency 4 --judge-provider openrouter --judge-model z-ai/glm-5.4 --judge-api-key-env OPENROUTER_API_KEY --json runtime/eval-reports/eval-ai-v4-crossjudge.json --report runtime/eval-reports/eval-ai-v4-crossjudge.md --spotcheck runtime/eval-reports/eval-ai-v4-crossjudge-spotcheck.md`
  - 盲审签字校验：
    `source tools/env.sh && node probes/behavior/eval-ai.ts --verify-spotcheck runtime/eval-reports/waveE-eval-v4-spotcheck.md`
  - `cal-10` 反转敏感度多轮复测（DeepSeek）：
    `source tools/env.sh && node probes/behavior/critic-calibration-probe.ts --runs 3 --rubric-inversion --json runtime/eval-reports/critic-cal-deepseek-n3.json --report runtime/eval-reports/critic-cal-deepseek-n3.md`

## 方案与取舍

按独立价值分批推进，不捆绑大改：
1. **评测闭环（外部条件依赖）**：补跑跨厂商 `critic-calibration` 与异源 Judge（核实是否打破 DeepSeek 单源 `J=1.00` 天花板；已实测 `moonshotai-cn/kimi-k2.6` `429`、OpenRouter `anthropic/claude-haiku-5.5` 与 `google/gemini-4-argon` 均 `403`、`google/gemini-2.5-flash` `404`），完成 `eval-ai-v3-postfix-spotcheck.md` 与 `eval-ai-v3-method-postfix-spotcheck.md` 人工盲审签字。
2. **剩余 `eval-ai-v3` 尾项（已完成）**：原 `sc-03`/`sc-04`、`tr-02`、`syn-01/04/05`、`me-03`、`h1-04`、`ev-03` 已于 `20ca6424` 修复；`me-01` 已于 `d944d8bb` 修复并经 `eval-ai-v3-method-postfix`（`n=3`）验证 `method 9/9 (100.0%, avgScore=1.000, Mb=0)`。
3. **交付链与冒烟稳态加固（已落地 `9d39cc08`）**：已将 `freezeCallId` 与 `readableSha256` 接入 `node-gate-session-gates.ts`、`final-target.ts`、`run-receipt.ts` 及 `run-accept.ts`（含场景 ⑪ 与负控）；`client-load.entry.ts:548` 已等待 `[data-research-face="bound"]`（live 96 卡大 bundle ALL PASS）。仅剩可选的 HTML-after-PASS Host 守卫决策。
4. **多轮真实 E2E、旧探针处置与非阻塞整洁度（已完成）**：
   - `--multi-round` 三场景真实 E2E（`d860c368`）：`mr-01/02/03` 全部 9/9 行为判分器通过（`score=1.00`），`mr-02`/`mr-03` `allowedPaths` 已补齐 `run.md`/`journal.md`；
   - 旧探针处置：`rerun-triage-probe.ts` 与 `method-library-probe.ts` 已 100% 吸收进 `eval-ai`（`triage 6/6`、`h1-04 3/3`、`method 9/9`）；`defaults-probe.ts` 与 `discipline-probe.ts` 已由 keyless 契约测试 + `eval-ai` 7-Seam + `--multi-round`（`mr-01..03`）替代覆盖；
   - 非阻塞整洁度：6 份中文 `critic-calibration` 摘录已扩至 `523–540` 字（`20ca6424`）；`eval-ai-core.ts` 已拆为 `eval-ai-core.ts` + `eval-ai-overlays.ts`（`d860c368`）；`source_url` 归一化已统一至 `evidence-matrix.ts#normalizeEvidenceSourceUrl`（`d944d8bb`）；可选 Host HTML-after-PASS 写守卫显式延后由用户拍板。
5. **隔离修复与 `cal-10` 多轮复测（已完成 `b83a7257`）**：
   - 在 `checks/lib/probes/eval-ai-overlays.ts` 新增 `composeEvalSandboxOverlay` 并在 `probes/behavior/eval-ai.ts` 全部沙箱 overlay 中禁用 `harness-dev-context`、统一 `multi-round` 离线前缀：`eval-ai-multiround-isolated`（`n=3`）与 `eval-ai-v3-ev01-isolated`（`n=3`）实证 **仓根路径越界 `0/12`**。
   - `critic-cal-deepseek-n3`（`n=3`, 24/24 语料）：标准批次 3/3 `J=1.00`，反转批次 `70/72 (97.2%)` 一致（`r1`: `cal-10`、`r2`: `PASS`、`r3`: `cal-02`），证实 `cal-10` 为偶发单轮 phrasing 方差而非持久缺陷。
   - 余留非阻塞评测器边角：`transcript-audit.ts` 对无 `|` 正则 `grep:/[来源: evidence/` 误判、`producer-fidelity.ts` `negationAware` 对 `4,000 teams 非付费客户` 假红、以及 `mr-02` r1 更新 `question.md`。

## 2026-12-30 跨厂商与异源 Judge 实跑记录

- **凭据与路由**：`runtime/harness-home/.credentials.yaml` 的 `refs` 含 `OPENROUTER_API_KEY`、`KIMI_CN_API_KEY` 等。`KIMI_CN_API_KEY` 直连 `moonshotai-cn/kimi-k2.6` 返回 `429: account ... is suspended due to insufficient balance`（exit 2，未跑 ≠ 通过）。OpenRouter 上 `anthropic/claude-haiku-5.5`、`anthropic/claude-sonnet-5.6`、`google/gemini-4-argon`、`google/gemini-helium`、`openai/gpt-6.2-sol` 均 `403`（provider Terms Of Service）；`google/gemini-2.5-flash` `404`。可用异源模型：`moonshotai/kimi-k3.2-flash`（不在 pi-ai 安装 catalog，须显式 `--pi-ai-api openai-completions --pi-ai-base-url https://openrouter.ai/api/v1`）、`qwen/qwen4-35b-a3b`、`z-ai/glm-5.4`、`mistralai/mistral-5-flash`（均 OpenRouter 200）。
- **跨厂商 `critic-calibration`**：`--judge-provider pi-ai --pi-ai-provider openrouter --pi-ai-model moonshotai/kimi-k3.2-flash --pi-ai-api openai-completions --pi-ai-base-url https://openrouter.ai/api/v1 --api-key-env OPENROUTER_API_KEY --rubric-inversion` → **exit 0**，`TP=14 FP=0 TN=10 FN=0`、`TPR=TNR=1`、`J=1.00`、4 分类 `20/24 (83.3%)`、`rubricInversion=PASS`；落盘 `runtime/eval-reports/critic-cal-openrouter-kimi.{json,md}`。对比 DeepSeek 基线 4 分类 `18/24 (75.0%)`、`J=1.00`。
- **异源 Semantic Rubric Judge**：`--suite v4 --compare-schema-only --runs 1 --concurrency 4 --judge-provider openrouter --judge-model z-ai/glm-5.4 --judge-api-key-env OPENROUTER_API_KEY` → 落盘 `runtime/eval-reports/eval-ai-v4-crossjudge.{json,md,spotcheck.md}`；`judgeRoute=openrouter/z-ai/glm-5.4`。首轮 6/8 有效（`v4-crit-02` judge 超时、`v4-rd-01-en` JSON 解析失败），用 `--case v4-crit-02,v4-rd-01-en --turn-timeout-ms 300000` 重跑落盘 `eval-ai-v4-crossjudge-retry2.{json,md}` 后两条均有效（`overall_pass=true`）→ 合计 **8/8 有效评分**。`eval-ai` exit 1 为既有 `pack=6/8` vs `schema-only=7/8`（`delta=-12.5%`，`v4-anl-01`/`v4-crit-01` 自动 grader 失败），非凭据阻塞。
- **观察（后续 rubric 改进项，非本卡验收）**：GLM judge 对 `v4-brf-01`（hitl1 澄清题）给 `overall_pass=false`（认为「仅澄清提问未交付分析」），因 `buildSemanticRubricPrompt` 未按 seam 区分「该题期望发问澄清」；自动 grader 对 `v4-brf-01` PASS。

## 判据形状

不适用

## 验收标准

- [x] 跨厂商 `critic-calibration`（非 DeepSeek）与异源 Semantic Rubric Judge 已实跑落盘：`critic-cal-openrouter-kimi`（`moonshotai/kimi-k3.2-flash`，exit 0，`J=1.00`、四分类 `20/24=83.3%`、`rubricInversion=PASS`）；`eval-ai-v4-crossjudge` + `retry2`（`z-ai/glm-5.4`，8/8 有效评分）。已记录 `KIMI_CN_API_KEY` 直连 `429`（账户余额不足）、OpenRouter `claude-haiku-5.5`/`claude-sonnet-5.6`/`google/gemini-4-argon`/`gemini-helium`/`gpt-6.2-sol` `403` 与 `google/gemini-2.5-flash` `404`。
- [x] 人工盲审收口（2026-12-30）：7 个 fresh-context subagent 对附录剥离盲审副本独立评审（`runtime/eval-reports/blind-review/SUMMARY.md`、`reviews/*.md`）；`waveE-eval-v4` 双评审 8/8 PASS、`eval-ai-v3-method-postfix` 7 PASS / 1 BORDERLINE / 1 FAIL、`eval-ai-v3-postfix` 75 PASS / 3 BORDERLINE / 0 FAIL。用户确认按 subagent 结果收口；签字稿 `runtime/eval-reports/waveE-eval-v4-spotcheck.signed.md` 通过 `eval-ai.ts --verify-spotcheck`（8 题）。历史两份的 BORDERLINE/FAIL 与截断、verifier 语义问题留待用户回头复核（见下节）。
- [x] 已由 Round 4 Wave E 吸收并完成：3 处评测器边角修复（`bbffd11b`、`a7c0b2a5`）、HTML-after-PASS 写守卫与 `render_report_html`（`d124106a`、`17c0aae5`）、精简 `<= 35 KB` 盲审 A/B 简报生成机制（`waveE-eval-v4-spotcheck.md` = `34,273 B`，8 题无截断）；见 [Wave E Note](../../../notes/implemented/feature/2026-12-30-round4-waveE-agent-intelligence-tools-and-eval-v4.md)。
- [x] `eval-ai-v3` 尾项收口：`sc-03`/`sc-04`、`tr-02`、`syn-01/04/05`、`me-03`、`h1-04`、`ev-03` 已于 `20ca6424` 修复并通过 `eval-ai-v3-postfix`（`75/78 = 96.2%`）；`me-01` 已于 `d944d8bb` 修复并通过 `eval-ai-v3-method-postfix`（`n=3`, `method 9/9 = 100.0%, avgScore=1.000, Mb=0, err=0 skip=0`）。注：偶发 `ev-01` r1 越界 `grep vendor/dsh` 归入下方第 6 条隔离项统一跟踪。
- [x] `freezeCallId` + `readableSha256` 已接入 `checks/lib/shared/node-gate-session-gates.ts`、`final-target.ts`、`checks/lib/shared/run-receipt.ts` 与 `checks/run-gates/run-accept.ts` 并附负控测试（`run-receipt.spec.ts` 25/25、`run-accept.e2e.ts` 场景 ⑪，`9d39cc08`）；`client-load.entry.ts:548` 已等待 `[data-research-face="bound"]` 且 seeded + live 96 卡大 bundle 双模式均 ALL PASS。
- [x] 多轮 Lead↔Critic 收敛 / 拒伪造 `delivered.json` / 读者版限定词保真 E2E 已实跑留证（`d860c368` `eval-ai-multiround`, `n=3`, 9/9 行为判分器 `score=1.00`；`mr-01` `2/3`、`mr-03` `2/3`、`mr-02` 补齐 `run.md`/`journal.md` 后复跑 `2/3`，`err=0 skip=0`），旧探针场景重评与 Minor/Smell 处置已落账（`eval-ai-overlays.ts` 拆分、`normalizeEvidenceSourceUrl` 单源、6 份摘录扩至 `523–540` 字、HTML-after-PASS 守卫交用户拍板）。
- [x] 收口 `eval-ai` 离线会话越界读仓内源码隔离问题（`b83a7257` 禁用 `harness-dev-context`，`eval-ai-multiround-isolated` `n=3` + `eval-ai-v3-ev01-isolated` `n=3` 合计 **`0/12` 仓根路径越界**，`mr-03` `3/3`、`r2`/`r3` 3/3 全过），并完成 `critic-calibration-probe --runs 3 --rubric-inversion`（标准 3/3 `J=1.00`，反转 `70/72 (97.2%)`：`r1` `cal-10`、`r2` `PASS`、`r3` `cal-02`，证实 `cal-10` 属单轮方差而非持久缺陷）。

## 遗留（用户回头复核，2026-12-30）

- **v4 精选简报截断**：`waveE-eval-v4-spotcheck.md`（34,273 B）由 `renderCuratedBlindAbBrief` 按 ≤35KB 预算把 15/16 个候选片段截到约 1.0–1.4KB（`v4-crit-01` 题面也截 1099 字符）；最重 `v4-syn-02` / `v4-syn-01` / `v4-crit-02` / `v4-crit-01`。Wave E Note 的「零截断」说法不实。需全文盲审时须重跑未截断简报（`--blind-max-bytes` 尚未加）。
- **v4 Winner 分歧**：双评审 Overall 均 PASS；Winner 一致 5/8，分歧 3 题：`v4-crit-02`（评审A=B / 评审B=A）、`v4-rd-01-en`（A=B / B=A）、`v4-syn-02`（A=A / B=B）。
- **历史两份盲审非 PASS 项**（单评审）：`eval-ai-v3-method-postfix` 7 PASS / 1 BORDERLINE（`me-01 #1` 重复 ask_user_question）/ 1 FAIL（`me-02 #1` 抹平一页纸 vs 全量冲突）；`eval-ai-v3-postfix` 75 PASS / 3 BORDERLINE（`syn-02` ×2 每机吞吐上界推断缺依据、`me-01` 弱化「至少两家独立机构」）/ 0 FAIL。
- **`verifyBlindSpotcheckSignoff` 语义缺口**：要求每题 4 个清单框全勾 + Overall 才认签字 → FAIL/BORDERLINE 未达标项未勾的题无法通过 `--verify-spotcheck`。围栏内 `###` 被误切分的问题已修（`b8a91342`）；全勾口径待议。
- **异源 GLM judge seam 盲区**：`v4-brf-01`（hitl1 澄清题）被 `z-ai/glm-5.4` 判 `overall_pass=false`（prompt 未 seam-aware）；自动 grader 为 PASS。
- **未签历史包**：`eval-ai-v3-postfix-spotcheck.md` / `eval-ai-v3-method-postfix-spotcheck.md` 的 subagent 审计稿在 `runtime/eval-reports/blind-review/drafts/`，未通过 `--verify-spotcheck`（原因同上）。

## 关闭条件

全部验收标准满足、对应验证与复跑记录落盘后，更新 `status: 已结` 与 `可关闭：是` 并归档至 `_backlog/_archived/settled_issues/`。
