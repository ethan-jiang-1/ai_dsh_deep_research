---
status: 待落地
opened: 2026-12-29
---

# 推敲：Wave D 后续 — 跨厂商校准、人类盲审签字、`eval-ai-v3` 真实缺陷与收尾加固

> 立卡：2026-12-29 ｜ 状态：待落地 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：none — 缺陷修复与评测补跑，不新设长期架构决定（验收由用户与复跑证据承担）
> 来源：承接 [Wave D 归档卡](../_archived/settled_issues/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md) 与 [Wave D Agent Note](../../notes/implemented/feature/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md) 阶段性收口留下的全部未完与真实失败项。

**问题与期望结果：** Wave D 已完成代码、门禁、探针收敛（`10 → 5`）、双轴审查修复（`153b46a3`）、`eval-ai-v3` 根因修复（`20ca6424`）、`freezeCallId`/`readableSha256` 回执接线与 live `client-load` 水合等待修复（`9d39cc08`），但仍有下列客观缺口需要后续补齐并验收：① 跨厂商 `critic-calibration` 与异源 Semantic Rubric Judge 因凭据配额/地区限制未跑（`exit 2`）；② `runtime/eval-reports/eval-ai-v3-postfix-spotcheck.md`（`335,652 B`，568 处未勾选 `[ ]`；另 30 处 `[x]` 为模型生成正文回显，非人工签字）尚未人工盲审；③ `eval-ai-v3-postfix`（`75/78 = 96.2%`）余 2 处低频/评分器差异（`me-01` r1/r3 遵循首轮访谈未输出围栏草稿而触发空草稿 fail-closed，`ev-01` r1 越界 `grep vendor/dsh`）；④ 真模型多轮 Lead↔Critic 收敛 / 拒伪造 `delivered.json` / 读者版限定词保真 E2E 尚未实跑；⑤ 退场的旧探针场景重评与若干非阻塞审查 Minor/Smell（如 `eval-ai-core.ts` 845 行拆分、统一 `source_url` 归一化 helper、可选 Host HTML-after-PASS 守卫）。
**当前情况：** 仓内 keyless 门禁与验证全绿（`verify` 45/45、`test:mcp` 5/5、`typecheck` 5/5、`lint:type-aware`/`lint` 绿、`dup` 0 克隆 / 543 文件、`release:check` OK、`run-accept.e2e` 含场景 ⑪ 绿、`mutation.e2e` 40/40 KILLED、seeded 与 live 96 卡大 bundle `client-load.entry.ts` 均 ALL PASS）；原 5 处 `eval-ai-v3` 根因已于 `20ca6424` 全清，`eval-ai-v3-postfix`（`n=3`, 26 题, `err=0 skip=0`, 零泄漏进程）从 `50/78 (64.1%)` 升至 **`75/78 (96.2%)`**（`r1=24/26 (+30.8%)`、`r2=26/26 (+38.5%, NFR=0.0%)`、`r3=25/26 (+26.9%)`；`scout` `12/12`、`synthesis` `15/15`、`hitl1` `12/12`、`reader` `12/12`、`triage` `6/6`、`analyst` `11/12`、`method` `7/9`）；6 份中文 `critic-calibration` 摘录已扩至 `523–540` 字。
**未决问题：** 充值 `KIMI_CN_API_KEY` 或配置非 403 的异源 Judge 路由（OpenRouter 上 `anthropic/claude-haiku-5.5` 与 `google/gemini-4-argon` 均 `403` 服务条款拒绝，`google/gemini-2.5-flash` 已下架 `404`）后，再执行跨厂商校准与 Semantic Rubric Judge；由用户决定是否将 HTML-after-PASS 升为 Host 写守卫硬阻断、以及 `me-01` 首轮访谈与空草稿 fail-closed 的取舍。
**下一步：** 凭据与人工盲审窗口就绪后，逐项清零下列未勾验收标准（涉及 pack 行为修复时走先红后绿 + 对应 `eval-ai` 复跑）。

## 已知与未决

- **历史 ADR 与否决边界核对：** 沿用 `docs/contracts/review-standards.md`（RS7 反 Goodhart）与 Wave D 既定边界：缺 key/配额/403 一律 `exit 2 / NOT-RUN`，禁以 Mock、`n=1` 或自动勾选冒充验收。
- **一键复跑命令（就绪后直接执行）：**
  - 跨厂商 `critic-calibration`（Kimi 充值后）：
    `source tools/env.sh && node probes/behavior/critic-calibration-probe.ts --model moonshotai-cn/kimi-k2.6 --rubric-inversion --json runtime/eval-reports/critic-cal-kimi.json --report runtime/eval-reports/critic-cal-kimi.md`
  - 跨厂商 `critic-calibration`（非 403 OpenRouter 路由，如可用的 Gemini/Haiku 端点）：
    `source tools/env.sh && node probes/behavior/critic-calibration-probe.ts --model <openrouter-model> --pi-ai-api openai-completions --pi-ai-base-url https://openrouter.ai/api/v1 --rubric-inversion --json runtime/eval-reports/critic-cal-openrouter.json --report runtime/eval-reports/critic-cal-openrouter.md`
  - 全量 `eval-ai-v3` + 异源 Semantic Rubric Judge：
    `source tools/env.sh && node probes/behavior/eval-ai.ts --compare-schema-only --runs 3 --concurrency 4 --judge-model <cross-vendor-model> --json runtime/eval-reports/eval-ai-v3-crossjudge.json --report runtime/eval-reports/eval-ai-v3-crossjudge.md`

