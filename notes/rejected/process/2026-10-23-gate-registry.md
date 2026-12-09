# Agent Note: 门禁 registry（不做全量 descriptor 重排）

Status: rejected — 按域文件拆解 + `--only`/`--gate` + 生成式台账已吃掉维护与速度痛点，全量 `{ name, why, check() }` descriptor registry 大爆炸重排风险与收益不对称

## Problem

2026-10-23 时门禁集中在单文件（43 条、1712 行），注册面散落四处，`gates.e2e` 跑 77 个案例耗时 2m28s。后续已通过**渐进式按域拆文件**（`checks/verify/gates/a-docs.ts`..`f-repo.mjs`、`--only=<gate[,gate]>` 域跳过）、`gates.e2e --gate/--case` + 4-worker 夹具池，以及自动生成台账 [gates-ledger.generated.md](../../../docs/reference/gates-ledger.generated.md)（`gate-ledger-sync` + `verify-gates` 双向对账）解决绝大部分痛点。本篇保留对「把全部 L0 门禁（现已达 63 条）改写成统一 `{ name, why, check() → findings[] }` descriptor registry + 单案例独立 spawn 引擎」这一全量重排方案的否决边界。

## Proposal

把全部 L0 门禁重写为 `{ name, why, check() → findings[] }` 的声明式 descriptor + 统一 runner，由单份 registry 自动驱动执行、`--json` 输出与 per-case 注入隔离。

<!-- agent-note-format: alternatives-not-recorded (pre-format Agent Note) -->

## 否决理由与现况（2026-12-04 校准）

- **渐进方案已吸收主要收益**：
  - 2026-10-23 定向扫描先将 `verify` 暖跑中位压至 1.42s；随后按 A–F 域文件拆出 `checks/verify/gates/*.mjs` 并支持 `--only=<gate[,gate]>` 域跳过；
  - `gates.e2e.mjs` 已支持 `--gate=<name>` / `--case=<id>` 与 4-worker 夹具池，日常改单条门禁秒级闭环，全量只在发布/nightly 跑；
  - `docs/reference/gates-ledger.generated.md` 由脚本直接从源码生成，`gate-ledger-sync` 与 `verify-gates` 机械封死注册漂移。
- **风险不对称仍然成立**：L0 门禁（现 63 条）是仓库最强的安全网；为了「少改 1–2 处注册点或出统一 JSON 协议」把 63 条门禁重写进新 descriptor 框架，引入框架抽象税与漏报风险，收益不对称。

## 复活条件

- 新增一条常规门禁需要改动 > 3 处且无法通过现有 `gate-ledger-sync` / `verify-gates` 自动对账，或出现一次真实注册面漏改事故逃过两道对账门禁；
- **门禁自身**的实测耗时（扣除 `pnpm` 在巨型 workspace 上的固定起价后）超过 5 秒；或单门禁 `gates.e2e --gate=<name>` 无法满足本地开发节奏、全量 `gates.e2e` 超过 5 分钟。拆项理由与基线：2026-12-09 实测直调 `node checks/verify/verify.ts` 5 秒 vs `pnpm verify` 10 秒，而 `pnpm --version` 自身就要 5–8 秒——两个成本可分离，合并成一条判据会把「宿主慢」误读成「门禁结构该重写」；拆项后本条件当时**未**满足，见 [日常验证入口成本卡](../../../_backlog/_archived/settled_issues/2026-12-09-daily-entry-cost-caliber.md)。
- 出现明确外部消费需求（如统一单门禁 CI 矩阵或机器消费的门禁 JSON 报告协议）。

## Related

>
> 首提 2026-10-23 ｜ 2026-12-04 按现行分域架构收窄校准 ｜ 现行入口 [verify.mjs](../../../checks/verify/verify.ts) ·
> [context.mjs](../../../checks/verify/context.ts) · [gates.e2e.mjs](../../../checks/smoke/gates.e2e.ts) ｜ 台账 [gates-ledger.generated.md](../../../docs/reference/gates-ledger.generated.md) · [testing §L0](../../../docs/testing.md)
