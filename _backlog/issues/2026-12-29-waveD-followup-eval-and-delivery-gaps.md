---
status: 待落地
opened: 2026-12-29
---

# 推敲：Wave D 后续 — 跨厂商校准、人类盲审签字、`eval-ai-v3` 真实缺陷与收尾加固

> 立卡：2026-12-29 ｜ 状态：待落地 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：none — 缺陷修复与评测补跑，不新设长期架构决定（验收由用户与复跑证据承担）
> 来源：承接 [Wave D 归档卡](../_archived/settled_issues/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md) 与 [Wave D Agent Note](../../notes/implemented/feature/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md) 阶段性收口留下的全部未完与真实失败项。

**问题与期望结果：** Wave D 已完成代码、门禁、探针收敛（`10 → 5`）、双轴审查修复（`153b46a3`）、`eval-ai-v3` 根因修复（`20ca6424`）、`freezeCallId`/`readableSha256` 回执接线与 live `client-load` 水合等待修复（`9d39cc08`）、`me-01` 首轮 `method-draft` 修复与 `normalizeEvidenceSourceUrl` 单源收口（`d944d8bb`）、以及 `eval-ai-overlays.ts` 拆分与 `--multi-round` 三场景真实多轮 E2E（`d860c368`）。目前仍余下列客观缺口待补齐与拍板：① 跨厂商 `critic-calibration` 与异源 Semantic Rubric Judge 因凭据配额/地区限制未跑（`exit 2`）；② 盲审包 `runtime/eval-reports/eval-ai-v3-postfix-spotcheck.md`（`335,652 B`，568 处未勾选 `[ ]`；另 30 处 `[x]` 为模型生成正文回显，非人工签字）与 `runtime/eval-reports/eval-ai-v3-method-postfix-spotcheck.md`（`20,798 B`，63 处未勾选 `[ ]`）尚未人工盲审签字；③ 新暴露的 **DSH 运行时上下文泄露仓根路径导致越界读源码问题**（`ev-01` r1、`mr-01` r2 读 `checks/lib/probes/eval-ai-multiround.ts`、`mr-02` r3 / `mr-03` r2 `grep` `vendor/dsh` 与 `packages/deep-research-pack`）与 `critic-cal-deepseek-postfix` 中未改动题 `cal-10` 单轮反转不一致（`rubricInversion=FAIL(cal-10)`）；④ 可选 Host HTML-after-PASS 写守卫政策决策。
**当前情况：** 仓内 keyless 门禁与验证全绿（`d860c368`：`verify` 45/45、`type-escape-ratchet` = `156` 豁免、`pnpm test` 410/410 文件 / 3,629/3,629、`test:mcp` 5/5 / 118/118、`typecheck` 5/5、`lint:type-aware`/`lint` 绿、`dup` 0 克隆 / 545 文件、`release:check` OK、`run-accept.e2e` 含场景 ⑪ 绿、`mutation.e2e` 40/40 KILLED、seeded 与 live 96 卡大 bundle `client-load.entry.ts` 均 ALL PASS；`snapshot-replay.entry.ts` 本次因 `runtime/harness-home/profiles/deep-research` 不在场返回 `exit 2`）。真模型 DeepSeek 结果：`eval-ai-v3-postfix`（`75/78 = 96.2%`）+ `eval-ai-v3-method-postfix` 将 `method` 由 `7/9` 升至 **`9/9 (100.0%, avgScore=1.000, Mb=0, err=0 skip=0)`**；`eval-ai-multiround`（`n=3`）**9/9 行为判分器全过（`score=1.00`, `err=0 skip=0`）**，全链路通过数为 `mr-01` `2/3`、`mr-03` `2/3`、`mr-02` 初跑 `0/3`（漏配 `run.md`/`journal.md`）→ 补齐 `allowedPaths` 后复跑 `eval-ai-multiround-mr02` **`2/3`**（`Mb=0` 3/3；唯一未过轮次均为上述越界读仓内源码）；`critic-cal-deepseek-postfix`（补齐 6 份短摘录后 24/24 语料，`n=1`, `err=0 skip=0`）标准批次 `TP=14 FP=0 TN=10 FN=0 TPR=1 TNR=1 J=1.00`，但反转批次捕获 `rubricInversion=FAIL(cal-10)`。
**未决问题：** 充值 `KIMI_CN_API_KEY` 或配置非 403 的异源 Judge 路由（OpenRouter 上 `anthropic/claude-haiku-5.5` 与 `google/gemini-4-argon` 均 `403` 服务条款拒绝，`google/gemini-2.5-flash` 已下架 `404`）后，再执行跨厂商校准与 Semantic Rubric Judge；由用户决定是否将 HTML-after-PASS 升为 Host 写守卫硬阻断、以及如何隔离 DSH 运行时上下文泄露仓根路径导致的 `eval-ai` 越界读源码。
**下一步：** 凭据、人工盲审窗口与隔离策略拍板就绪后，逐项清零下列未勾验收标准。

## 已知与未决

