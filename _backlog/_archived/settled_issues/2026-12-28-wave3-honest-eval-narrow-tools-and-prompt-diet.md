---
status: 已结
opened: 2026-12-28
---

# 推敲：Wave 3 诚实 Layer-3 AI Eval、控制索引薄工具与 35%+ 运行态 Prompt 瘦身

> 立卡：2026-12-28 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 来源研究：[what-and-eval-not-how-round2](../../research/what-and-eval-not-how-round2/README.md)
> 去向：implemented — `notes/implemented/feature/2026-12-28-wave3-honest-eval-narrow-tools-and-prompt-diet.md`（交付时写）

**问题与期望结果：** Wave 0–2 已解除反减法锁、将 L0 门禁收口至 45 道并完成深模块收口与 `stubAs` 清退（`a78a9f38` / `c4ffeb52` / `fda94164` / `3b488330` / `0e261ea2` / `b1a39219`）。运行态仍留有三项核心短板：① 既有 `producer-fidelity-probe.ts` 仅 6 题且 prompt 泄题、零 Vanilla-vs-Pack 对照、`cap-03..10` 停留在 `headroom`，Scout / Reader Final / HITL1 / Method Editor 全部零行为评测；② `review/claims.json`、`findings.md` 与 `leads.md` 的结构化控制索引仍靠 LLM 自由手写 + 正则纠偏；③ 全包 50 份 `content/presets/workers/` 达 `242,385 B`（45 份 `.md/.yml` 为 `231,545 B` / `136,274 cp` / `115` 处否定禁令），`content/manual.md` 达 `8,676 cp`。本波先立诚实 24 题评测门并抓基线，再收口 3 支控制索引窄工具，最后凭评测门执行 `≥ 35%` 运行态 Prompt 瘦身并用真模型 + `--compare-vanilla` 实证。

**当前情况：** Wave 2.4（`b1a39219`）已合入，工作树干净；`runtime/harness-home/.credentials.yaml` 具备真实 DeepSeek 凭据。

**未决问题：** 无（范围、红线与验收标准已锁定）。

**下一步：** 按 Slice 3.1 `eval:ai` + 24 题去泄题语料 + 真模型基线 → Slice 3.2 三支控制索引窄工具 → Slice 3.3 Prompt 瘦身 → Slice 3.4 瘦身后真模型评测 + `--compare-vanilla` + 全量 smoke + 双轴审查与归档顺序推进。

## 已知与未决

- **历史 ADR 与否决边界核对：** 核对 `docs/architecture.md`、`docs/testing.md`、`docs/contracts/presets.md`、`docs/contracts/review-standards.md` 与 `notes/rejected/`；不动 `vendor/dsh/`，不改 `checks/root-layout.json`，不为离线检索造假 mock，不把 L4 真模型评测放进 required CI，禁用 `--no-verify`，不新增任何 `as any` / `as unknown` / `as { ... }` / `as never`（`checks/type-escape-baseline.json <= 194`）。

## 方案与取舍

1. **Slice 3.1**：新建 `checks/lib/probes/eval-ai-core.ts`、`probes/behavior/eval-ai.ts`、`tools/record/harvest-eval-case.ts` 与 `tests/run/probes/eval-ai.spec.ts`，把 `tests/fixtures/producer-fidelity/cases.json` 升至 `v2`（24 题、6 大 Capability Seam、零泄题守卫、4 项人工盲审清单、仓外盲集、`--compare-vanilla`），将 `agent-eval/cases.json` 的 `cap-03/04/05/07/08/09` 迁至 `probe`，并先跑真模型瘦身前基线。
2. **Slice 3.2**：扩展 `packages/deep-research-pack/src/research-tools.ts`（`config.mode: 'lead' | 'scout'`，零新增 package 导出）落地 `claims_submit`、`findings_commit_index`（Lead 顶层独占）与 `leads_commit_index`（Scout 挂载）；同步更新 `presets/scout.patch.yml`、`artifact-codec.ts` 纠偏提示、`snapshot-replay` 侧车与契约测试。
3. **Slice 3.3**：按 `writing-for-agents` 瘦身 `content/presets/workers/`（全 50 文件 `≤ 150,000 B`、`content/manual.md < 7,000 cp`、否定禁令 `115 → ≤ 46`），保留全部 `content-disclosure` / `content-coverage` / `presets.spec` 不变量并刷新 `skill-golden` / overlay / dist / sidecars。
4. **Slice 3.4**：实跑瘦身后 24 题真模型 `eval:ai` 与 `--compare-vanilla` 对照、4 项 smoke、Fresh-Context `Spec`/`Standards` 双轴审查，毕业 Note 并归档本卡。

## 验收标准

- [ ] `detectPromptLeakage` 对 24 题全部返回 `[]`（且负控可拦截泄题），`agent-eval/cases.json` 中 `cap-03/04/05/07/08/09` 已标为 `probe`，`pnpm eval:ai` 与 `harvest-eval-case.ts` 单测全绿并留存瘦身前真模型基线 JSON。
- [ ] `claims_submit` / `findings_commit_index` / `leads_commit_index` 全部接入 `dsh-tool-testkit` 正负控回归、复用 `HostToolBoundary` 与既有 Schema、`snapshot-replay.entry.ts --read-only` 与 `preset.e2e.ts` 全绿。
- [ ] 全 50 份 `content/presets/workers/` 总字节 `≤ 150,000 B`，`content/manual.md < 7,000 cp`，否定禁令（`严禁|不得|禁止|绝不|切勿|不要|不可`）`≤ 46`；`verify.ts`、`pnpm test`、`typecheck:noemit`、`lint:type-aware`、`lint`、`dup`、`docs:check`、`release:check` 全绿。
- [ ] 真模型瘦身后 24 题 `eval:ai` 相对基线 non-inferior 或正向提升，且 `--compare-vanilla` 配对 delta 为正（若需微调提示词，保持瘦身硬指标内复验通过）；`pack.e2e` / `preset.e2e` / `snapshot-replay --read-only` / `client-load.entry` 全绿。
- [ ] Fresh-Context `Spec` / `Standards` 双轴审查闭环，更新 `docs/architecture.md`、`docs/testing.md`、`_backlog/triggers.md` 与 `what-and-eval-not-how-round2/README.md`，毕业 Note 并同变更归档本卡。
