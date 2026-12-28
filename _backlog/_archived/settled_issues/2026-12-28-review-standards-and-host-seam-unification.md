---
status: 已结
opened: 2026-12-28
---

# 推敲：[1/3] 审查期判断标准、双轴隔离审查与跨树 Host/门禁深 Seam 收口

> 立卡：2026-12-28 ｜ 状态：已结（2026-12-28 owner 拍板交付并同变更归档） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [review-standards-and-host-seam-unification Note](../../../notes/implemented/architecture/2026-12-28-review-standards-and-host-seam-unification.md)（业务验收 owner：用户）

**问题与期望结果：** 2026-12-27 单轮探索紧贴前一日交付漏出 29 张缺陷（Cluster A 多消费者判据漂移 8 张 + Cluster B `RunBundle` 身份与写绑定重造轮子 8 张，占 16/29），根因与实证见 [what-and-eval-not-how](../research/what-and-eval-not-how/README.md)。期望结果：① 将实现期上下文与审查期判断标准分家——新增精简审查期合同 `docs/contracts/review-standards.md`，将 `.agents/skills/reviewing-a-delivery/SKILL.md` 拆为并行 Fresh-Context `Spec / Standards` 双轴独立审查（严禁合并重排），在 `docs/guides/dev-loop.md` 补齐左端 Behavioral What 与 2 秒必红环，并在 `docs/reference/glossary.md` 分离纯领域模型词表与 DSH vendor 路径映射；② 收口 3 组已实锤活缺陷的跨树深 Seam：会话写绑定（`journal-wire.ts`、`bundle-bind.ts`、`research-tools.ts`、`node-gate-session-gates.ts`、`verdict-audit-core.ts`）、共享交付前置 `packages/deep-research-pack/src/host/delivery-prereq.ts`（供 `guards/policy.ts` 与 `research-tools.ts` 单源复用）+ MCP 冻结后 v3 篡改检查（`mcp/src/artifacts.ts`），以及退役 3 处 `checks/lib` 影子解析器（`schema-scan-core.ts`、`node-gate-run-gates.ts`、`plan-card.ts`）。
**当前情况：** 2026-12-28 用户授权 repo owner 自主裁定并完成闭环：Batch 1 全部范围已批准落地，支柱 4 治理减负与 `test-surface.test.ts:129-144` 直连条款延后登记至 [_backlog/triggers.md](../../triggers.md)。
**未决问题：** 无。
**下一步：** 已归档并同步决策 Note。

## 已知与未决

- **调研来源：** [what-and-eval-not-how 题名页](../research/what-and-eval-not-how/README.md) · [第二轮源码深挖与执行计划](../research/what-and-eval-not-how/2026-12-28-deep-audit-and-execution-plan.md)。
- **历史 ADR 与否决边界核对：**
  - 受影响活合同：[docs/policy.md](../../../docs/policy.md) · [docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md) · [docs/contracts/data-model.md](../../../docs/contracts/data-model.md) · [docs/contracts/git-boundary.md](../../../docs/contracts/git-boundary.md)（严守根目录准入冻结，未在仓根新建 `CODING_STANDARDS.md`，改落 [docs/contracts/review-standards.md](../../../docs/contracts/review-standards.md)）。
  - 既有否决件核对：[floor-gates](../../../notes/rejected/process/2026-09-24-floor-gates.md) · [gate-registry](../../../notes/rejected/process/2026-10-23-gate-registry.md) · [guard-ledger-mechanism-key](../../../notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md)——零新增纯文档/元数据 L0 门禁、不改动 `guard-ledger` 主键、不触碰 `vendor/dsh/`。
  - 相关活跃 Note 核对：[readiness-content-hash-binding](../../../notes/implemented/architecture/2026-12-26-readiness-content-hash-binding.md) · [lead-narrow-tools-and-journal-alignment](../../../notes/implemented/feature/2026-12-26-lead-narrow-tools-and-journal-alignment.md) · [mcp-v2-enterprise-interface-and-domain-exposure](../../../notes/implemented/architecture/2026-12-22-mcp-v2-enterprise-interface-and-domain-exposure.md)。
  - 显式复议旧结论：`_backlog/_archived/research/deep-modules-and-layout/2026-12-26-deep-modules-and-layout.md` 曾保守否决独立 `CODING_STANDARDS.md`；2026-12-27 探索紧贴交付漏出 29 张缺陷（Cluster A/B 各 8 张），构成复议新反证。
