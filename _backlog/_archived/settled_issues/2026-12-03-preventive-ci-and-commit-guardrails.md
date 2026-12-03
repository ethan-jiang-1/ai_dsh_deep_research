---
status: 已结
opened: 2026-12-03
closed: 2026-12-03
---

# 推敲：预防性提交门与 CI/趋势预警闭环（防绿→黄/红滑坡）

> 立卡：2026-12-03 ｜ 状态：已结 ｜ 类型：Process ｜ 结论倾向：现在做 ｜ 可关闭：是 ｜ 毕业载体：[2026-12-03-preventive-ci-and-commit-guardrails](../../../notes/implemented/process/2026-12-03-preventive-ci-and-commit-guardrails.md)

**问题与期望结果：** 在 `bfb3ec46` 完成 12 维收口与 `0.3.10` 升版后，继续落地把“事后体检抓回退”前移到“日常提交与 CI 即时拦截”的预防性四步闭环：改 `src/` 提交时必过 `semantic-guardrails`、CI 必跑 `release:check` + `docs:check`、`verify` 提前打出近阈 `note` 预警、工程指令沉淀反回退与升版反向复核清单。

**当前情况（已结）：** 全部 4 步已完成实现与实跑验证：
1. [`checks/lib/harness/change-scope-route.mjs`](../../../checks/lib/harness/change-scope-route.mjs) + [`tests/checks/harness/change-scope-route.test.mjs`](../../../tests/checks/harness/change-scope-route.test.mjs)：`semantic-guardrails.test.mjs`（实测 ~6.8s）移出重型豁免并按 `hasPackSrc`（`packages/deep-research-pack/src/**`）精准接入 `pre-commit`，其余面不误拉。
2. [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml)：`keyless` job 新增 `pnpm release:check` 与 `pnpm docs:check`（已有 `fetch-depth: 0`）。
3. [`checks/lib/repo/content-budget.mjs`](../../../checks/lib/repo/content-budget.mjs)、[`checks/verify/gates/e-workspace.mjs`](../../../checks/verify/gates/e-workspace.mjs) 与 [`checks/verify/gates/c-notes.mjs`](../../../checks/verify/gates/c-notes.mjs)：增加 `T0_WARN_CHARS = 9_000` 近阈 `note()` 预警、活跃 `implemented` Note `> 145` 篇代谢提醒 `note()` 与空类目子目录提醒 `note()`。
4. [`packages/deep-research-pack/AGENTS.md`](../../../packages/deep-research-pack/AGENTS.md)（5,722 / 6,144 B）与 [`docs/guides/dev-loop.md`](../../../docs/guides/dev-loop.md)：沉淀 `src/` 反回退核对要点及「跨面/门禁/发布锚改动须按 `reviewing-a-delivery` 验证下一轮升版不死锁」。

## 验收标准

1. `node tools/test/pre-commit-scope.mjs --files packages/deep-research-pack/src/index.ts` 输出包含 `tests/checks/repo/semantic-guardrails.test.mjs`，且 `change-scope-route.test.mjs` 正/负例全绿。
2. `ci-workflow.test.mjs` / `ci-jobs.test.mjs` / `ci-workflow-oracle.test.mjs` 全部 PASS。
3. `pnpm verify`、`pnpm docs:check`、`pnpm lint`、`pnpm typecheck`、`node checks/release/release-check.mjs`、`gates.e2e.mjs --gate=content-shape,note-tree,note-owner` 与 `pnpm test` 全绿（`test:spec` 1,992/1,992 + `test:checks` 346/346）。
4. `packages/deep-research-pack/AGENTS.md` UTF-8 字节数 ≤ `6,144` 且 `doc-budgets` 绿；经 `reviewing-a-delivery` 独立对抗复核无 blocker。

## 关闭条件

全部验收标准与独立对抗复核通过，持久化理由与权衡落入 [2026-12-03-preventive-ci-and-commit-guardrails](../../../notes/implemented/process/2026-12-03-preventive-ci-and-commit-guardrails.md)，本卡状态翻为 `已结`、`可关闭：是` 并直接归档于 `_backlog/_archived/settled_issues/`。
