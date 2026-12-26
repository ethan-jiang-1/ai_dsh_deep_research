---
status: 已结
opened: 2026-12-26
---

# 推敲：Critic 校准仪器去顺序/同会话污染、去考场 ID 与接通 Rubric 反转

> 立卡：2026-12-26 ｜ 状态：已结（2026-12-26 已落地并实跑真模型验证通过） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — 校准仪器本体缺陷修复与死接线接通，规则正本仍归 `docs/testing.md §2.5` 与既有 [2026-12-25 Note](../../../notes/implemented/testing/2026-12-25-mdast-markdown-oracle-and-type-escape-closure.md)（不另立冗余 Note）
> 审查：已自审 — 纯核、接线、负控与真模型实跑闭环齐备（不改产品运行时代码）

**问题与期望结果：** [shape-data-and-evals-adoption 调研](../../research/shape-data-and-evals-adoption/2026-12-26-eval-anti-contamination.md) 源码审计暴露 `probes/behavior/critic-calibration-probe.ts` 存在三处真实仪器缺陷：① `tests/fixtures/critic-calibration/cases.json` 前 10 题全 `supported`、后 14 题全 reject，而探针按原序分 4 批在**同一 Critic 会话**连跑 4 turn，产生严重批内单极锚定与跨 turn 上下文记忆漂移；② 送给模型的 `claim_id` 暴露考场前缀 `cal-01..cal-24`；③ `checks/lib/probes/judge-calibration.ts` 已实现且单测通过的 `evaluateRubricInversion` 从未被 `critic-calibration-probe.ts` 接线调用。期望修复后：每轮确定性洗牌、每批独立新建 Critic 会话、发给模型的 `claim_id` 映射为中性 `item-01..item-NN`（输出无损还原原 `case_id` 以兼容 `--baseline`）、接通 `--rubric-inversion` 对称反转自检，且不改动产品包运行时代码。
**当前情况：** 调研与源码核查完成，方案与验收标准清晰，本地凭据在场可跑真模型验证。
**未决问题：** 无。
**下一步：** 先红后绿补 `tests/run/probes/judge-calibration.spec.ts` → 实现 `judge-calibration.ts` 纯核与 `critic-calibration-probe.ts` 接线 → 跑 L0/typecheck + 真模型校准实测 → 收尾归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/testing.md §2.5`：已要求拆报 `TPR`/`TNR`/`leniency`/`Youden J`、防抵消漂移与 Rubric 反转一致性；
  - `notes/implemented/testing/2026-12-25-mdast-markdown-oracle-and-type-escape-closure.md`：已将 `critic-calibration` 以 `--runs 3` 接入 non-required `model-smoke.yml`，明确不进 required CI；
  - `notes/rejected/`：无冲突（不引入第三方 Eval 框架，不把真模型塞进 required CI，不新增纯元数据 L0 门禁）。
- **排除项：** 本卡不修改 `packages/deep-research-pack/` 生产代码或生产 Critic 提示词；不改 `cases.json` 题目内容与 `case_id`（保持 `--baseline` 向后兼容）；不改 `e2e-sandbox.ts` 全局目录命名（归 Wave 1 独立处理）。

## 方案与取舍

1. **确定性洗牌 + 中性 `display_id` 双向映射（`checks/lib/probes/judge-calibration.ts`）**：
   - 新增 `planCalibrationOrder(cases, { seed, batchSize })`：用 SHA-256 派生的确定性 Fisher-Yates 洗牌打散顺序（按 `${evalSetSha}:run-${runIndex}` 或 `--seed` 区分不同轮次），为每题分配中性 `item-01..item-NN` 送给模型，保留 `displayToCaseId` 映射以便解析后无损还原原 `case_id`。
   - 弃用方案：固定打乱一次 `cases.json` 落盘——仍会跨轮次固定顺序且无法消除 `cal-` 考场 ID。
2. **每批独立新建 Critic 会话（`probes/behavior/critic-calibration-probe.ts`）**：
   - 在单次 `bootWeb` 内，每个 batch 独立调用 `session/create` 并只跑 turn 1，彻底切断批间跨 turn 上下文记忆漂移。
   - 弃用方案：仅洗牌但复用同一会话——长上下文与历史批输出仍会污染后续批判定。
3. **接通 `evaluateRubricInversion`（`--rubric-inversion` 开关）**：
   - 新增 `buildInvertedCalibrationBatchPrompt` 与 `parseInvertedCriticBatchVerdicts`：构造与标准 Rubric 严格对偶的反向提问（判断 `claim_passes: true|false`），反转空间内 `judge_reject = claim_passes`，使一致评委满足 `normal.judge_reject !== inverted.judge_reject`，盲从/顺从偏置被 `evaluateRubricInversion` 立刻判红；
   - `critic-calibration-probe.ts` 新增 `--rubric-inversion`（默认关闭，不拉长现有 `model-smoke.yml` 3 轮 CI 耗时；开启时用独立洗牌与独立会话跑反转批并纳入 `pass` 与报告）。

## 判据形状

- 权威事实：`judge-calibration.ts` 纯核输出（洗牌批序、中性 ID 映射、标准/反转批解析、`evaluateRubricInversion` 结果）与 `critic-calibration-probe.ts` 退出码（0 绿 / 1 校准或反转不通过 / 2 前置缺席）。
- 读取方：`critic-calibration-probe.ts`、`tests/run/probes/judge-calibration.spec.ts`、`.github/workflows/model-smoke.yml`。
- 坏输入：反转输出缺项/重复/批外 ID/非布尔 `claim_passes` → 抛错 fail-closed；正反 Rubric 同向（顺从偏置）或缺失 → `evaluateRubricInversion.pass === false` 且 probe exit 1。
- 旧形态：`buildCalibrationBatchPrompt` 与既有 `--baseline` JSON 格式 100% 向下兼容，报告仍以原 `case_id` 输出。
- 反证：`tests/run/probes/judge-calibration.spec.ts` 覆盖确定性洗牌、零 `cal-` 泄露、反转 prompt 防金标泄露、反转解析畸形拒收、顺从偏置拦截与 probe 源码接线断言。

## 验收标准

1. `tests/run/probes/judge-calibration.spec.ts` 先红后绿覆盖：① `planCalibrationOrder` 同种子可复现、不同 run 换序、无损保留全部题且分配中性 `item-XX`（提示词零 `cal-` 泄露）；② 反转 prompt 不泄金标且 `parseInvertedCriticBatchVerdicts` 对缺项/非布尔/批外 ID fail-closed；③ 顺从偏置经 `evaluateRubricInversion` 必红、一致评委必绿；④ `critic-calibration-probe.ts` 源码接线断言（消费 `planCalibrationOrder`、批内独立 `session/create`、`evaluateRubricInversion`）。
2. `node checks/verify/verify.ts`、`node_modules/.bin/vitest run tests/run/probes/judge-calibration.spec.ts` 与 `pnpm typecheck:noemit` 全绿。
3. 使用本地凭据实跑 `source tools/env.sh && node probes/behavior/critic-calibration-probe.ts --runs 1 --rubric-inversion`（或按实际耗时记录完整 24 题结果），给出洗牌 + 独立会话 + Rubric 反转的真实混淆矩阵与反转一致性实测数据。

## 关闭条件

上述 3 条验收标准全部满足，更新研究题 [shape-data-and-evals-adoption](../../research/shape-data-and-evals-adoption/README.md) 的 `产出的卡`，同变更将本卡归档至 `_backlog/_archived/settled_issues/`。

## 交付验证证据（2026-12-26）

- 先红后绿：`tests/run/probes/judge-calibration.spec.ts` 新增 ⑦ 洗牌与零 `cal-` 泄露、⑧ 反转 prompt 与对偶解析/顺从偏置拦截、以及 ⑥ probe 源码接线断言，实施前均实证报红，实施后 9/9 全绿；
- 静态与回归：`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`（0 clones）、`node checks/verify/verify.ts` 全绿；
- 真模型实测：`source tools/env.sh && node probes/behavior/critic-calibration-probe.ts --runs 1 --rubric-inversion`（4 批洗牌独立 Critic 会话标准核验 + 4 批独立会话对称反转核验）→ `TP=14 FP=0 TN=10 FN=0 TPR=1 TNR=1 J=1 action=ACCEPT rubricInversion=PASS`（exit 0），同时坐实公开 24 题集存在真实天花板效应，为 Wave 2 仓外 holdout 盲集提供实证依据。
