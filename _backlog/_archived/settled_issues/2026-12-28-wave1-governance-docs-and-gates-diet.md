---
status: 已结
opened: 2026-12-28
---

# 推敲：Wave 1 治理文档与 L0 门禁真减负（68 → 45、退役双台账与失修逃逸账）

> 立卡：2026-12-28 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 来源研究：[what-and-eval-not-how-round2](../../research/what-and-eval-not-how-round2/README.md)
> 去向：implemented — [Wave 1 Note](../../../notes/implemented/process/2026-12-28-wave1-governance-docs-and-gates-diet.md)

## 目标与背景

一轮采纳 `what-and-eval-not-how` 净增 `+6,184 LOC`，治理减法延后；Wave 0（`a78a9f38`）已解开反减法锁。本卡真正兑现 Wave 1 减负：
1. 退役 `guard-ledger`、`asset-ledger` 与失修的 `escape-rate-ledger`（保留 `notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md`）；
2. 退役/合并 23 道 Tier-C L0 门禁（`68 → 45`，Tier-A/B 零丢失），合并 7 道 Note 门禁为 `note-integrity`，统一 `docs-reference-fresh`（含 `cockpit-registry` 与 `gates-ledger`），压降 `checks/lib/harness/gates-cases.ts` 至 `≤ 1,000` 行；
3. 按 `writing-for-agents` 压缩常驻治理文档与双 OS 重复包装：`docs/testing.md ≤ 20 KB`、`docs/guides/dev-loop.md ≤ 22 KB`、`AGENTS.md ≤ 6.5 KB`（并收紧 `checks/doc-budgets.json` 至 `8192 B`）、`_backlog/methods/ ≤ 25 KB`（退役 6 份 `fad9000` 重复包装）、`checks/README.md ≤ 18 KB`。

## 排除项

- 不修改 `vendor/dsh/`、`checks/root-layout.json` 或任何 `packages/deep-research-pack/{presets,content,workers,src}/` 运行态代码与提示词。
- 不动 Wave 2（深模块重构、`stubAs` 清退）与 Wave 3（诚实 Layer-3 Eval 与运行态 Prompt 瘦身）。
- 不删 Tier-A/B 安全与运行态产品门禁。

## 历史 ADR 与否决边界核对

- `docs/testing.md` / `docs/policy.md` / `notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md`：保留该否决 Note 并移除其中指向已退役 `escape-rate-ledger.md` 的死链；本次直接退役无生成器且阻碍 Replace-Don't-Layer 的 `guard-ledger` 与 `asset-ledger`。

## 验收标准

- [x] `guard-ledger`、`asset-ledger`、`escape-rate-ledger` 及对应生成器/测试已删除，活跃文档无死链。
- [x] L0 门禁数恰为 **45**，Tier-A/B 零丢失；`checks/lib/harness/gates-cases.ts ≤ 1,000` 行。
- [x] `docs/testing.md ≤ 20,000 B`、`docs/guides/dev-loop.md ≤ 22,000 B`、`AGENTS.md ≤ 6,500 B`、`_backlog/methods/ ≤ 25,000 B`、`checks/README.md ≤ 18,000 B`；`docs/` + `_backlog/methods/` + `AGENTS.md` 净减 `≥ 180 KB`。
- [x] `checks/` + `tests/checks/` + 退役台账净删 `≥ 15,000` 行（诚实分列纯代码 LOC 与台账 JSON 行数）。
- [x] `gates.e2e.ts --gate=note-integrity` 与 `--gate=docs-reference-fresh` 实证红→绿；`pnpm verify`（45/45）、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`、`pnpm docs:check`、`pnpm release:check` 全绿。
- [x] Fresh-Context `Spec` / `Standards` 双轴审查闭环，毕业 `notes/implemented/process/2026-12-28-wave1-governance-docs-and-gates-diet.md` 并同变更归档本卡。