## 方案与取舍

按独立价值分批推进，不捆绑大改：
1. **评测闭环（外部条件依赖）**：补跑跨厂商 `critic-calibration` 与异源 Judge（核实是否打破 DeepSeek 单源 `J=1.00` 天花板；已实测 `moonshotai-cn/kimi-k2.6` `429`、OpenRouter `anthropic/claude-haiku-5.5` 与 `google/gemini-4-argon` 均 `403`、`google/gemini-2.5-flash` `404`），完成 `eval-ai-v3-postfix-spotcheck.md` 人工盲审签字。
2. **剩余 `eval-ai-v3-postfix` 尾项**：原 `sc-03`/`sc-04`、`tr-02`、`syn-01/04/05`、`me-03`、`h1-04`、`ev-03` 已于 `20ca6424` 修复并通过复跑；仅剩 `me-01`（r1/r3 首轮访谈未出围栏草稿撞 `fencedDraftMustNotMatch` 空草稿拒判）及偶发 `ev-01` r1 越界 `grep vendor/dsh`。
3. **交付链与冒烟稳态加固（已落地 `9d39cc08`）**：已将 `freezeCallId` 与 `readableSha256` 接入 `node-gate-session-gates.ts`、`final-target.ts`、`run-receipt.ts` 及 `run-accept.ts`（含场景 ⑪ 与负控）；`client-load.entry.ts:548` 已等待 `[data-research-face="bound"]`（live 96 卡大 bundle ALL PASS）。仅剩可选的 HTML-after-PASS Host 守卫决策。
4. **多轮真实 E2E 与非阻塞整洁度**：补跑多轮 Lead↔Critic 收敛 / 拒伪造 `delivered.json` / 读者版限定词保真用例；重评已收敛进 `eval-ai` 的旧 `defaults`/`discipline`/`method-library` 场景是否补新题；6 份中文 `critic-calibration` 摘录已扩至 `523–540` 字（`20ca6424`）；后续按需拆分 `checks/lib/probes/eval-ai-core.ts` 并统一 `source_url` 归一化 helper。

## 判据形状

不适用

## 验收标准

- [ ] 跨厂商 `critic-calibration`（非 DeepSeek）与异源 Semantic Rubric Judge 已实跑落盘（无 `exit 2`；已记录 `kimi-k2.6` `429`、OpenRouter `claude-haiku-5.5`/`google/gemini-4-argon` `403` 与 `google/gemini-2.5-flash` `404`）。
- [ ] `runtime/eval-reports/eval-ai-v3-postfix-spotcheck.md`（`335,652 B`，568 处未勾选 `[ ]`；另 30 处 `[x]` 为模型输出回显）完成人工盲审勾选签字。
- [ ] `eval-ai-v3` 尾项收口：原列 `sc-03`/`sc-04`、`tr-02`、`syn-01/04/05`、`me-03`、`h1-04`、`ev-03` 已于 `20ca6424` 修复并通过 `eval-ai-v3-postfix`（`75/78 = 96.2%`，`scout`/`synthesis`/`hitl1`/`reader`/`triage` 全 100%）；待处置 `me-01`（r1/r3 首轮访谈空草稿拒判）与偶发 `ev-01` r1 越界 `grep vendor/dsh`。
- [x] `freezeCallId` + `readableSha256` 已接入 `checks/lib/shared/node-gate-session-gates.ts`、`final-target.ts`、`checks/lib/shared/run-receipt.ts` 与 `checks/run-gates/run-accept.ts` 并附负控测试（`run-receipt.spec.ts` 25/25、`run-accept.e2e.ts` 场景 ⑪，`9d39cc08`）；`client-load.entry.ts:548` 已等待 `[data-research-face="bound"]` 且 seeded + live 96 卡大 bundle 双模式均 ALL PASS。
- [ ] 多轮 Lead↔Critic 收敛 / 拒伪造 `delivered.json` / 读者版限定词保真 E2E 实跑留证，且已完成旧探针场景重评与剩余非阻塞 Minor/Smell 处置结论（6 份 `critic-calibration` 中文摘录已于 `20ca6424` 扩至 `523–540` 字）。

## 关闭条件

全部验收标准满足、对应验证与复跑记录落盘后，更新 `status: 已结` 与 `可关闭：是` 并归档至 `_backlog/_archived/settled_issues/`。
