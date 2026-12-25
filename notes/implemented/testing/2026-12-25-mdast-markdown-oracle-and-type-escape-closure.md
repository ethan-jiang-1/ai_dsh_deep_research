# Agent Note: Markdown token-stream oracle、逐 occurrence 豁免账本与 Critic L4 校准

Status: implemented

## Problem

2026-12-25 的 mdast 重切仍留下一个自证 oracle：conformance 测试的 `mdastMaskedLines` 复制了实现的 direct-parent 行内判定，BUG-1197 因此保持绿；fenced 闭合仍用末尾字符串正则，BUG-1198 是围栏解析族的同机制第二次复发。类型逃逸基线只有 file → count：短视 Agent 可以加一个 cast 再把同一文件的 cap +1，40 个文件/79 处存量还共用一条没有逐项原因的 generic policy。`agent-eval` 24 题只有 12 条确定性接缝被执行，2 条 live_probe 与 10 条 capability 没有 runner 却被“eval”口径覆盖。Critic 校准探针已有 24 题、`--runs` 与阈值，但没有接入 CI；`dev-only` 文档写成“手动”，又与按路径触发的 workflow 冲突。

## Decision

1. **mdast 结构投影 + token-stream 独立 oracle**：`packages/deep-research-pack/src/lib/shared/markdown-mask.ts` 的围栏闭合态改由 `micromark` 的 `codeFencedFence` token 数给出，不再用 `FENCE_OPEN_RE` / `isClosingFenceLine` 反推语法；`tests/contracts/markdown-mask-conformance.spec.ts` 的 oracle 改为只消费 `htmlFlow` / `htmlText` / `codeFenced` / `codeIndented` token 跨度，不再复制实现的 `inInlineScope` 投影。
2. **逐 occurrence 类型逃逸账本**：`checks/type-escape-baseline.json` 升到 v3：65 条非 seam 豁免逐条带 `file` / `fingerprint` / `reason` / `owner` / `expiresAt` / `approvedBy`，`seamCaps` 收紧为 5/6。`semantic-guardrails` 对当前源码逐条命中账本，stale 也红；`tools/hooks/type-escape-ratchet.ts` 比较 base 提交与当前索引，禁止新增 waiver、提高 seam cap 或延长到期日，pre-commit 与 `ci.yml` 均执行。`waiver-metadata.json` 不再承载类型逃逸，只保留 unknown 强转与路径重定向。
3. **L4 概率门改为 Critic 校准**：`model-smoke.yml` 新增 `critic-calibration` job，24 题公开开发集 `--runs 3`，预注册 `Youden J >= 0.55` 与 ΔJ/ΔTPR/ΔTNR 门槛；probe 先跑确定性自检，prompt 不携带 expected 标签，支持 `pi-ai` 异源路线。校准 prompt 增加“非关键专名省略不单独降级”的材料性口径（这是校准仪器规则，不改生产 Critic 提示词）。它仍是公开开发集，仓外 `--holdout-dir` 盲集协议保留但不入库。
4. **agent-eval 执行账本**：24 题显式分成 12 条 `in_process`、2 条 `probe`（`rerun-triage-probe` / `wave-execution-probe` 入口）与 10 条 `headroom`（capability，显式不执行，不作为 L4 证据）；`agent-eval.spec.ts` 对账 `execution` 字段与入口存在性。
5. **tier 语义收口**：`dev-only` 是“不占 required/nightly 预算 + 必须写理由”的预算桶，不是“永不自动跑”；独立路径触发 workflow 可以消费它，`checks/README` 与 `docs/testing` 已同口径。
6. **残余缺口诚实保留**：10 条 capability headroom 仍未自动化；公开 24 题校准集会过拟合，不能外推生产准确率；`--holdout-dir` 盲集需仓外私有目录，本轮未建立。

## Alternatives considered

- **继续给 markdown 状态机补特例**：否决。BUG-1136/1137 → BUG-1197/1198 已说明前提失效；修补局部正则只会再产生第三个同源 oracle。
- **保留 file → count 基线，只加一个“不要改高”的文档**：否决。短视 Agent 的最短可编译路径就是加 cast + 调 cap；必须让索引/CI 差分看见增量。
- **把 10 条 capability 仍叫作“已执行 eval”**：否决。它们只有形状校验，没有 runner；把它降为显式 headroom，避免假绿。
- **把 Critic 校准放进 required CI**：否决。真模型慢且花钱，`model-smoke` 保持 non-required、fork 条件跳过、缺 key 硬失败；结果仍需人审。
- **把每条豁免理由继续集中在 generic policy**：否决。类型逃逸改为逐 occurrence 账本；共享 policy 只保留重定向/unknown 的旧口径。

## Consequences

- 类型逃逸非 seam 存量从 79 处降为当前 65 处；`seamCaps` 从 6/7 收紧到 5/6，到期日统一 2027-06-30。
- 新增类型逃逸必须走真实类型收窄；确需豁免时，pre-commit/CI 会拒绝直接改高，必须回到人审。
- Critic 校准成为独立的真模型 L4 门；每次 `packages/deep-research-pack/**` 或 `checks/lib/**` 改动会按 `model-smoke` 路径触发，成本上升但保持 non-required。首次 3 轮实跑暴露 run 2 `J=0.5`、`pass^3=0`；材料性口径澄清后重跑 3/3 通过（J=1/0.9/1），仍只是公开 dev set，不能外推生产准确率。
- 10 条 capability headroom 仍是已知未覆盖；不能把 keyless 绿或 3 轮公开集校准说成完整 agent 质量证明。

## Verification

- 已运行：`pnpm verify` 全绿；`pnpm typecheck:noemit` 通过；`DR_TEST_NICE=0 DR_TEST_WORKERS=1 pnpm test` 431 files / 3,623 tests 全过（并发 4/2 时 MCP 长轮询与 PBT 在共享主机上曾超时，单 worker 串行复跑全绿）；`pack.e2e`、`preset.e2e`、`release.entry --install-only` 全过；`l4-lite.e2e` ALL PASS；`critic-calibration-probe --runs 3` 首次 2/3 通过（run 2 J=0.5，`pass^3=0`），材料性口径澄清后重跑 3/3 通过（J=1/0.9/1，`pass^3=100%`）。
- 公开 24 题 dev set 与 3 轮样本仍不足以证明生产分布；`--holdout-dir` 盲集、异源 `pi-ai` 对照与生产 Critic prompt 的实际行为未在本轮证明。

## Related

- [markdown-mask.ts](../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts) · [mdast/token 一致性测试](../../../tests/contracts/markdown-mask-conformance.spec.ts) · [类型逃逸账本](../../../checks/type-escape-baseline.json) · [逐 occurrence 校验](../../../checks/lib/repo/type-escape-ledger.ts) · [豁免元数据](../../../checks/waiver-metadata.json) · [Critic 校准探针](../../../probes/behavior/critic-calibration-probe.ts) · [agent-eval 语料](../../../tests/fixtures/agent-eval/cases.json)
