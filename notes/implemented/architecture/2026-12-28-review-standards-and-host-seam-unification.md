# Agent Note: 审查期判断标准分家、双轴隔离审查与跨树 Host/门禁深 Seam 收口

Status: implemented

## Problem

2026-12-27 单轮探索紧贴前一日交付漏出 29 张缺陷（Cluster A 多消费者判据漂移 8 张 + Cluster B `RunBundle` 身份与写绑定重造轮子 8 张），根因见已归档调研 `_backlog/_archived/research/what-and-eval-not-how/2026-12-28-repo-reality-and-bug-forensics.md` 与已结卡 [2026-12-28-review-standards-and-host-seam-unification](../../../_backlog/_archived/settled_issues/2026-12-28-review-standards-and-host-seam-unification.md)。此前存在两类结构失衡：一是实现期常驻上下文与审查期判断标准混装，交付前自审未拆分 Spec 与 Standards 独立视角；二是会话写绑定、交付前置检查、MCP 冻结稿哈希校验以及 `checks/lib` 三处判据解析器在多树各自实现并产生真实漂移。

## Decision

1. **实现与审查分家 + 双轴隔离审查**：
   - 将判断类架构规范（RS1–RS6 与 Fowler 坏味道基线）落位为审查期按需读取的 [docs/contracts/review-standards.md](../../../docs/contracts/review-standards.md)，不挤占实现期常驻上下文，也不在仓根新增 `CODING_STANDARDS.md`。
   - 将 [reviewing-a-delivery](../../../.agents/skills/reviewing-a-delivery/SKILL.md) 拆为并行 Fresh-Context `Spec` 与 `Standards` 双轴独立审查，分栏汇报且严禁合并重排。
   - 在 [docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md) §1.3 补齐左端 Behavioral What（含失败路径、预约定 Seam 与 `Out of Scope`）与修障前 2 秒必红反馈环；在 [docs/reference/glossary.md](../../../docs/reference/glossary.md) 分离「一、核心领域模型词表（零实现细节）」与「二、本项目 ↔ DSH 官方 ↔ vendor 落点对照」。
2. **跨树深 Seam 收口与影子解析器退役**：
   - **会话写绑定单源**：`journal-wire.ts`、`bundle-bind.ts`（支持可选 `sessionHeader`）、`research-tools.ts`、`node-gate-session-gates.ts`（保留 `session` / `session/end-seed` 行并传 `sessionHeader`，交付与问答迭代同样经 `ownSessionEventsOf` 裁除继承前缀）与 `verdict-audit-core.ts` 统一裁除 seeded/forked 继承前缀，同时通过配对 `tool/result` 排除失败写（`parseSessionFacts` 仍保留 Critic 违规写企图）。
   - **交付前置单源 + 冻结件校验统一**：`guards/policy.ts`（`present` 守卫）与 `research-tools.ts`（`bundle_freeze_delivery`）共同消费 `packages/deep-research-pack/src/host/delivery-prereq.ts`（含 `isPreReadinessBindingContract` 断代豁免与严格 `parseClaims`）；`mcp/src/artifacts.ts` 与共享 `resolveReadinessWithFinalBinding`（`runs-catalog.ts` / `brief-status.ts` / `useStatusFeed.ts`）统一对已冻结 `final/v<finalRef>.md` 与工作稿 `final.md` 校验原始字节 SHA-256。
   - **退役 3 处 `checks/lib` 影子解析器**：`schema-scan-core.ts`、`node-gate-run-gates.ts` 与 `plan-card.ts` 全部改走 `review-readiness.ts`、`markdown-mask.ts` 与结构化 `hitl1_plan` 正本。

## Alternatives considered

### Why not 在仓根新建 `CODING_STANDARDS.md`？

仓根受 [docs/contracts/git-boundary.md](../../../docs/contracts/git-boundary.md) 与 `root-layout` 顶层白名单冻结；移至 `docs/contracts/review-standards.md` 同样实现「审查期按需加载、不进实现期常驻面」，且零增顶层条目。

### Why not 碎拆 `guards/policy.ts` 或拆散 `domain.ts`？

`guards/policy.ts` 仅由 `guards/index.ts` 与测试消费，按文件碎拆只会搬移家具而不过 Deletion Test；仅抽出跨调用方的 `host/delivery-prereq.ts`。`domain.ts` 的单文件 `lib/types/domain.d.ts` 输出是 `mcp/src/` 零泄漏类型边界契约，不拆散。

### Why not 保留旧调研对独立审查规范的保守否决？

旧调研 `_backlog/_archived/research/deep-modules-and-layout/2026-12-26-deep-modules-and-layout.md` 否决独立审查期规范；2026-12-27 紧贴交付 24 小时后漏出 29 张缺陷（Cluster A/B 各 8 张），构成明确的新反证，故推翻该保守结论。

## Consequences

- **所得**：审查期关注点与实现期解耦，多消费者写绑定/交付前置/冻结哈希不再双口径漂移，围栏内伪标题与变体 readiness/计划卡不再被影子正则误判。
- **代价与延后**：支柱 4 治理减负（`docs/testing.md`、`_backlog/methods/`、L0 元门禁退役）与 `tests/checks/test-infra/test-surface.test.ts:129-144` 直连条款复议本次未动，已登记至 [_backlog/triggers.md](../../../_backlog/triggers.md)。

## Verification

- 契约与负控回归覆盖 `tests/run/gates/{bundle-bind,node-gate-leads,node-gate-witness,plan-card,schema-scan,verdict-audit}.spec.ts`、`tests/pack/contract/research-tools.spec.ts` 与 `mcp/tests/unit/hitl-resolver.spec.ts`。
- 静态与门禁由 `pnpm verify`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup` 及四工程 `pnpm test` 验证；交付经 Fresh-Context `Spec` / `Standards` 双轴隔离审查发现并闭环修复（含 `resolveReadinessWithFinalBinding` 冻结副本、`node-gate-session-gates` 继承前缀与 `pack.e2e` 单源派生），同厂商模型局限如实记录。