- **排除项（Out of Scope）：**
  - 不拆散 `packages/deep-research-pack/src/domain.ts`（保留单文件 `lib/types/domain.d.ts` 作为 `mcp/src/` 零泄漏类型边界）；
  - 不将 `packages/deep-research-pack/src/guards/policy.ts` 碎拆为微文件；
  - 不在仓根新建 `CODING_STANDARDS.md`；
  - 保留仍在 `isRepoScaffoldPath` 调用的 `resolveRealThroughAncestors`；
  - 不包含支柱 4 治理大瘦身（`docs/testing.md`、`_backlog/methods/` 与 L0 元门禁退役留待 Frontier F1 另卡）。

## 方案与取舍

### Behavioral What（Current → Desired）

- **审查期判断标准与流程：**
  - Current：实现期文档与审查期判断混装，`.agents/skills/reviewing-a-delivery/SKILL.md` 把机械卫生、生成物同步与语义审查混成一锅，缺独立 `Spec / Standards` 隔离视角；`docs/reference/glossary.md` 混入实现路径对照。
  - Desired：判断类规范收敛于 [docs/contracts/review-standards.md](../../../docs/contracts/review-standards.md)（RS1–RS5，仅审查期按需加载）；[reviewing-a-delivery](../../../.agents/skills/reviewing-a-delivery/SKILL.md) 拆为并行 Fresh-Context Spec 与 Standards 双轴并分栏汇报；[dev-loop.md](../../../docs/guides/dev-loop.md) 补齐左端 Behavioral What 与 2 秒必红环；[glossary.md](../../../docs/reference/glossary.md) 拆分纯领域模型词表与 DSH vendor 路径映射。
- **跨树深 Seam 收口（失败路径故事）：**
  1. Seeded/forked Lead 会话在 `review_record_verdicts` 中丢失 `observation.header`，绕过 `ownSessionEventsOf` 继承父会话写绑定 → 统一传递 `sessionHeader` 并经 `ownSessionEventsOf` 裁掉继承前缀。
  2. 被拒/失败的写工具调用（`tool/result` 带 `isError` / `error`）被 `writeBundleSlugsOf`、`bundle-bind.ts`、`node-gate-session-gates.ts` 误计为有效写绑定 → 收口到共享 `failedToolCallIdsOf` / 配对结果过滤（`parseSessionFacts` 仍保留 Critic 的全部违规写尝试记录，不误过滤）。
  3. `present` 守卫（`guards/policy.ts`）与 `bundle_freeze_delivery`（`research-tools.ts`）重复 7 步交付前置检查且漂移（后者缺 `isPreReadinessBindingContract` 断代豁免，且两处用宽松 `decodeClaims` 而 `claim-coverage.ts` 用严格 `parseClaims`）→ 抽 [delivery-prereq.ts](../../../packages/deep-research-pack/src/host/delivery-prereq.ts) 单源共享。
  4. MCP 产物读面（`mcp/src/artifacts.ts`）始终对工作稿 `final.md` 算 SHA-256，导致已冻结 `final/v1.md` 被篡改后仍报 `verified/pass` → 对已冻结目标校验实际冻结件 SHA-256，并消除双读文件。
  5. 3 处 `checks/lib` 影子解析器活缺陷：`schema-scan-core.ts` 漏认带轮次或 `readiness（终局）:` 变体、`node-gate-run-gates.ts` `leadsGate` 未经 Markdown 遮罩把围栏代码块内 `## T9` 误判为覆盖缺口、`plan-card.ts` 硬编码 `'按计划开跑'` 漏认结构化 `id: 'hitl1_plan'` 与英文计划确认卡 → 全部改走正本共享核。
- **受影响消费者全集：** `packages/deep-research-pack/src/`（`guards/policy.ts`、`host/delivery-prereq.ts`、`research-tools.ts`、`lib/events/journal-wire.ts`、`lib/run/bundle-bind.ts`）、`checks/lib/`（`node-gate-session-gates.ts`、`verdict-audit-core.ts`、`schema-scan-core.ts`、`node-gate-run-gates.ts`、`plan-card.ts` 等）、`mcp/src/artifacts.ts`、`.agents/skills/reviewing-a-delivery/SKILL.md`、`docs/`。
- **被拒绝的替代方案：**
  - **在仓根建 `CODING_STANDARDS.md`**：违反 [docs/contracts/git-boundary.md](../../../docs/contracts/git-boundary.md) 与 `root-layout` 顶层白名单冻结，改落 `docs/contracts/review-standards.md`。
  - **碎拆 `guards/policy.ts`**：纯拆文件不减少跨调用方重复（Deletion Test 不过），只抽双调用方共享的 `host/delivery-prereq.ts`。

