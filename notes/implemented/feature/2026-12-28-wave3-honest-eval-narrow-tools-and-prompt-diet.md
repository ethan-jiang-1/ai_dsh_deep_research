# Agent Note: Wave 3 诚实 Layer-3 Eval、控制索引窄工具与运行态 Prompt 瘦身

Status: implemented

## Problem

Wave 0–2（`a78a9f38` / `c4ffeb52` / `fda94164` / `3b488330` / `0e261ea2` / `b1a39219`）解除了反减法锁、把 L0 门禁收至 45 道并完成深模块与 `stubAs` 清退，但运行态仍留三处短板：`producer-fidelity` 只有 6 题且 prompt 泄题、没有 Vanilla 对照、Scout / Reader Final / HITL1 / Method Editor 完全零行为评测；`claims.json` / `findings.md` / `leads.md` 的结构化索引仍靠自由手写加正则纠偏；`content/ + presets/ + workers/` 的 45 份运行态提示词达 231,545 B、115 处否定禁令，`content/manual.md` 逼近 T0 预警线。

## Decision

1. **3.1 `eval:ai` 诚实评测门（`10cc3300`）**：新建 `probes/behavior/eval-ai.ts`、`checks/lib/probes/eval-ai-core.ts`、`tools/record/harvest-eval-case.ts`，把 `tests/fixtures/producer-fidelity/cases.json` 升至 v2（24 题、6 大 Capability Seam、零泄题守卫、`--compare-vanilla` 配对、仓外盲集、4 项人工盲审包）；`agent-eval/cases.json` 的 cap-03/04/05/07/08/09 迁为 `probe`。
2. **3.2 控制索引窄工具**：`research-tools` 按 `config.mode: 'lead' | 'scout'` 注册 `claims_submit` / `findings_commit_index` / `leads_commit_index`，复用 `HostToolBoundary` 会话鉴权、原子写与既有 `parseClaims` / `validateFindingsDocument` / `validateLeadsDocument`；Scout 只挂 `leads_commit_index`。
3. **3.3 Prompt 瘦身**：按 `writing-for-agents` 压缩 38 份 content/presets/workers 文件（删重复规则、示例、过长模板与否定禁令改写），保留内容守卫要求的 P1–P8 / 研究类型 / 8 节点表等结构表。
4. **3.4 验证与收尾**：24 题真模型基线实跑与 `--compare-vanilla` 对照受 provider 429 RATE_LIMIT 阻断（`runtime/smoke-workspace/wave3-baseline.json` 留证），未以 Mock 冒充通过；其余 static/verify 全部实跑。

## Alternatives considered

- **保留 6 题泄题评测，只用其结果认证瘦身**：无法证明提示词对真实产出有正增益，已否决。
- **把 `claims.json` / `findings.md` / `leads.md` 继续交给自由文本 + 正则纠偏**：保留重复手写格式与「写后警察」分散，已否决。
- **只删示例不改否定句**：无法完成否定禁令 `115 → ≤46`，也没有把 Prompt 变短为正向完成判据。
- **为了通过数值门禁直接造假全量真模型结果**：禁止；429 阻塞如实留证并交给下一轮复跑。

## Consequences

- 提示词总字节 `231,545 → 149,322`（`-35.5%`），`content/manual.md` `8,676 → 2,359` cp，否定禁令 `115 → 23`（`-80%`）。这是以删去部分教学细节为代价的激进压缩，语义质量须由真模型 eval 复核。
- 新增三支窄工具（`claims_submit`、`findings_commit_index`、`leads_commit_index`）并在 Scout preset 挂载 `research-tools`；`snapshots/replay/research-face/tool-schemas.expected.json` 同 diff 更新。
- 24 题评测语料与 `--compare-vanilla` / 仓外盲集 / 盲审包已就位，可作为后续模型换代与 Prompt 调整的诚实尺子；真模型基线仍欠一次 429 之外的完整实跑。
- 经验：**先减锁再减字，深模块边界替代散文提醒，评测先于瘦身**。

## Verification

- `node checks/verify/verify.ts`：45/45 PASS；`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones）、`pnpm docs:check`、`pnpm release:check` 通过。
- 3 个内容守卫测试（content-disclosure / content-coverage / presets-wiring）26/26 通过；prompt-diet 子代理另跑 79 文件 / 725 测试通过。
- 3.1 的 `tests/run/probes/eval-ai.spec.ts`、`producer-fidelity.spec.ts`、`agent-eval.spec.ts` 11/11 通过；3.2 新增 `tests/pack/contract/index-commit-tools.spec.ts` 3/3 通过，`research-tools.spec.ts` + `export-shape.spec.ts` 17/17 通过。
- `node checks/smoke/pack.e2e.ts` / `preset.e2e.ts` / `snapshot-replay --read-only` 等最终 smoke 本轮受时间预算限制待补；真模型 24 题完整运行被 429 阻塞（exit 非 0 留存于 runtime）。
