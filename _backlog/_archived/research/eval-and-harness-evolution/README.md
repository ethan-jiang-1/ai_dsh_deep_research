---
status: 已定性
opened: 2026-11-29
---

# 测试资产、Harness 治理与 Agent 评测演进（结合 RE-01 / RE-02 / RE-04 与 DSH 原生能力）

> 状态：已定性
> 归档：2026-11-29
> 问题：吸收外部三套方法论交付物（`RE-01` 测试策略 / `RE-02` Harness 工程护栏 / `RE-04` Agent 应用本体评测）后，如何基于本仓现状（静态研发门禁已达 3.08× 产品代码比而产品 Agent 本体评测近乎空白）与 `vendor/dsh`（`dsh-v0.2.1-rc.5`）原生能力，制定长远复利的演进路线，并将沉淀的持久原则正式内化为本仓宪法与宪章？
> 消费者：[2026-11-29-agent-eval-and-harness-evolution.md](../../settled_issues/2026-11-29-agent-eval-and-harness-evolution.md)
> 产出的卡：[2026-11-29-agent-eval-and-harness-evolution.md](../../settled_issues/2026-11-29-agent-eval-and-harness-evolution.md)
> 结论：以「DSH 原生原语优先 + 减法先行 + Agent 本体评测从 0 到 1 + 宪章/D61 持久化内化」为主轴，按 R0–R4 推进：先清研发控制面内耗并把产品红线迁入 DSH `ctx.tools.guard` / `tools/post-execute` 运行态硬边界，再用 `dsh-workspace-changes` / `dsh-llm-pi-ai` / 75 场历史 run 建立 `pass^k` 与 Critic 校准闭环，最终随载体同步内化为 `D61` 宪章与带分母的逃逸率代谢体系。

## 本方向范围与约束

- **双视角审计**：同时覆盖 **视角 A（研发控制面：Coding Agent 开发本仓）** 与 **视角 B（产品 Agent 本体：`packages/deep-research-pack/` 交付给用户的多角色深度研究系统）**，防止只加固开发仓却把终端用户留在 Layer 1 纯散文劝说态。
- **DSH 原生优先（零重复造轮子）**：严守 `vendor/dsh/` 只读铁律（`dsh-v0.2.1-rc.5`）与 [D60](../../../../docs/decisions.md#d60)；凡 DSH `base`/`web-app` 或测试工具链已有原语（`ctx.tools.guard`、`tools/post-execute`、`dsh-workspace-changes`、`dsh-llm-pi-ai`、`dsh-llm-replay`、`dsh-session-snapshot`、`dsh-session-stats`、`dsh-hooks-claude-code`、`dsh-sandbox-local`），一律直接复用，不引入 Promptfoo / DeepEval / Ragas 等外部 Eval 框架，也不自造平行设施。
- **宪章只写现行真值（`doc-now-only`）**：本方向提炼的持久原则必须内化进仓级宪法（[docs/testing.md](../../../../docs/testing.md)、[docs/policy.md](../../../../docs/policy.md)、[docs/decisions.md](../../../../docs/decisions.md)、[packages/deep-research-pack/AGENTS.md](../../../../packages/deep-research-pack/AGENTS.md)），但每一条条款都随对应机制落盘同 diff 写入，不写空头宣言，并严守 [checks/doc-budgets.json](../../../../checks/doc-budgets.json) UTF-8 字节预算。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-11-29-re01-02-04-audit-and-dsh-leverage.md](2026-11-29-re01-02-04-audit-and-dsh-leverage.md) | 对照 `RE-01 / RE-02 / RE-04` 的双视角代码级差距体检、`vendor/dsh` 原生能力 1-to-1 复用矩阵与明确不做的重武器清单 | 2026-11-29 |
| [2026-11-29-constitution-internalization-blueprint.md](2026-11-29-constitution-internalization-blueprint.md) | 宪章内化蓝图：把学到的持久工程法则映射至 `D61`、`docs/testing.md` §2.5、`docs/policy.md`、`pack/AGENTS.md` 与 `CONTRIBUTING.md`，并配机械承重点与字节预算核算 | 2026-11-29 |