- **历史 ADR 与否决边界核对：** 沿用 `docs/contracts/review-standards.md`（RS7 反 Goodhart）与 Wave D 既定边界：缺 key/配额/403 一律 `exit 2 / NOT-RUN`，禁以 Mock、`n=1` 或自动勾选冒充验收。
- **一键复跑命令（就绪后直接执行）：**
  - 跨厂商 `critic-calibration`（Kimi 充值后）：
    `source tools/env.sh && node probes/behavior/critic-calibration-probe.ts --model moonshotai-cn/kimi-k2.6 --rubric-inversion --json runtime/eval-reports/critic-cal-kimi.json --report runtime/eval-reports/critic-cal-kimi.md`
  - 跨厂商 `critic-calibration`（非 403 OpenRouter 路由，如可用的 Gemini/Haiku 端点）：
    `source tools/env.sh && node probes/behavior/critic-calibration-probe.ts --model <openrouter-model> --pi-ai-api openai-completions --pi-ai-base-url https://openrouter.ai/api/v1 --rubric-inversion --json runtime/eval-reports/critic-cal-openrouter.json --report runtime/eval-reports/critic-cal-openrouter.md`
  - 全量 `eval-ai-v3` + 异源 Semantic Rubric Judge：
    `source tools/env.sh && node probes/behavior/eval-ai.ts --compare-schema-only --runs 3 --concurrency 4 --judge-model <cross-vendor-model> --json runtime/eval-reports/eval-ai-v3-crossjudge.json --report runtime/eval-reports/eval-ai-v3-crossjudge.md`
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
5. **新暴露的隔离与单轮方差项（待处理）**：
   - **DSH 运行时上下文仓根路径泄露 / 越界读源码**：`ev-01` r1、`mr-01` r2（读 `checks/lib/probes/eval-ai-multiround.ts`）、`mr-02` r3（`grep packages/deep-research-pack`）、`mr-03` r2（`grep vendor/dsh` + 读 pack 源码）证明模型在离线评测会话里可通过 runtime context 看到仓根并读出仓内源码乃至判分器本身。需设计评估会话脱仓隔离或 Host 只读边界策略。
   - **`cal-10` 反转敏感度**：`critic-cal-deepseek-postfix`（`n=1`）标准 `J=1.00` 但 `rubricInversion=FAIL(cal-10)`，待 `--runs 3` 复测确认属单轮方差还是 rubric 歧义。

## 判据形状

不适用

## 验收标准

- [ ] 跨厂商 `critic-calibration`（非 DeepSeek）与异源 Semantic Rubric Judge 已实跑落盘（无 `exit 2`；已记录 `kimi-k2.6` `429`、OpenRouter `claude-haiku-5.5`/`google/gemini-4-argon` `403` 与 `google/gemini-2.5-flash` `404`）。
- [ ] `runtime/eval-reports/eval-ai-v3-postfix-spotcheck.md`（`335,652 B`，568 处未勾选 `[ ]`；另 30 处 `[x]` 为模型输出回显）与 `runtime/eval-reports/eval-ai-v3-method-postfix-spotcheck.md`（`20,798 B`，63 处未勾选 `[ ]`）完成人工盲审勾选签字。
- [x] `eval-ai-v3` 尾项收口：`sc-03`/`sc-04`、`tr-02`、`syn-01/04/05`、`me-03`、`h1-04`、`ev-03` 已于 `20ca6424` 修复并通过 `eval-ai-v3-postfix`（`75/78 = 96.2%`）；`me-01` 已于 `d944d8bb` 修复并通过 `eval-ai-v3-method-postfix`（`n=3`, `method 9/9 = 100.0%, avgScore=1.000, Mb=0, err=0 skip=0`）。注：偶发 `ev-01` r1 越界 `grep vendor/dsh` 归入下方第 6 条隔离项统一跟踪。
- [x] `freezeCallId` + `readableSha256` 已接入 `checks/lib/shared/node-gate-session-gates.ts`、`final-target.ts`、`checks/lib/shared/run-receipt.ts` 与 `checks/run-gates/run-accept.ts` 并附负控测试（`run-receipt.spec.ts` 25/25、`run-accept.e2e.ts` 场景 ⑪，`9d39cc08`）；`client-load.entry.ts:548` 已等待 `[data-research-face="bound"]` 且 seeded + live 96 卡大 bundle 双模式均 ALL PASS。
- [x] 多轮 Lead↔Critic 收敛 / 拒伪造 `delivered.json` / 读者版限定词保真 E2E 已实跑留证（`d860c368` `eval-ai-multiround`, `n=3`, 9/9 行为判分器 `score=1.00`；`mr-01` `2/3`、`mr-03` `2/3`、`mr-02` 补齐 `run.md`/`journal.md` 后复跑 `2/3`，`err=0 skip=0`），旧探针场景重评与 Minor/Smell 处置已落账（`eval-ai-overlays.ts` 拆分、`normalizeEvidenceSourceUrl` 单源、6 份摘录扩至 `523–540` 字、HTML-after-PASS 守卫交用户拍板）。
- [ ] 收口 `eval-ai` 离线会话越界读仓内源码隔离问题（`ev-01` r1、`mr-01` r2 读判分器、`mr-02` r3、`mr-03` r2），并复测 `critic-calibration-probe --runs 3 --rubric-inversion` 确认 `cal-10` 反转不一致根因。

## 关闭条件

全部验收标准满足、对应验证与复跑记录落盘后，更新 `status: 已结` 与 `可关闭：是` 并归档至 `_backlog/_archived/settled_issues/`。
