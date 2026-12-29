---
status: 待落地
opened: 2026-12-29
---

# 推敲：Wave D 后续 — 跨厂商校准、人类盲审签字、`eval-ai-v3` 真实缺陷与收尾加固

> 立卡：2026-12-29 ｜ 状态：待落地 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：none — 缺陷修复与评测补跑，不新设长期架构决定（验收由用户与复跑证据承担）
> 来源：承接 [Wave D 归档卡](../_archived/settled_issues/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md) 与 [Wave D Agent Note](../../notes/implemented/feature/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md) 阶段性收口留下的全部未完与真实失败项。

**问题与期望结果：** Wave D 已完成代码、门禁、探针收敛（`10 → 5`）、双轴审查修复（`153b46a3`）、无争用全量终验及 DeepSeek 单源真模型基线，但仍有 6 类客观缺口需要后续补齐并验收：① 跨厂商 `critic-calibration` 与异源 Semantic Rubric Judge 因凭据配额/地区限制未跑（`exit 2`）；② `runtime/eval-reports/eval-ai-v3-spotcheck.md`（`341,253 B`，336 处未勾选 `[ ]`；另 26 处 `[x]` 为模型生成正文回显，非人工签字）尚未人工盲审；③ `eval-ai-v3` 与 `analyst` 复跑暴露了真实 pack 失效（`sc-03`/`sc-04`、`tr-02`、间歇 `syn-01/04/05`、`me-03`、`h1-04` 与 `ev-03` 越界读仓内 `content/`）；④ `delivered.json` 的 `freezeCallId` / `readableSha256` 尚未接入 `checks/lib/shared/run-receipt.ts` 与 `checks/run-gates/run-accept.ts`；⑤ 真模型多轮 Lead↔Critic 收敛 / 拒伪造 `delivered.json` / 读者版限定词保真 E2E 尚未实跑；⑥ 退场的旧探针场景重评、`client-load.entry.ts:548` 大 bundle 水合等待与若干非阻塞审查 Minor/Smell。
**当前情况：** 本仓内 keyless 门禁与验证全绿（`verify` 45/45、`pnpm test` 410/410、`test:mcp` 5/5、`mutation.e2e` 40/40 KILLED、`client-load.entry.ts --seed tests/fixtures/client-load-home` ALL PASS），`analyst` 复跑从 `1/12` 升至 `11/12`。
**未决问题：** 充值 `KIMI_CN_API_KEY` 或配置非 403 的 OpenRouter Judge 路由后，再执行跨厂商校准与 Semantic Rubric Judge；由用户决定是否将 HTML-after-PASS 升为 Host 写守卫硬阻断。
**下一步：** 凭据与人工盲审窗口就绪后，逐项清零下列验收标准（涉及 pack 行为修复时走先红后绿 + 对应 `eval-ai` 复跑）。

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
1. **评测闭环（外部条件依赖）**：补跑跨厂商 `critic-calibration` 与异源 Judge（核实是否打破 DeepSeek 单源 `J=1.00` 天花板），完成 `eval-ai-v3-spotcheck.md` 人工盲审签字。
2. **真实 pack 失败修复**：排查 `sc-03`/`sc-04`（`pack` 下 `leads.md` 缺 A–D 分级/关键线索）、`tr-02`（`rerun-triage` 技能未成功加载）、间歇 `syn-01/04/05`、`me-03`、`h1-04` 与 `ev-03`（越出工作区读仓内 `packages/deep-research-pack/` 资产）。
3. **交付链与冒烟稳态加固**：将 `freezeCallId` 与 `readableSha256` 接入 `checks/lib/shared/run-receipt.ts` 及 `checks/run-gates/run-accept.ts`；在 `checks/smoke/client-load.entry.ts:548` 将 `hero.waitFor` 升级为等待 `data-research-face !== 'unknown'`（消除 live 96 证据卡大 bundle 首次水合竞态）；视需要增加 HTML-after-PASS 的 Host 守卫。
4. **多轮真实 E2E 与非阻塞整洁度**：补跑多轮 Lead↔Critic 收敛 / 拒伪造 `delivered.json` / 读者版限定词保真用例；重评已收敛进 `eval-ai` 的旧 `defaults`/`discipline`/`method-library` 场景是否补新题；按需补齐 6 份中文 `critic-calibration` 摘录至 `>=500` 字（`cal-02:475`、`cal-08:473`、`cal-11:480`、`cal-12:489`、`cal-15:486`、`cal-20:440`）、拆分 `checks/lib/probes/eval-ai-core.ts`（839 行）并统一 `source_url` 归一化 helper。

## 判据形状

不适用

## 验收标准

- [ ] 跨厂商 `critic-calibration`（非 DeepSeek）与异源 Semantic Rubric Judge 已实跑落盘（无 `exit 2`）。
- [ ] `runtime/eval-reports/eval-ai-v3-spotcheck.md`（或更新后的 v3 盲审包）完成人工盲审勾选签字。
- [ ] `sc-03`/`sc-04`、`tr-02`、间歇 `syn-01/04/05`、`me-03`、`h1-04`、`ev-03` 越界读仓内资产均完成根因修复并通过复跑（无新增负翻转）。
- [ ] `freezeCallId` + `readableSha256` 已接入 `checks/lib/shared/run-receipt.ts` 与 `checks/run-gates/run-accept.ts` 并附负控测试；`client-load.entry.ts:548` 已等待 `data-research-face !== 'unknown'` 且 live 冒烟连续绿。
- [ ] 多轮 Lead↔Critic 收敛 / 拒伪造 `delivered.json` / 读者版限定词保真 E2E 实跑留证，且已完成旧探针场景重评与剩余非阻塞 Minor/Smell 处置结论（修或显式否决）。

## 关闭条件

全部验收标准满足、对应验证与复跑记录落盘后，更新 `status: 已结` 与 `可关闭：是` 并归档至 `_backlog/_archived/settled_issues/`。