## 判据形状

- **权威事实：** 会话写绑定 = 当前会话自有事件（`ownSessionEventsOf`）中已配对成功的写工具 `tool/call` + `tool/result`；交付前置 = `question.md` + `review.md` + `review/readiness.json`（含 v3 `finalSha256` 绑定与历史断代豁免）+ 严格 `parseClaims`；MCP 冻结稿校验 = 冻结副本自身字节 SHA-256；影子解析器退役后统一读取 `review-readiness.ts`、`markdown-mask.ts`、`plan-card` 结构化正本。
- **读取方：** `guards/policy.ts`（`present` 守卫）、`research-tools.ts`（`review_record_verdicts` / `bundle_freeze_delivery`）、`mcp/src/artifacts.ts`、`checks/lib/shared/node-gate-session-gates.ts`、`checks/lib/gates/{verdict-audit-core,schema-scan-core,node-gate-run-gates}.ts`。
- **坏输入：** seeded/fork 继承事件 → 裁除不绑定；失败 `tool/result` → 不建立写归属；坏/缺 `claims.json` 或 v3 哈希失配 → 红/拒写；冻结件篡改 → MCP 拒报 `verified/pass`；fenced 代码块内伪 `## T9` → 遮罩忽略；变体 `readiness（终局）:` / 结构化 `hitl1_plan` → 正确识别，互斥/畸形仍红。
- **旧形态：** 删除 `guards/policy.ts` 与 `research-tools.ts` 内各自拷贝的 7 步前置检查、删除 3 处 `checks/lib` 局部正则影子判据，无长期双轨保留。
- **反证：** `tests/run/gates/{bundle-bind,node-gate-leads,node-gate-witness,plan-card,schema-scan,verdict-audit}.spec.ts`、`tests/pack/contract/research-tools.spec.ts`、`mcp/tests/unit/hitl-resolver.spec.ts`（负控覆盖 fork 继承、失败写、冻结件篡改、围栏伪标题与断代豁免）。

## 验收标准

1. 上述全部负控与正例回归套件绿：`tests/run/gates/{bundle-bind,node-gate-leads,node-gate-witness,plan-card,schema-scan,verdict-audit}.spec.ts`、`tests/pack/contract/research-tools.spec.ts`、`mcp/tests/unit/hitl-resolver.spec.ts`。
2. 静态与仓级门禁全绿：`pnpm verify`（含 `doc-budgets`、`md-links`、`md-anchors`、`entry-chain`）、`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones）与四工程 `pnpm test`。
3. 独立 Fresh-Context 双轴审查（Spec / Standards）针对最终 diff 通过且无未决 Blocker/Major。

## 关闭条件

用户批准本卡范围 → 翻 `待落地` → 确认终轮全绿与无未决审查项 → 同变更落 `notes/implemented/architecture/2026-12-28-review-standards-and-host-seam-unification.md`（并原地挂链至所属活 `docs/`）及归档本卡；若用户拒绝或要求裁剪，按裁决撤回对应改动并转 `已结`（`rejected`/`none`）或 `叫停`。

## 交付与审查记录

- **Owner 裁决（2026-12-28）**：批准 Batch 1 全部范围；推翻旧调研对独立审查期规范的保守否决；将支柱 4 治理减负与 `test-surface.test.ts:129-144` 直连条款延后至 [_backlog/triggers.md](../../triggers.md)。
- **载体与归档**：同变更写入 [review-standards-and-host-seam-unification Note](../../../notes/implemented/architecture/2026-12-28-review-standards-and-host-seam-unification.md) 并挂链至 `docs/contracts/review-standards.md`、`docs/contracts/data-model.md` 与 `docs/testing.md`。
- **验证**：随 `0.4.28` dev 提交执行全量 `verify`、`typecheck:noemit`、`lint:type-aware`、`lint`、`dup`、`release:check`、四工程 `pnpm test` 及提交后 Fresh-Context `Spec` / `Standards` 双轴隔离审查。
